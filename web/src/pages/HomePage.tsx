import { useState } from "react";
import { Badge, ListRow, PageHeader, SearchInput } from "@freeappstore/sdk/ui";
import { Initials, balanceTone } from "../components/person";
import { ActionButton, IousPending, VisuallyHidden } from "../components/ui";
import { Welcome } from "../components/Welcome";
import {
  balancesByPerson,
  formatMoney,
  formatSigned,
  lastSettledByPerson,
  nameMatches,
  type PeopleSort,
  type PersonBalance,
  sortBySettled,
  sortPeopleBy,
  totals,
} from "../lib/balances";
import { dueByPerson, type PersonDue } from "../lib/reminders";
import { ROUTES, type Navigate } from "../routes";
import { useIous } from "../storage/useIous";

function personLine(p: PersonBalance) {
  if (p.openCount === 0) return "Settled up";
  // Open IOUs that cancel out (they owe $10, you owe $10) aren't settled, just even.
  const who = p.balance > 0 ? "Owes you" : p.balance < 0 ? "You owe" : "Even";
  return `${who} · ${p.openCount} open`;
}

/** "Overdue" (red) or "Due soon" (amber edge, dark text for contrast), from the person's reminder and payment dates. */
function DueBadge({ due }: { due?: PersonDue }) {
  if (due?.state === "overdue") return <Badge variant="danger">Overdue</Badge>;
  if (due?.state === "soon")
    return (
      <Badge variant="warning" className="text-ink!">
        Due soon
      </Badge>
    );
  return null;
}

function PersonRows({ people, due, navigate }: { people: PersonBalance[]; due: Map<string, PersonDue>; navigate: Navigate }) {
  return (
    <ul className="flex flex-col gap-2">
      {people.map((p) => (
        // flex-wrap lets the balance drop below the name on a narrow phone at large text, instead of scrolling
        // sideways; the 7rem basis on the name makes it wrap rather than squeezing the name to a letter.
        <li
          key={p.id}
          className="rounded-lg border border-line bg-card shadow-sm [&>button]:flex-wrap [&>button]:rounded-lg [&>button]:border-b-0 [&>button]:px-3 [&>button]:py-3 [&>button>.flex-1]:basis-28"
        >
          <ListRow
            icon={<Initials name={p.name} balance={p.balance} />}
            title={p.name}
            subtitle={personLine(p)}
            trailing={
              <span className="flex flex-col items-end gap-1">
                <span className={`font-bold ${balanceTone(p.balance)}`}>{formatSigned(p.balance)}</span>
                <DueBadge due={due.get(p.id)} />
              </span>
            }
            onClick={() => navigate(ROUTES.person(p.id))}
          />
        </li>
      ))}
    </ul>
  );
}

/** The search box appears once there are more people than this. */
const SEARCH_FROM = 6;
/** Settled up shows this many (most recent first) until "See more". */
const SETTLED_SHOWN = 3;

/** The people list's order, remembered on this device. */
const SORT_KEY = "payback:people-sort";
const SORTS: { value: PeopleSort; label: string }[] = [
  { value: "owed", label: "Most owed" },
  { value: "name", label: "Name" },
  { value: "urgent", label: "Most urgent" },
];
function readSort(): PeopleSort {
  try {
    const saved = localStorage.getItem(SORT_KEY);
    return SORTS.some((s) => s.value === saved) ? (saved as PeopleSort) : "owed";
  } catch {
    return "owed";
  }
}

/** "I lent" (green, up arrow: money out) and "I borrowed" (red, down arrow: money in). They stack when there's no room, so Huge text wraps instead of breaking. */
const ADD_BUTTON =
  "inline-flex min-h-12 grow basis-40 items-center justify-center gap-2 rounded-sm border px-4 py-2 text-center font-semibold [overflow-wrap:normal] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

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
  const [sort, setSort] = useState<PeopleSort>(readSort);
  const [query, setQuery] = useState("");
  const [showAllSettled, setShowAllSettled] = useState(false);
  const chooseSort = (next: PeopleSort) => {
    setSort(next);
    try {
      localStorage.setItem(SORT_KEY, next);
    } catch {
      // Storage blocked: the choice lasts until the page is closed.
    }
  };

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
  // Worked out fresh each time Home opens, from each IOU's reminder or payment dates and time.
  const due = dueByPerson(ious, new Date());
  const people = sortPeopleBy(balancesByPerson(ious, saved), sort, due);
  // Search only once the list is long enough to need it; it filters both sections, in the chosen order.
  const showSearch = people.length > SEARCH_FROM;
  const searching = showSearch && query.trim() !== "";
  const shown = searching ? people.filter((p) => nameMatches(p.name, query)) : people;
  const open = shown.filter((p) => p.openCount > 0);
  // Settled up: most recently settled first. While searching, every match shows.
  const settled = sortBySettled(
    shown.filter((p) => p.openCount === 0),
    lastSettledByPerson(ious),
  );
  const settledShown = searching || showAllSettled ? settled : settled.slice(0, SETTLED_SHOWN);

  return (
    <>
      <HomeHeader />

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

      <div className="mt-4 flex flex-wrap gap-2 sm:gap-3">
        <AddLink href={`${ROUTES.addIou}?direction=owesMe`} navigate={navigate} tone="border-success bg-success-soft text-success hover:bg-paper" arrow="↑">
          I lent
        </AddLink>
        <AddLink href={`${ROUTES.addIou}?direction=iOwe`} navigate={navigate} tone="border-danger bg-danger-soft text-danger hover:bg-paper" arrow="↓">
          I borrowed
        </AddLink>
      </div>

      <div className="mt-8 mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-lg font-semibold text-ink-strong">People</h2>
        <div className="flex items-center gap-2">
          <label htmlFor="people-sort" className="text-sm text-muted">
            Sort
          </label>
          <select
            id="people-sort"
            value={sort}
            onChange={(e) => chooseSort(e.target.value as PeopleSort)}
            className="min-h-11 w-auto! rounded-sm border border-line-strong bg-paper px-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {showSearch && (
        // The label wraps SearchInput, which can't take an id. The wrapper styles add the visible focus ring it
        // lacks (outline-solid undoes its outline-none), a 44px height, and 16px text so iPhone doesn't zoom in on tap.
        <label className="mb-3 block">
          <span className="mb-1 block text-sm font-semibold text-ink">Search people</span>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Name"
            className="[&_input]:min-h-11 [&_input]:text-base [&_input:focus-visible]:outline-2 [&_input:focus-visible]:outline-solid [&_input:focus-visible]:outline-offset-1 [&_input:focus-visible]:outline-accent"
          />
        </label>
      )}
      {searching && open.length === 0 && settled.length === 0 ? (
        <p role="status" className="rounded-lg border border-line bg-card p-4 text-muted">
          No one matches “{query.trim()}”.
        </p>
      ) : open.length > 0 ? (
        <PersonRows people={open} due={due} navigate={navigate} />
      ) : (
        !searching && <p className="rounded-lg border border-line bg-card p-4 text-muted">Nobody has anything open right now.</p>
      )}

      {settled.length > 0 && (
        <section aria-labelledby="settled-title" className="mt-6">
          <h2 id="settled-title" className="mb-3 text-lg font-semibold text-ink-strong">
            Settled up <span className="font-normal text-muted">({settled.length})</span>
          </h2>
          <div id="settled-list">
            <PersonRows people={settledShown} due={due} navigate={navigate} />
          </div>
          {!searching && settled.length > SETTLED_SHOWN && (
            // One button whose label flips, so keyboard focus stays on it.
            <ActionButton className="mt-3" aria-expanded={showAllSettled} aria-controls="settled-list" onClick={() => setShowAllSettled((v) => !v)}>
              {showAllSettled ? "Show fewer" : `See more (${settled.length - SETTLED_SHOWN})`}
            </ActionButton>
          )}
        </section>
      )}
    </>
  );
}

/** A large tinted link to Add an IOU, preset to one direction. */
function AddLink({ href, navigate, tone, arrow, children }: { href: string; navigate: Navigate; tone: string; arrow: string; children: string }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        navigate(href);
      }}
      className={`${ADD_BUTTON} ${tone}`}
    >
      <span aria-hidden="true" className="text-lg leading-none">
        {arrow}
      </span>
      {children}
    </a>
  );
}
