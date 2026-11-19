import { type ReactNode, useRef, useState } from "react";
import { ConfirmDialog, EmptyState, PageHeader, useDocumentTitle } from "@freeappstore/sdk/ui";
import { Initials, balanceTone } from "../components/person";
import { ActionButton, IousPending, NavButton } from "../components/ui";
import { formatDate, formatMoney, formatSigned, iouLabel as label, personKey, signedAmount as signed, todayIso, totals } from "../lib/balances";
import { ROUTES, type Navigate } from "../routes";
import { deleteIou, updateIou } from "../storage/ious";
import { useIouSaver, useIous } from "../storage/useIous";
import type { Iou } from "../types/iou";

export function PersonPage({ name, navigate }: { name: string; navigate: Navigate }) {
  const { state, reload, retry } = useIous();
  const save = useIouSaver(reload);
  const ious = state.status === "ready" ? state.ious.filter((i) => personKey(i.person) === personKey(name)) : [];
  const [toDelete, setToDelete] = useState<Iou | null>(null);
  const openHeading = useRef<HTMLHeadingElement>(null);
  const paidSummary = useRef<HTMLElement>(null);

  // Use the spelling from the link (what Home shows) so it stays put as IOUs are deleted.
  const displayName = name.trim() || ious[0]?.person.trim() || "Unknown";
  useDocumentTitle(`${displayName} — PayBack`);

  const markPaid = async (iou: Iou) => {
    if (await save(() => updateIou(iou.id, { paid: true, paidDate: todayIso() }), `Marked paid: ${label(iou)} (${formatMoney(iou.amount)})`)) {
      // The button just disappeared; keep keyboard focus nearby.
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

  const addHref = `${ROUTES.addIou}?person=${encodeURIComponent(displayName)}`;

  if (state.status !== "ready") {
    return (
      <>
        <PageHeader title={displayName} />
        <IousPending state={state} onRetry={retry} />
      </>
    );
  }

  if (ious.length === 0) {
    return (
      <>
        <PageHeader title={displayName} />
        <EmptyState
          title="Nothing here"
          message={`There are no IOUs with ${displayName}.`}
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <NavButton variant="primary" href={ROUTES.home} onNavigate={navigate}>
                Back to Home
              </NavButton>
              <NavButton href={addHref} onNavigate={navigate}>
                Add an IOU
              </NavButton>
            </div>
          }
        />
      </>
    );
  }

  const { net } = totals(ious);
  const open = ious.filter((i) => !i.paid).sort((a, b) => b.date.localeCompare(a.date));
  const paid = ious.filter((i) => i.paid).sort((a, b) => (b.paidDate ?? "").localeCompare(a.paidDate ?? ""));

  return (
    <>
      <PageHeader
        title={
          <span className="flex min-w-0 items-center gap-3">
            <Initials name={displayName} balance={net} size="lg" />
            <span className="min-w-0">{displayName}</span>
          </span>
        }
      />

      <section aria-label="Balance" className="rounded-lg border border-line bg-card p-5 shadow-sm">
        <p className="text-sm font-semibold text-muted">
          {net > 0 ? `${displayName} owes you` : net < 0 ? `You owe ${displayName}` : "All settled"}
        </p>
        <p className={`mt-1 text-4xl font-bold ${balanceTone(net)}`}>{formatSigned(net)}</p>
        <NavButton variant="primary" className="mt-4" href={addHref} onNavigate={navigate}>
          Add another IOU
        </NavButton>
      </section>

      <h2 ref={openHeading} tabIndex={-1} className="mt-8 mb-3 text-lg font-semibold text-ink-strong focus:outline-none">
        Open <span className="font-normal text-muted">({open.length})</span>
      </h2>
      {open.length === 0 ? (
        <p className="rounded-lg border border-line bg-card p-4 text-muted">Nothing open. You're square with {displayName}.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {open.map((iou) => (
            <IouCard key={iou.id} iou={iou} navigate={navigate} meta={`${formatDate(iou.date)} · ${iou.direction === "owesMe" ? "They owe you" : "You owe"}`}>
              <ActionButton variant="primary" onClick={() => void markPaid(iou)}>
                Mark paid
              </ActionButton>
              <ActionButton variant="danger" onClick={() => setToDelete(iou)} aria-label={`Delete ${label(iou)}`}>
                Delete
              </ActionButton>
            </IouCard>
          ))}
        </ul>
      )}

      {paid.length > 0 && (
        <details className="group mt-8">
          <summary
            ref={paidSummary}
            className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-sm text-ink-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden"
          >
            <span aria-hidden="true" className="inline-block text-lg transition-transform group-open:rotate-90">
              ›
            </span>
            <h2 className="text-lg font-semibold">
              Paid <span className="font-normal text-muted">({paid.length})</span>
            </h2>
          </summary>
          <ul className="mt-3 flex flex-col gap-2">
            {paid.map((iou) => (
              <IouCard
                key={iou.id}
                iou={iou}
                navigate={navigate}
                settled
                meta={`${formatDate(iou.date)} · Paid ${iou.paidDate ? formatDate(iou.paidDate) : ""}`.trim()}
              >
                <ActionButton onClick={() => void undoPaid(iou)} aria-label={`Undo paid: ${label(iou)}`}>
                  Undo
                </ActionButton>
                <ActionButton variant="danger" onClick={() => setToDelete(iou)} aria-label={`Delete ${label(iou)}`}>
                  Delete
                </ActionButton>
              </IouCard>
            ))}
          </ul>
        </details>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title="Delete this IOU?"
        message={toDelete ? `“${label(toDelete)}” for ${formatMoney(toDelete.amount)} will be removed from this device. This can't be undone.` : ""}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setToDelete(null)}
      />
    </>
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
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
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
        <p className={`shrink-0 font-bold ${settled ? "text-muted line-through" : balanceTone(signed(iou))}`}>
          {formatSigned(signed(iou))}
        </p>
      </div>
      <div className="relative flex flex-wrap gap-2">{children}</div>
    </li>
  );
}
