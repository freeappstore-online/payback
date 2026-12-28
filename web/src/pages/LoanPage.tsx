import { type ReactNode, useEffect, useRef, useState } from "react";
import { EmptyState, ProgressBar, useDocumentTitle } from "@freeappstore/sdk/ui";
import { ConfirmDialog } from "../components/dialogs";
import { balanceTone } from "../components/person";
import { FormButtons, type IouDraft, IouForm, draftFromIou } from "../components/IouForm";
import { TabPage } from "../components/TabHeader";
import { ActionButton, IousPending, NavButton, VisuallyHidden } from "../components/ui";
import { formatDate, formatMoney, formatSigned, formatTime, iouLabel, personOf, signedAmount, signedOutstanding, todayIso } from "../lib/balances";
import { AddToCalendarButton, GoogleCalendarLink, IosCalendarHelp, showCalendarOptions } from "../components/Calendar";
import { icsFilename, nextDue } from "../lib/calendar";
import { dueDates, isOverdue } from "../lib/reminders";
import { buildSchedule, outstandingCents, totalCents } from "../lib/repayments";
import type { RouteDraft } from "../lib/useRouteDraft";
import { pwa } from "../pwa";
import { ROUTES, type Navigate } from "../routes";
import { deleteIou, editIou, type IouFields, markPayment, updateIou } from "../storage/ious";
import { useIouSaver, useIous } from "../storage/useIous";
import { DEFAULT_REMIND_AT, type Iou } from "../types/iou";

const sameDraft = (a: IouDraft, b: IouDraft) => (Object.keys(a) as (keyof IouDraft)[]).every((k) => a[k] === b[k]);

const FORM_ID = "edit-iou-form";

export function LoanPage({ id, navigate, edit }: { id: string; navigate: Navigate; edit: RouteDraft<IouDraft> }) {
  const { state, reload, retry } = useIous();
  const toHome = { href: ROUTES.home, to: "Home", onNavigate: navigate };
  const save = useIouSaver(reload);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const iou = state.status === "ready" ? state.ious.find((i) => i.id === id) : undefined;
  useDocumentTitle(`${iou ? iouLabel(iou) : "IOU"} — PayBack`);

  // Move keyboard focus once the screen has switched between viewing and editing.
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    if (!focusNext.current) return;
    document.getElementById(focusNext.current)?.focus();
    focusNext.current = null;
  });

  // Don't let an app update reload the page over unsaved edits.
  const dirty = useRef(false);
  dirty.current = !!(edit.draft && iou && !sameDraft(edit.draft, draftFromIou(iou)));
  useEffect(() => pwa.addBusyGuard(() => dirty.current), []);

  if (state.status !== "ready") {
    return (
      <TabPage title="IOU" back={toHome}>
        <IousPending state={state} onRetry={retry} />
      </TabPage>
    );
  }

  if (!iou) {
    return (
      <TabPage title="IOU not found" back={toHome}>
        <EmptyState
          title="We couldn't find this IOU"
          message="It may have been deleted, or the link may be wrong."
          action={
            <NavButton variant="primary" href={ROUTES.home} onNavigate={navigate}>
              Back to Home
            </NavButton>
          }
        />
      </TabPage>
    );
  }

  const personName = personOf(state.people, iou)?.name ?? "Unknown";
  const personHref = ROUTES.person(iou.personId);

  const startEditing = () => {
    edit.start(draftFromIou(iou));
    focusNext.current = "edit-heading";
  };

  const stopEditing = () => {
    edit.end();
    focusNext.current = "loan-edit";
  };

  const saveEdit = async (fields: IouFields) => {
    if (await save(() => editIou(iou.id, fields), "Saved your changes.")) stopEditing();
  };

  const togglePaid = () =>
    save(
      () => updateIou(iou.id, iou.paid ? { paid: false, paidDate: undefined } : { paid: true, paidDate: todayIso() }),
      iou.paid ? "Moved back to open." : `Marked paid: ${formatMoney(totalCents(iou) / 100)}.`,
    );

  const confirmDelete = () => {
    setConfirmingDelete(false);
    void save(() => deleteIou(iou.id), `Deleted: ${iouLabel(iou)}`, () => navigate(personHref));
  };

  if (edit.draft) {
    return (
      <TabPage
        title="Edit IOU"
        // Back leaves the edit without saving, like Cancel: to this IOU's own page.
        back={{ href: ROUTES.loan(iou.id), to: iouLabel(iou), onNavigate: stopEditing }}
        footer={
          <FormButtons formId={FORM_ID} submitLabel="Save changes">
            <ActionButton onClick={stopEditing}>Cancel</ActionButton>
          </FormButtons>
        }
      >
        {/* Where focus lands on opening the form, so screen readers hear what it's for; the title row shows it. */}
        <VisuallyHidden>
          <h2 id="edit-heading" tabIndex={-1}>
            Edit {iouLabel(iou)}
          </h2>
        </VisuallyHidden>
        <IouForm
          draft={edit.draft}
          setDraft={edit.update}
          people={state.people}
          onSave={saveEdit}
          formId={FORM_ID}
          paidPayments={iou.interest?.paidPayments?.length ?? 0}
        />
      </TabPage>
    );
  }

  const signed = signedAmount(iou);
  const plan = iou.interest;
  const schedule = plan && buildSchedule(iou.amount, plan);
  const paidOn = new Map((plan?.paidPayments ?? []).map((p) => [p.number, p.date]));
  const remaining = signedOutstanding(iou);
  const today = todayIso();
  const now = new Date();
  // One time for this IOU's reminder or every payment date (9:00 AM unless chosen).
  const time = iou.remindAt ?? DEFAULT_REMIND_AT;
  // Every date still due: unpaid payments, or a plain IOU's reminder. Empty once paid.
  const due = dueDates(iou, personName);

  // Google Calendar takes one event per link: the next date due.
  const next = nextDue(due, now);

  const togglePayment = (number: number, cents: number) => {
    const wasPaid = paidOn.has(number);
    const left = outstandingCents(iou) + (wasPaid ? cents : -cents);
    const message = wasPaid
      ? `Payment ${number} moved back to unpaid. ${formatMoney(left / 100)} left.`
      : left === 0
        ? `Payment ${number} paid. This IOU is fully paid.`
        : `Payment ${number} paid (${formatMoney(cents / 100)}). ${formatMoney(left / 100)} left.`;
    return save(() => markPayment(iou.id, number, !wasPaid, today), message);
  };

  return (
    <TabPage title={iouLabel(iou)} back={{ href: personHref, to: personName, onNavigate: navigate }}>

      <section aria-label="IOU details" className="rounded-lg border border-line bg-card p-5 shadow-sm">
        <p className="text-sm font-semibold text-muted">
          {schedule
            ? iou.paid
              ? "Fully repaid"
              : iou.direction === "owesMe"
                ? `${personName} still owes you`
                : `You still owe ${personName}`
            : iou.direction === "owesMe"
              ? `${personName} owes you`
              : `You owe ${personName}`}
        </p>
        {schedule ? (
          <>
            <p className={`mt-1 text-4xl font-bold ${iou.paid ? "text-muted" : balanceTone(remaining)}`}>{formatSigned(remaining)}</p>
            <p className="mt-1 text-sm text-muted">
              {paidOn.size} of {plan.months} payments made · {formatMoney(schedule.totalCents / 100)} to repay in all
            </p>
            <div className="mt-3">
              <ProgressBar value={paidOn.size} max={plan.months} label={`${paidOn.size} of ${plan.months} payments made`} />
            </div>
          </>
        ) : (
          <>
            <p className={`mt-1 text-4xl font-bold ${iou.paid ? "text-muted line-through" : balanceTone(signed)}`}>{formatSigned(signed)}</p>
            {iou.repayAmount !== undefined && (
              <p className="mt-1 text-sm text-muted">
                {iou.direction === "owesMe" ? "Lent" : "Borrowed"} {formatMoney(iou.amount)} · Paying back {formatMoney(iou.repayAmount)}
              </p>
            )}
          </>
        )}
        <dl className="mt-5 grid gap-4 sm:grid-cols-2">
          <Detail term="Person">
            <NavButton variant="link" href={personHref} onNavigate={navigate}>
              {personName}
            </NavButton>
          </Detail>
          <Detail term="Amount">{formatMoney(iou.amount)}</Detail>
          <Detail term="What it was for">{iou.note || <span className="text-muted">Nothing noted</span>}</Detail>
          <Detail term={iou.direction === "owesMe" ? "Date lent" : "Date borrowed"}>{formatDate(iou.date)}</Detail>
          <Detail term="Who owes whom">{iou.direction === "owesMe" ? "They owe me" : "I owe them"}</Detail>
          {!plan && iou.remindOn && !iou.paid && (
            <Detail term="Remind me on">
              {formatDate(iou.remindOn)} at {formatTime(time)}
              {isOverdue(iou.remindOn, time, now) && <span className="font-semibold text-danger"> · Overdue</span>}
            </Detail>
          )}
          {iou.details && (
            <Detail term="Note" wide>
              <span className="whitespace-pre-line">{iou.details}</span>
            </Detail>
          )}
          <Detail term="Status">{iou.paid ? `Paid${iou.paidDate ? ` on ${formatDate(iou.paidDate)}` : ""}` : "Open"}</Detail>
          {schedule && (
            <>
              <Detail term="Repayment plan">{describePlan(iou)}</Detail>
              <Detail term="Total interest">{formatMoney(schedule.interestCents / 100)}</Detail>
              <Detail term="Total to repay">{formatMoney(schedule.totalCents / 100)}</Detail>
            </>
          )}
        </dl>
      </section>

      <div className="mt-4 flex flex-wrap gap-2">
        {/* With a plan, paid status comes from the payments below. One button whose label flips keeps keyboard focus on it. */}
        {!schedule && (
          <ActionButton variant={iou.paid ? "secondary" : "primary"} onClick={() => void togglePaid()}>
            {iou.paid ? "Undo paid" : "Mark paid"}
          </ActionButton>
        )}
        <ActionButton id="loan-edit" onClick={startEditing}>
          Edit
        </ActionButton>
        <ActionButton variant="danger" onClick={() => setConfirmingDelete(true)}>
          Delete
        </ActionButton>
      </div>

      {/* Not from the iPhone Home Screen app, where phone reminders (Settings) do this job. */}
      {next && showCalendarOptions() && (
        <div className="mt-4 flex flex-col gap-1">
          <div className="flex flex-wrap gap-x-4">
            <AddToCalendarButton items={due} filename={icsFilename(iouLabel(iou))} describedBy="calendar-hint" />
            <GoogleCalendarLink item={next} />
          </div>
          <p id="calendar-hint" className="text-sm text-muted">
            Adds {plan ? `each unpaid payment (${due.length})` : "your reminder"} as a 30-minute event at {formatTime(time)} with an alert.
            Google Calendar adds the next date, {formatDate(next.date)}. Nothing is sent anywhere until you save it.
            <IosCalendarHelp />
          </p>
        </div>
      )}

      {schedule && (
        <section aria-labelledby="schedule-title" className="mt-8">
          <h2 id="schedule-title" className="mb-3 text-lg font-semibold text-ink-strong">
            Payment schedule
          </h2>
          <ol className="flex flex-col gap-2">
            {schedule.payments.map((p) => {
              const paidDate = paidOn.get(p.number);
              const overdue = !paidDate && isOverdue(p.dueDate, time, now);
              return (
                <li
                  key={p.number}
                  className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border bg-card p-3 ${overdue ? "border-danger" : "border-line"}`}
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">
                      Payment {p.number} <span className="font-normal text-muted">of {schedule.payments.length}</span>
                    </p>
                    <p className="text-sm text-muted">
                      Due {formatDate(p.dueDate)}, {formatTime(time)} ·{" "}
                      {paidDate ? (
                        <span className="font-semibold text-accent-deep">
                          <span aria-hidden="true">✓ </span>Paid {formatDate(paidDate)}
                        </span>
                      ) : overdue ? (
                        <span className="font-semibold text-danger">Overdue</span>
                      ) : (
                        "Not paid yet"
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className={`font-bold ${paidDate ? "text-muted" : "text-ink-strong"}`}>{formatMoney(p.cents / 100)}</span>
                    {/* Same button either way, so keyboard focus stays put when its label flips. */}
                    <ActionButton
                      variant={paidDate ? "secondary" : "primary"}
                      onClick={() => void togglePayment(p.number, p.cents)}
                      aria-label={paidDate ? `Undo payment ${p.number}` : `Mark payment ${p.number} paid, ${formatMoney(p.cents / 100)}`}
                    >
                      {paidDate ? "Undo" : "Mark paid"}
                    </ActionButton>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <ConfirmDialog
        open={confirmingDelete}
        title="Delete this IOU?"
        message={`“${iouLabel(iou)}” for ${formatMoney(iou.amount)} will be removed from this device. This can't be undone.`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={confirmDelete}
        onCancel={() => setConfirmingDelete(false)}
      />
    </TabPage>
  );
}

function Detail({ term, wide = false, children }: { term: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={`min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
      <dt className="text-sm font-semibold text-muted">{term}</dt>
      <dd className="text-ink [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function describePlan({ interest, remindAt }: Iou) {
  if (!interest) return "";
  const months = `${interest.months} monthly ${interest.months === 1 ? "payment" : "payments"}`;
  return `${interest.annualRate}% a year, ${months} from ${formatDate(interest.firstPaymentDate)}, due at ${formatTime(remindAt ?? DEFAULT_REMIND_AT)}`;
}
