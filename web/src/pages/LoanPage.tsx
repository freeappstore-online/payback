import { type ReactNode, useEffect, useRef, useState } from "react";
import { ConfirmDialog, EmptyState, PageHeader, useDocumentTitle } from "@freeappstore/sdk/ui";
import { balanceTone } from "../components/person";
import { type IouDraft, type IouFields, IouForm, draftFromIou } from "../components/IouForm";
import { ActionButton, Actions, IousPending, NavButton } from "../components/ui";
import { formatDate, formatMoney, formatSigned, iouLabel, signedAmount, todayIso } from "../lib/balances";
import { pwa } from "../pwa";
import { ROUTES, type Navigate } from "../routes";
import { deleteIou, updateIou } from "../storage/ious";
import { useIouSaver, useIous } from "../storage/useIous";
import type { Iou } from "../types/iou";

const sameDraft = (a: IouDraft, b: IouDraft) => (Object.keys(a) as (keyof IouDraft)[]).every((k) => a[k] === b[k]);

/** The Edit form's draft lives in App so it survives a trip to Profile and back. */
export interface LoanEdit {
  draft: IouDraft | null;
  start: (draft: IouDraft) => void;
  update: (update: (d: IouDraft) => IouDraft) => void;
  end: () => void;
}

export function LoanPage({ id, navigate, edit }: { id: string; navigate: Navigate; edit: LoanEdit }) {
  const { state, reload, retry } = useIous();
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
      <>
        <PageHeader title="IOU" />
        <IousPending state={state} onRetry={retry} />
      </>
    );
  }

  if (!iou) {
    return (
      <>
        <PageHeader title="IOU not found" />
        <EmptyState
          title="We couldn't find this IOU"
          message="It may have been deleted, or the link may be wrong."
          action={
            <NavButton variant="primary" href={ROUTES.home} onNavigate={navigate}>
              Back to Home
            </NavButton>
          }
        />
      </>
    );
  }

  const personHref = ROUTES.person(iou.person);

  const startEditing = () => {
    edit.start(draftFromIou(iou));
    focusNext.current = "edit-heading";
  };

  const stopEditing = () => {
    edit.end();
    focusNext.current = "loan-edit";
  };

  const saveEdit = async (fields: IouFields) => {
    if (await save(() => updateIou(iou.id, fields), "Saved your changes.")) stopEditing();
  };

  const togglePaid = () =>
    save(
      () => updateIou(iou.id, iou.paid ? { paid: false, paidDate: undefined } : { paid: true, paidDate: todayIso() }),
      iou.paid ? "Moved back to open." : `Marked paid: ${formatMoney(iou.amount)}.`,
    );

  const confirmDelete = () => {
    setConfirmingDelete(false);
    void save(() => deleteIou(iou.id), `Deleted: ${iouLabel(iou)}`, () => navigate(personHref));
  };

  if (edit.draft) {
    return (
      <>
        <PageHeader title={iouLabel(iou)} />
        <h2 id="edit-heading" tabIndex={-1} className="mb-3 text-lg font-semibold text-ink-strong focus:outline-none">
          Edit this IOU
        </h2>
        <IouForm draft={edit.draft} setDraft={edit.update} onSave={saveEdit} submitLabel="Save changes">
          <ActionButton onClick={stopEditing}>Cancel</ActionButton>
        </IouForm>
      </>
    );
  }

  const signed = signedAmount(iou);

  return (
    <>
      <PageHeader title={iouLabel(iou)} />

      <section aria-label="IOU details" className="rounded-lg border border-line bg-card p-5 shadow-sm">
        <p className="text-sm font-semibold text-muted">{iou.direction === "owesMe" ? `${iou.person} owes you` : `You owe ${iou.person}`}</p>
        <p className={`mt-1 text-4xl font-bold ${iou.paid ? "text-muted line-through" : balanceTone(signed)}`}>{formatSigned(signed)}</p>
        <dl className="mt-5 grid gap-4 sm:grid-cols-2">
          <Detail term="Person">
            <NavButton variant="link" href={personHref} onNavigate={navigate}>
              {iou.person}
            </NavButton>
          </Detail>
          <Detail term="Amount">{formatMoney(iou.amount)}</Detail>
          <Detail term="What it was for">{iou.note || <span className="text-muted">Nothing noted</span>}</Detail>
          <Detail term="Date">{formatDate(iou.date)}</Detail>
          <Detail term="Who owes whom">{iou.direction === "owesMe" ? "They owe me" : "I owe them"}</Detail>
          <Detail term="Status">{iou.paid ? `Paid${iou.paidDate ? ` on ${formatDate(iou.paidDate)}` : ""}` : "Open"}</Detail>
          {iou.interest && <Detail term="Repayment plan">{describePlan(iou)}</Detail>}
        </dl>
      </section>

      <div className="mt-4 flex flex-wrap gap-2">
        {/* One button whose label flips, so keyboard focus stays on it after the change. */}
        <ActionButton variant={iou.paid ? "secondary" : "primary"} onClick={() => void togglePaid()}>
          {iou.paid ? "Undo paid" : "Mark paid"}
        </ActionButton>
        <ActionButton id="loan-edit" onClick={startEditing}>
          Edit
        </ActionButton>
        <ActionButton variant="danger" onClick={() => setConfirmingDelete(true)}>
          Delete
        </ActionButton>
      </div>

      <Actions>
        <NavButton variant="link" href={personHref} onNavigate={navigate}>
          Back to {iou.person}
        </NavButton>
      </Actions>

      <ConfirmDialog
        open={confirmingDelete}
        title="Delete this IOU?"
        message={`“${iouLabel(iou)}” for ${formatMoney(iou.amount)} will be removed from this device. This can't be undone.`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={confirmDelete}
        onCancel={() => setConfirmingDelete(false)}
      />
    </>
  );
}

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm font-semibold text-muted">{term}</dt>
      <dd className="text-ink [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function describePlan({ interest }: Iou) {
  if (!interest) return "";
  const months = `${interest.months} monthly ${interest.months === 1 ? "payment" : "payments"}`;
  return `${interest.annualRate}% a year, ${months} from ${formatDate(interest.firstPaymentDate)}`;
}
