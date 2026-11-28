import { useState } from "react";
import { ListRow, PageHeader, useToast } from "@freeappstore/sdk/ui";
import { AddToCalendarButton, IosCalendarHelp, showCalendarOptions } from "../components/Calendar";
import { RemindersControl } from "../components/Reminders";
import { Initials, balanceTone } from "../components/person";
import { ActionButton, IousPending, NavButton, VisuallyHidden } from "../components/ui";
import { Welcome } from "../components/Welcome";
import { balancesByPerson, formatMoney, formatSigned, type PersonBalance, totals } from "../lib/balances";
import { type DueItem, dueLabel, isOverdue, upcoming, UPCOMING_DAYS } from "../lib/reminders";
import { ROUTES, type Navigate } from "../routes";
import { useIous } from "../storage/useIous";

function personLine(p: PersonBalance) {
  if (p.openCount === 0) return "Settled up";
  // Open IOUs that cancel out (they owe $10, you owe $10) aren't settled, just even.
  const who = p.balance > 0 ? "Owes you" : p.balance < 0 ? "You owe" : "Even";
  return `${who} · ${p.openCount} open`;
}

function PersonRows({ people, navigate }: { people: PersonBalance[]; navigate: Navigate }) {
  return (
    <ul className="flex flex-col gap-2">
      {people.map((p) => (
        // flex-wrap lets the balance drop below the name on a narrow phone at large text, instead of scrolling sideways.
        <li
          key={p.id}
          className="rounded-lg border border-line bg-card shadow-sm [&>button]:flex-wrap [&>button]:rounded-lg [&>button]:border-b-0 [&>button]:px-3 [&>button]:py-3"
        >
          <ListRow
            icon={<Initials name={p.name} balance={p.balance} />}
            title={p.name}
            subtitle={personLine(p)}
            trailing={<span className={`font-bold ${balanceTone(p.balance)}`}>{formatSigned(p.balance)}</span>}
            onClick={() => navigate(ROUTES.person(p.id))}
          />
        </li>
      ))}
    </ul>
  );
}

/** "Sam Lee pays you $88.85" or "Pay Sam Lee $50.00": what is due, from the user's side. */
function dueTitle(item: DueItem) {
  const money = formatMoney(item.cents / 100);
  return item.direction === "owesMe" ? `${item.personName} pays you ${money}` : `Pay ${item.personName} ${money}`;
}

/** How many Due soon rows show before "See all". */
const DUE_SOON_ROWS = 3;

/**
 * Payments and reminders that are overdue or due within the week, each a
 * large link to its Loan page. Not shown at all when nothing is due. Worked out
 * on this device each time Home opens: no sign-in or push messages involved.
 */
function DueSoon({ items, now, navigate }: { items: DueItem[]; now: Date; navigate: Navigate }) {
  const [showAll, setShowAll] = useState(false);
  if (items.length === 0) return null;
  const shown = showAll ? items : items.slice(0, DUE_SOON_ROWS);
  return (
    <section aria-labelledby="due-soon-title" className="mb-4 rounded-lg border border-line bg-card p-4 shadow-sm sm:p-5">
      <h2 id="due-soon-title" className="text-lg font-semibold text-ink-strong">
        Due soon
      </h2>
      <p className="text-sm text-muted">Payments due in the next {UPCOMING_DAYS} days, and any that are overdue.</p>
      <ul id="due-soon-list" className="mt-3 flex flex-col gap-2">
        {shown.map((item) => {
          const late = isOverdue(item.date, item.time, now);
          const href = ROUTES.loan(item.iouId);
          const what = item.kind === "payment" ? `Payment ${item.number} of ${item.of}` : "Reminder";
          return (
            <li key={`${item.iouId}-${item.number ?? "reminder"}`}>
              {/* The whole row is one link, so it's an easy target on a phone. */}
              <a
                href={href}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigate(href);
                }}
                className={`flex min-h-16 items-center gap-3 rounded-lg border bg-paper px-3 py-3 text-ink hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${late ? "border-danger" : "border-line"}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold [overflow-wrap:anywhere]">{dueTitle(item)}</span>
                  <span className="block text-sm text-muted [overflow-wrap:anywhere]">
                    {what} · {item.label}
                  </span>
                  {/* "Overdue" is written out, so it doesn't rely on the red alone. */}
                  <span className={`block text-sm font-semibold ${late ? "text-danger" : "text-ink"}`}>{dueLabel(item.date, item.time, now)}</span>
                </span>
                <span aria-hidden="true" className="shrink-0 text-xl text-muted">
                  →
                </span>
              </a>
            </li>
          );
        })}
      </ul>
      {items.length > DUE_SOON_ROWS && (
        // One button whose label flips, so keyboard focus stays on it.
        <ActionButton className="mt-3" aria-expanded={showAll} aria-controls="due-soon-list" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show fewer" : `See all (${items.length})`}
        </ActionButton>
      )}
      <div className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
        <p className="text-sm font-semibold text-ink">Want phone notifications?</p>
        <RemindersControl variant="card" />
        {showCalendarOptions() && (
          <div className="flex flex-wrap items-center gap-x-2">
            <span id="due-soon-calendar" className="text-sm text-muted">
              Or add these dates to your calendar.
              <IosCalendarHelp />
            </span>
            <AddToCalendarButton items={items} filename="payback-due-soon.ics" describedBy="due-soon-calendar" />
          </div>
        )}
      </div>
    </section>
  );
}

/** The top bar already shows the name and icon; keep the h1 for screen readers and Shell's focus-on-navigate. */
function HomeHeader() {
  return (
    <VisuallyHidden>
      <PageHeader title="PayBack" />
    </VisuallyHidden>
  );
}

export function HomePage({ navigate }: { navigate: Navigate }) {
  // Read fresh on every visit to Home; totals are always derived, never stored.
  const { state, retry } = useIous();
  const toast = useToast();

  if (state.status !== "ready") {
    return (
      <>
        <HomeHeader />
        <IousPending state={state} onRetry={retry} />
      </>
    );
  }

  const { ious, people: saved } = state;

  // First use: the Welcome screen instead of empty balances.
  if (ious.length === 0 && saved.length === 0) {
    return (
      <>
        <HomeHeader />
        <Welcome navigate={navigate} />
      </>
    );
  }

  const { owedToMe, iOwe, net } = totals(ious);
  const people = balancesByPerson(ious, saved);
  // Biggest open balance first (balancesByPerson's order); people with nothing open go in a collapsed section.
  const open = people.filter((p) => p.openCount > 0);
  const settled = people.filter((p) => p.openCount === 0);
  const now = new Date();
  const due = upcoming(ious, saved, now);

  // People are sorted by biggest open balance, so the first unsettled one is the most pressing.
  const settleUp = () => {
    const next = people.find((p) => p.balance !== 0);
    if (next) navigate(ROUTES.person(next.id));
    else toast.show("Everything's settled. Nobody owes anything.", { variant: "success" });
  };

  return (
    <>
      <HomeHeader />

      <DueSoon items={due} now={now} navigate={navigate} />

      <section aria-labelledby="net-label" className="rounded-lg border border-line bg-card p-5 shadow-sm">
        <h2 id="net-label" className="text-lg font-semibold text-muted">
          Net balance
        </h2>
        <p className={`mt-1 text-4xl font-bold ${balanceTone(net)}`}>{formatSigned(net)}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <span className="rounded-full bg-success-soft px-3 py-1 text-sm font-semibold text-success">
            Owed to me {formatMoney(owedToMe)}
          </span>
          <span className="rounded-full bg-danger-soft px-3 py-1 text-sm font-semibold text-danger">
            I owe {formatMoney(iOwe)}
          </span>
        </div>
      </section>

      <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
        <NavButton variant="primary" className="w-full px-2! text-center [overflow-wrap:normal] max-[359px]:text-sm" href={`${ROUTES.addIou}?direction=owesMe`} onNavigate={navigate}>
          I lent
        </NavButton>
        <NavButton variant="primary" className="w-full px-2! text-center [overflow-wrap:normal] max-[359px]:text-sm" href={`${ROUTES.addIou}?direction=iOwe`} onNavigate={navigate}>
          I borrowed
        </NavButton>
        <ActionButton className="w-full px-2! text-center [overflow-wrap:normal] max-[359px]:text-sm" onClick={settleUp}>
          Settle up
        </ActionButton>
      </div>

      <h2 className="mt-8 mb-3 text-lg font-semibold text-ink-strong">People</h2>
      {open.length > 0 ? (
        <PersonRows people={open} navigate={navigate} />
      ) : (
        <p className="rounded-lg border border-line bg-card p-4 text-muted">Nobody has anything open right now.</p>
      )}

      {settled.length > 0 && (
        <details className="group mt-6">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-sm text-ink-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
            <span aria-hidden="true" className="inline-block text-lg transition-transform group-open:rotate-90">
              ›
            </span>
            <h2 className="text-lg font-semibold">
              Settled up <span className="font-normal text-muted">({settled.length})</span>
            </h2>
          </summary>
          <div className="mt-3">
            <PersonRows people={settled} navigate={navigate} />
          </div>
        </details>
      )}
    </>
  );
}
