import { useEffect, useRef, useState } from "react";
import { SearchInput, useDocumentTitle } from "@freeappstore/sdk/ui";
import { SearchIcon } from "../components/icons";
import { TabHeader } from "../components/TabHeader";
import { PersonRows } from "../components/PeopleList";
import { IousPending, NavButton } from "../components/ui";
import { balancesByPerson, nameMatches, type PeopleSort, sortPeopleBy } from "../lib/balances";
import { dueByPerson } from "../lib/reminders";
import { ROUTES, type Navigate } from "../routes";
import { useIous } from "../storage/useIous";

/** The search box appears once there are more people than this. */
const SEARCH_FROM = 6;

/** The list's order, remembered on this device. */
const SORT_KEY = "payback:people-sort";
const SORTS: { value: PeopleSort; label: string }[] = [
  { value: "owed", label: "Most owed" },
  { value: "name", label: "Name" },
  { value: "urgent", label: "Most urgent" },
];
function readSort(): PeopleSort {
  // Home's "See all due" link asks for Most urgent with ?sort=urgent.
  const asked = new URLSearchParams(window.location.search).get("sort");
  if (SORTS.some((s) => s.value === asked)) {
    try {
      localStorage.setItem(SORT_KEY, asked as string);
    } catch {
      // Storage blocked: it applies this visit only.
    }
    return asked as PeopleSort;
  }
  try {
    const saved = localStorage.getItem(SORT_KEY);
    return SORTS.some((s) => s.value === saved) ? (saved as PeopleSort) : "owed";
  } catch {
    return "owed";
  }
}

/** Fired by the top bar's search button; the People screen opens and focuses its search box. */
const OPEN_SEARCH = "payback:open-people-search";

/**
 * The People tab's search button, for the Shell's top bar (its `headerActions` slot).
 * Shown only while there's someone to search.
 */
export function PeopleSearchButton() {
  return (
    <button
      type="button"
      aria-label="Search people"
      onClick={() => window.dispatchEvent(new Event(OPEN_SEARCH))}
      // Fixed px like the Shell's own settings icon, so the top bar stays 49px at every text size.
      className="flex h-[44px] w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <SearchIcon />
    </button>
  );
}

/**
 * People with something open: sort, search, and an Overdue / Due soon badge on each.
 * `onSearchable` tells App whether to show the top bar's search button.
 */
export function PeoplePage({ navigate, onSearchable }: { navigate: Navigate; onSearchable: (yes: boolean) => void }) {
  useDocumentTitle("People — PayBack");
  const { state, retry } = useIous();
  const [sort, setSort] = useState<PeopleSort>(readSort);
  const [query, setQuery] = useState("");
  // Opened from the top bar's search button; with more than 6 people the box is always there.
  const [searchOpen, setSearchOpen] = useState(false);
  const [focusSearch, setFocusSearch] = useState(0);
  const searchRef = useRef<HTMLLabelElement>(null);
  useEffect(() => {
    const open = () => {
      setSearchOpen(true);
      setFocusSearch((n) => n + 1);
    };
    window.addEventListener(OPEN_SEARCH, open);
    return () => window.removeEventListener(OPEN_SEARCH, open);
  }, []);
  // After the box renders: focus it (SearchInput takes no ref, so find its input).
  useEffect(() => {
    if (focusSearch) searchRef.current?.querySelector("input")?.focus();
  }, [focusSearch]);
  const openCount = state.status === "ready" ? state.ious.filter((i) => !i.paid).length : 0;
  useEffect(() => {
    onSearchable(openCount > 0);
    return () => onSearchable(false);
  }, [openCount, onSearchable]);
  const chooseSort = (next: PeopleSort) => {
    setSort(next);
    try {
      localStorage.setItem(SORT_KEY, next);
    } catch {
      // Storage blocked: the choice lasts until the page is closed.
    }
  };

  const header = <TabHeader title="People" />;
  if (state.status !== "ready") {
    return (
      <>
        {header}
        <IousPending state={state} onRetry={retry} />
      </>
    );
  }

  // Worked out fresh each time, from each IOU's reminder or payment dates and time.
  const due = dueByPerson(state.ious, new Date());
  const open = sortPeopleBy(balancesByPerson(state.ious, state.people), sort, due).filter((p) => p.openCount > 0);
  const showSearch = open.length > SEARCH_FROM || searchOpen;
  const searching = showSearch && query.trim() !== "";
  const shown = searching ? open.filter((p) => nameMatches(p.name, query)) : open;

  if (open.length === 0) {
    return (
      <>
        {header}
        <div className="rounded-lg border border-line bg-card p-4">
          <p className="text-muted">Nobody has anything open right now.</p>
          <NavButton variant="primary" className="mt-3" href={ROUTES.addIou} onNavigate={navigate}>
            Add an IOU
          </NavButton>
        </div>
      </>
    );
  }

  return (
    <>
      {header}
      {/* Sort and search stay pinned under the title row (Shell's 49px top bar + the 52px row) while the list scrolls,
          on screens at least 500px tall. On short ones (a phone on its side) they'd leave almost no room for the list,
          so they scroll with it; the title row stays. */}
      <div className="-mx-4 -mt-3 mb-3 flex flex-col gap-2 border-b border-line bg-paper px-4 py-2 lg:-mx-8 lg:px-8 [@media(min-height:500px)]:sticky [@media(min-height:500px)]:top-[101px] [@media(min-height:500px)]:z-10">
        <div className="flex items-center justify-end gap-2">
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
        {showSearch && (
          // The label wraps SearchInput, which can't take an id. The wrapper styles add the visible focus ring it
          // lacks (outline-solid undoes its outline-none), a 44px height, and 16px text so iPhone doesn't zoom in on tap.
          <label ref={searchRef} className="block">
            <span className="mb-1 block text-sm font-semibold text-ink">Search people</span>
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Name"
              className="[&_input]:min-h-11 [&_input]:text-base [&_input:focus-visible]:outline-2 [&_input:focus-visible]:outline-solid [&_input:focus-visible]:outline-offset-1 [&_input:focus-visible]:outline-accent"
            />
          </label>
        )}
      </div>
      {searching && shown.length === 0 ? (
        <p role="status" className="rounded-lg border border-line bg-card p-4 text-muted">
          No one matches “{query.trim()}”.
        </p>
      ) : (
        <PersonRows people={shown} due={due} navigate={navigate} />
      )}
    </>
  );
}
