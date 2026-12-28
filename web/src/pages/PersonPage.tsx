import { type ReactNode, useEffect, useRef, useState } from "react";
import { EmptyState, useDocumentTitle, useToast } from "@freeappstore/sdk/ui";
import { ConfirmDialog } from "../components/dialogs";
import { Initials, balanceTone } from "../components/person";
import { PersonForm, type ProfileDraft, type ProfileErrors, draftFromPerson } from "../components/PersonForm";
import { ActionButton, IousPending, NavButton } from "../components/ui";
import { FormButtons } from "../components/IouForm";
import { TabPage } from "../components/TabHeader";
import {
  formatDate,
  formatMoney,
  formatSigned,
  iouLabel as label,
  personBalanceWording,
  signedAmount as signed,
  signedOutstanding,
  todayIso,
  totals,
} from "../lib/balances";
import { lastPaidNumber, nextUnpaid, outstandingCents, totalCents } from "../lib/repayments";
import { findByName } from "../lib/people";
import type { RouteDraft } from "../lib/useRouteDraft";
import { pwa } from "../pwa";
import { ROUTES, type Navigate } from "../routes";
import { deleteIou, markPayment, mergePerson, removePerson, savePerson, settleAll, storageProblem, updateIou } from "../storage/ious";
import { useIouSaver, useIous } from "../storage/useIous";
import type { Iou, Person, PersonProfile } from "../types/iou";

const sameDraft = (a: ProfileDraft, b: ProfileDraft) => (Object.keys(a) as (keyof ProfileDraft)[]).every((k) => a[k] === b[k]);

/** A rename that clashes with someone else, waiting for the user to choose whether to merge. */
interface PendingMerge {
  other: Person;
  edits: PersonProfile;
}

const PROFILE_FORM_ID = "profile-form";

export function PersonPage({ id, navigate, edit }: { id: string; navigate: Navigate; edit: RouteDraft<ProfileDraft> }) {
  const toast = useToast();
  const toPeople = { href: ROUTES.people, to: "People", onNavigate: navigate };
  const { state, reload, retry } = useIous();
  const save = useIouSaver(reload);
  const [toDelete, setToDelete] = useState<Iou | null>(null);
  const [pendingMerge, setPendingMerge] = useState<PendingMerge | null>(null);
  const [confirmingDeletePerson, setConfirmingDeletePerson] = useState(false);
  const [confirmingSettleAll, setConfirmingSettleAll] = useState(false);
  // Settled IOUs show the latest 3 until "See more".
  const [showAllPaid, setShowAllPaid] = useState(false);
  const openHeading = useRef<HTMLHeadingElement>(null);
  const paidSummary = useRef<HTMLHeadingElement>(null);

  // Links from before people had ids used the name, e.g. /person/Sam. Those still work.
  const people = state.status === "ready" ? state.people : [];
  const person = people.find((p) => p.id === id) ?? findByName(people, id);
  const ious = state.status === "ready" && person ? state.ious.filter((i) => i.personId === person.id) : [];
  useDocumentTitle(`${person?.name ?? "Person"} — PayBack`);

  // Move keyboard focus once the screen has switched between viewing and editing.
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    if (!focusNext.current) return;
    document.getElementById(focusNext.current)?.focus();
    focusNext.current = null;
  });

  // Don't let an app update reload the page over unsaved profile edits.
  const dirty = useRef(false);
  dirty.current = !!(edit.draft && person && !sameDraft(edit.draft, draftFromPerson(person)));
  useEffect(() => pwa.addBusyGuard(() => dirty.current), []);

  if (state.status !== "ready") {
    return (
      <TabPage title="Person" back={toPeople}>
        <IousPending state={state} onRetry={retry} />
      </TabPage>
    );
  }

  if (!person) {
    return (
      <TabPage title="Person not found" back={toPeople}>
        <EmptyState
          title="We couldn't find this person"
          message="They may have been merged into someone else, or the link may be wrong."
          action={
            <NavButton variant="primary" href={ROUTES.home} onNavigate={navigate}>
              Back to Home
            </NavButton>
          }
        />
      </TabPage>
    );
  }

  const markPaid = async (iou: Iou) => {
    if (await save(() => updateIou(iou.id, { paid: true, paidDate: todayIso() }), `Marked paid: ${label(iou)} (${formatMoney(totalCents(iou) / 100)})`)) {
      // The button just disappeared; keep keyboard focus nearby.
      openHeading.current?.focus();
    }
  };

  // An IOU with a plan is paid one payment at a time. Focus stays on the button
  // unless this was the last payment, when the card moves to Paid.
  const payNext = async (iou: Iou) => {
    const next = nextUnpaid(iou);
    if (!next) return;
    const left = outstandingCents(iou) - next.cents;
    const message =
      left === 0
        ? `Payment ${next.number} paid. ${label(iou)} is fully paid.`
        : `Payment ${next.number} paid (${formatMoney(next.cents / 100)}). ${formatMoney(left / 100)} left on ${label(iou)}.`;
    if ((await save(() => markPayment(iou.id, next.number, true, todayIso()), message)) && left === 0) openHeading.current?.focus();
  };

  // Undoes the most recent payment, which reopens the IOU.
  const undoLastPayment = async (iou: Iou) => {
    const number = lastPaidNumber(iou);
    if (number === undefined) return;
    if (await save(() => markPayment(iou.id, number, false, todayIso()), `Payment ${number} moved back to unpaid: ${label(iou)}`)) {
      openHeading.current?.focus();
    }
  };

  const undoPaid = async (iou: Iou) => {
    if (await save(() => updateIou(iou.id, { paid: false, paidDate: undefined }), `Moved back to open: ${label(iou)}`)) {
      openHeading.current?.focus();
    }
  };

  const confirmDelete = async () => {
    const iou = toDelete;
    setToDelete(null);
    if (!iou) return;
    if (await save(() => deleteIou(iou.id), `Deleted: ${label(iou)}`)) (iou.paid ? paidSummary : openHeading).current?.focus();
  };

  const startEditing = () => {
    edit.start(draftFromPerson(person));
    focusNext.current = "profile-heading";
  };

  const stopEditing = () => {
    edit.end();
    focusNext.current = "profile-edit";
  };

  const saveProfile = async (profile: PersonProfile): Promise<ProfileErrors | void> => {
    const result = await savePerson(person.id, profile);
    if (!result.ok) {
      toast.show(`Couldn't save. ${storageProblem(result.reason)}`, { variant: "error" });
      return;
    }
    if (result.value.status === "missing") {
      toast.show("This person is no longer on this device.", { variant: "error" });
      await reload();
      return;
    }
    if (result.value.status === "conflict") {
      const { other } = result.value;
      setPendingMerge({ other, edits: profile });
      // Shown on the name field if the user chooses not to merge.
      return { name: `${other.name} is already in your people. Choose a different name, or save again to merge.` };
    }
    await reload();
    toast.show("Saved profile.", { variant: "success" });
    stopEditing();
  };

  const confirmMerge = async () => {
    const merge = pendingMerge;
    setPendingMerge(null);
    if (!merge) return;
    const result = await mergePerson(person.id, merge.other.id, merge.edits);
    if (!result.ok) {
      toast.show(`Couldn't merge. ${storageProblem(result.reason)}`, { variant: "error" });
      return;
    }
    if (!result.value) {
      toast.show("One of these people is no longer on this device.", { variant: "error" });
      await reload();
      return;
    }
    edit.end();
    toast.show(`Merged ${person.name} into ${result.value.name}.`, { variant: "success" });
    navigate(ROUTES.person(result.value.id));
  };

  const deleteThisPerson = async () => {
    setConfirmingDeletePerson(false);
    const result = await removePerson(person.id);
    if (!result.ok) {
      toast.show(`Couldn't delete. ${storageProblem(result.reason)}`, { variant: "error" });
      return;
    }
    if (result.value === undefined) {
      toast.show("This person is no longer on this device.", { variant: "error" });
      await reload();
      return;
    }
    edit.end();
    const removed = result.value;
    toast.show(`Deleted ${person.name}${removed > 0 ? ` and ${removed === 1 ? "1 IOU" : `${removed} IOUs`}` : ""}.`, { variant: "success" });
    navigate(ROUTES.home);
  };

  const { net } = totals(ious);
  const addHref = `${ROUTES.addIou}?personId=${encodeURIComponent(person.id)}`;
  // The title row: back to People, their initials and name.
  const page = { title: person.name, back: toPeople, icon: <Initials name={person.name} balance={net} /> };

  if (edit.draft) {
    const moving = state.ious.filter((i) => i.personId === person.id).length;
    return (
      <TabPage
        {...page}
        // Back leaves the edit without saving, like Cancel, to their page.
        back={{ href: ROUTES.person(person.id), to: person.name, onNavigate: stopEditing }}
        footer={
          <FormButtons formId={PROFILE_FORM_ID} submitLabel="Save profile">
            <ActionButton onClick={stopEditing}>Cancel</ActionButton>
          </FormButtons>
        }
      >
        <h2 id="profile-heading" tabIndex={-1} className="mb-3 text-lg font-semibold text-ink-strong focus:outline-none">
          Edit profile
        </h2>
        <PersonForm draft={edit.draft} setDraft={edit.update} onSave={saveProfile} formId={PROFILE_FORM_ID} />
        <ConfirmDialog
          open={pendingMerge !== null}
          title={pendingMerge ? `Merge with ${pendingMerge.other.name}?` : ""}
          message={
            pendingMerge
              ? `${pendingMerge.other.name} is already in your people. Merging moves ${moving === 1 ? "the 1 IOU" : `all ${moving} IOUs`} with ${person.name} to ${pendingMerge.other.name}, copies over any contact details ${pendingMerge.other.name} doesn't have, keeps both notes, and removes ${person.name}. This can't be undone.`
              : ""
          }
          confirmLabel="Merge"
          onConfirm={() => void confirmMerge()}
          onCancel={() => setPendingMerge(null)}
        />
      </TabPage>
    );
  }

  const open = ious.filter((i) => !i.paid).sort((a, b) => b.date.localeCompare(a.date));
  const paid = ious.filter((i) => i.paid).sort((a, b) => (b.paidDate ?? "").localeCompare(a.paidDate ?? ""));
  const PAID_SHOWN = 3;
  const shownPaid = showAllPaid ? paid : paid.slice(0, PAID_SHOWN);
  const wording = personBalanceWording(ious, person.name);

  const confirmSettleAll = async () => {
    setConfirmingSettleAll(false);
    const n = open.length;
    if (await save(() => settleAll(person.id, todayIso()), `Settled up with ${person.name}: ${n === 1 ? "1 IOU" : `${n} IOUs`} marked paid.`)) {
      openHeading.current?.focus();
    }
  };
  const hasDetails = person.nickname || person.phone || person.email || person.note;

  return (
    <TabPage {...page}>

      <section aria-labelledby="profile-title" className="rounded-lg border border-line bg-card p-5 shadow-sm">
        <h2 id="profile-title" className="text-lg font-semibold text-ink-strong">
          Profile
        </h2>
        {hasDetails ? (
          <dl className="mt-3 grid gap-4 sm:grid-cols-2">
            {person.nickname && <Detail term="Nickname">{person.nickname}</Detail>}
            {person.phone && (
              <Detail term="Phone">
                <a className="text-accent-deep underline" href={`tel:${person.phone.replace(/[^\d+]/g, "")}`}>
                  {person.phone}
                </a>
              </Detail>
            )}
            {person.email && (
              <Detail term="Email">
                <a className="text-accent-deep underline" href={`mailto:${person.email}`}>
                  {person.email}
                </a>
              </Detail>
            )}
            {person.note && (
              <Detail term="Note" wide>
                <span className="whitespace-pre-line">{person.note}</span>
              </Detail>
            )}
          </dl>
        ) : (
          <p className="mt-2 text-muted">No contact details or note yet.</p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <ActionButton id="profile-edit" onClick={startEditing}>
            Edit profile
          </ActionButton>
          <ActionButton variant="danger" onClick={() => setConfirmingDeletePerson(true)}>
            Delete person
          </ActionButton>
        </div>
      </section>

      <section aria-label="Balance" className="mt-4 rounded-lg border border-line bg-card p-5 shadow-sm">
        <p className="text-sm font-semibold text-muted">{wording.headline}</p>
        <p className={`mt-1 text-4xl font-bold ${balanceTone(net)}`}>{formatSigned(net)}</p>
        {/* Money going both ways: the net figure above, and what makes it up. */}
        {wording.breakdown && <p className="mt-1 text-sm text-muted">{wording.breakdown}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <NavButton variant="primary" href={addHref} onNavigate={navigate}>
            {ious.length > 0 ? "Add another IOU" : "Add an IOU"}
          </NavButton>
          {open.length > 0 && <ActionButton onClick={() => setConfirmingSettleAll(true)}>Settle all</ActionButton>}
        </div>
      </section>

      <h2 ref={openHeading} tabIndex={-1} className="mt-8 mb-3 text-lg font-semibold text-ink-strong focus:outline-none">
        Open <span className="font-normal text-muted">({open.length})</span>
      </h2>
      {open.length === 0 ? (
        <p className="rounded-lg border border-line bg-card p-4 text-muted">
          {ious.length === 0 ? `No IOUs with ${person.name} yet.` : `Nothing open. You're square with ${person.name}.`}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {open.map((iou) => {
            const next = nextUnpaid(iou);
            return (
              <IouCard
                key={iou.id}
                iou={iou}
                navigate={navigate}
                meta={`${formatDate(iou.date)} · ${iou.direction === "owesMe" ? "They owe you" : "You owe"}${planProgress(iou)}`}
              >
                {next ? (
                  <ActionButton
                    variant="primary"
                    onClick={() => void payNext(iou)}
                    aria-label={`Mark payment ${next.number} paid: ${label(iou)}, ${formatMoney(next.cents / 100)}`}
                  >
                    Mark payment {next.number} paid
                  </ActionButton>
                ) : (
                  <ActionButton variant="primary" onClick={() => void markPaid(iou)}>
                    Mark paid
                  </ActionButton>
                )}
                <ActionButton variant="danger" onClick={() => setToDelete(iou)} aria-label={`Delete ${label(iou)}`}>
                  Delete
                </ActionButton>
              </IouCard>
            );
          })}
        </ul>
      )}

      {paid.length > 0 && (
        <section aria-labelledby="paid-title" className="mt-8">
          <h2 id="paid-title" ref={paidSummary} tabIndex={-1} className="mb-3 text-lg font-semibold text-ink-strong focus:outline-none">
            Paid <span className="font-normal text-muted">({paid.length})</span>
          </h2>
          <ul id="paid-list" className="flex flex-col gap-2">
            {shownPaid.map((iou) => (
              <IouCard
                key={iou.id}
                iou={iou}
                navigate={navigate}
                settled
                meta={`${formatDate(iou.date)} · Paid ${iou.paidDate ? formatDate(iou.paidDate) : ""}`.trim()}
              >
                {iou.interest ? (
                  <ActionButton onClick={() => void undoLastPayment(iou)} aria-label={`Undo last payment: ${label(iou)}`}>
                    Undo last payment
                  </ActionButton>
                ) : (
                  <ActionButton onClick={() => void undoPaid(iou)} aria-label={`Undo paid: ${label(iou)}`}>
                    Undo
                  </ActionButton>
                )}
                <ActionButton variant="danger" onClick={() => setToDelete(iou)} aria-label={`Delete ${label(iou)}`}>
                  Delete
                </ActionButton>
              </IouCard>
            ))}
          </ul>
          {paid.length > PAID_SHOWN && (
            // One button whose label flips, so keyboard focus stays on it.
            <ActionButton className="mt-3" aria-expanded={showAllPaid} aria-controls="paid-list" onClick={() => setShowAllPaid((v) => !v)}>
              {showAllPaid ? "Show fewer" : `See more (${paid.length - PAID_SHOWN})`}
            </ActionButton>
          )}
        </section>
      )}

      <ConfirmDialog
        open={confirmingSettleAll}
        title={`Settle all with ${person.name}?`}
        message={`All ${open.length === 1 ? "1 open IOU" : `${open.length} open IOUs`} with ${person.name} will be marked paid today, including any instalments still to pay. You can undo each one under Paid.`}
        confirmLabel="Settle all"
        onConfirm={() => void confirmSettleAll()}
        onCancel={() => setConfirmingSettleAll(false)}
      />

      <ConfirmDialog
        open={toDelete !== null}
        title="Delete this IOU?"
        message={toDelete ? `“${label(toDelete)}” for ${formatMoney(toDelete.amount)} will be removed from this device. This can't be undone.` : ""}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setToDelete(null)}
      />

      <ConfirmDialog
        open={confirmingDeletePerson}
        title={`Delete ${person.name}?`}
        message={
          ious.length === 0
            ? `${person.name} will be removed from this device. They have no IOUs. This can't be undone.`
            : `${person.name} and ${ious.length === 1 ? "their 1 IOU" : `all ${ious.length} of their IOUs`} (${open.length} open, ${paid.length} paid) will be deleted from this device. This can't be undone.`
        }
        confirmLabel="Delete person"
        variant="danger"
        onConfirm={() => void deleteThisPerson()}
        onCancel={() => setConfirmingDeletePerson(false)}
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

/**
 * One IOU. Tapping anywhere on the card opens its Loan page: the title link
 * stretches over the card, and the buttons sit above that link.
 */
function IouCard({
  iou,
  meta,
  navigate,
  settled = false,
  children,
}: {
  iou: Iou;
  meta: string;
  navigate: Navigate;
  settled?: boolean;
  children: ReactNode;
}) {
  const href = ROUTES.loan(iou.id);
  return (
    <li className="relative flex flex-col gap-3 rounded-lg border border-line bg-card p-4 shadow-sm hover:border-line-strong">
      {/* The amount wraps below the title at large text, rather than squeezing the title mid-word. */}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 grow basis-28">
          <a
            href={href}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              navigate(href);
            }}
            className="font-semibold text-ink [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-lg hover:underline focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-accent"
          >
            {label(iou)}
          </a>
          <p className="text-sm text-muted">{meta}</p>
        </div>
        {/* Open IOUs show what is still owed; paid ones show the full amount repaid. */}
        <p className={`shrink-0 font-bold ${settled ? "text-muted line-through" : balanceTone(signed(iou))}`}>
          {formatSigned(settled ? signed(iou) : signedOutstanding(iou))}
        </p>
      </div>
      <div className="relative flex flex-wrap gap-2">{children}</div>
    </li>
  );
}

/** " · 3 of 12 payments made" for an IOU with a plan. */
function planProgress(iou: Iou) {
  const plan = iou.interest;
  return plan ? ` · ${plan.paidPayments?.length ?? 0} of ${plan.months} payments made` : "";
}
