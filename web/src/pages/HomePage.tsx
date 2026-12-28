import { useLayoutEffect, useRef, useState } from "react";
import { PersonRows } from "../components/PeopleList";
import { balanceTone } from "../components/person";
import { TabPage } from "../components/TabHeader";
import { IousPending, NavButton } from "../components/ui";
import { Welcome } from "../components/Welcome";
import { balancesByPerson, formatMoney, formatSigned, type PersonBalance, sortPeopleBy, totals } from "../lib/balances";
import { dueByPerson, type PersonDue } from "../lib/reminders";
import { ROUTES, type Navigate } from "../routes";
import { useIous } from "../storage/useIous";


/**
 * Home: the net balance, Add IOU, and the people with something overdue or due
 * within 7 days. Only as many people show as fit on the screen, so Home never
 * scrolls; "See all due" opens the People tab sorted Most urgent.
 */
/** Home's title row: the app icon before "PayBack", sized with the title text. */
const appIcon = <img src="/icon.svg" alt="" className="size-[1.1em] shrink-0" />;

export function HomePage({ navigate }: { navigate: Navigate }) {
  // Read fresh on every visit to Home; totals are always derived, never stored.
  const { state, retry } = useIous();

  if (state.status !== "ready") {
    return (
      <TabPage title="PayBack" icon={appIcon}>
        <IousPending state={state} onRetry={retry} />
      </TabPage>
    );
  }

  const { ious, people } = state;

  // First use: the Welcome screen instead of empty balances.
  if (ious.length === 0 && people.length === 0) {
    return (
      <TabPage title="PayBack" icon={appIcon}>
        <Welcome navigate={navigate} />
      </TabPage>
    );
  }

  const { owedToMe, iOwe, net } = totals(ious);
  // Overdue or due within 7 days (7 × 24 hours), from each IOU's reminder or payment dates and time.
  const due = dueByPerson(ious, new Date());
  const duePeople = sortPeopleBy(balancesByPerson(ious, people), "urgent", due).filter((p) => due.get(p.id)?.state);

  return (
    <TabPage title="PayBack" icon={appIcon}>
      {/* On a phone held sideways (short and wide), balance + Add IOU sit beside the due list, so the list gets the full height. */}
      <div className="[@media(max-height:480px)_and_(min-width:560px)]:grid [@media(max-height:480px)_and_(min-width:560px)]:grid-cols-2 [@media(max-height:480px)_and_(min-width:560px)]:items-start [@media(max-height:480px)_and_(min-width:560px)]:gap-4">
        <div>
          {/* Tighter on short screens (under 700px tall), so a due person or two still fits on a small phone. Spacing is in px:
              it stays the same at large text sizes, so the bigger text still leaves room for the list. */}
          <section aria-labelledby="net-label" className="rounded-lg border border-line bg-card p-[20px] shadow-sm [@media(max-height:700px)]:p-[16px] [@media(max-height:480px)]:p-[12px]">
            {/* On short screens (a small phone, or any phone on its side), the label and the amount share one line. */}
            <div className="[@media(max-height:700px)]:flex [@media(max-height:700px)]:flex-wrap [@media(max-height:700px)]:items-baseline [@media(max-height:700px)]:gap-x-3">
              <h2 id="net-label" className="text-lg font-semibold text-muted [@media(max-height:700px)]:text-base">
                Net balance
              </h2>
              {/* One line, never split mid-number; at very large text it shrinks to fit the screen width. */}
              <p className={`mt-1 text-[min(2.25rem,12vw)] font-bold whitespace-nowrap ${balanceTone(net)} [@media(max-height:700px)]:text-[min(1.875rem,10vw)] [@media(max-height:700px)]:mt-0 [@media(max-height:480px)]:text-[min(1.5rem,8vw)]`}>
                {formatSigned(net)}
              </p>
            </div>
            <div className="mt-[16px] flex flex-wrap gap-[8px] [@media(max-height:700px)]:mt-[8px] [@media(max-height:480px)]:mt-[6px]">
              <span className="rounded-full bg-success-soft px-3 py-1 text-sm font-semibold text-success">Owed to me {formatMoney(owedToMe)}</span>
              <span className="rounded-full bg-danger-soft px-3 py-1 text-sm font-semibold text-danger">I owe {formatMoney(iOwe)}</span>
            </div>
          </section>

          {/* One way in: the form asks who owes whom. */}
          <NavButton variant="primary" href={ROUTES.addIou} onNavigate={navigate} className="mt-[16px] min-h-12 w-full gap-2 text-base [@media(max-height:700px)]:mt-[8px]">
            <span aria-hidden="true" className="text-xl leading-none">
              +
            </span>
            Add IOU
          </NavButton>
        </div>

        <DueOnHome people={duePeople} due={due} navigate={navigate} />
      </div>
    </TabPage>
  );
}

/**
 * The bottom of the room Home's list can use: the end of Home's region (TabPage, which
 * ends at the tab bar) less its bottom padding, and never below the top of the tab bar
 * itself, in case the region was measured before the bar settled (iPhone safe areas).
 */
function roomBottom(region: HTMLElement) {
  const rect = region.getBoundingClientRect();
  let bottom = rect.top + region.clientHeight - parseFloat(getComputedStyle(region).paddingBottom);
  const tabBar = document.querySelector("nav[data-fas-bottom-nav]");
  if (tabBar && getComputedStyle(tabBar).position === "fixed") bottom = Math.min(bottom, tabBar.getBoundingClientRect().top);
  return bottom;
}

/**
 * People with something overdue or due soon, most urgent first, cut to as many
 * rows as fit fully in Home's region, above the tab bar, with "See all due" under
 * them (also fully in view). Never a row cut in half: measured, then checked after
 * every render, so it follows the screen size, rotation and text size. The rest are
 * a tap away on the People tab.
 */
function DueOnHome({ people, due, navigate }: { people: PersonBalance[]; due: Map<string, PersonDue>; navigate: Navigate }) {
  const listRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(people.length);
  // The tallest row seen (plus the gap), so the list can drop to zero rows and still be measured. Rows can differ
  // (a long name wraps); the tallest keeps the estimate on the safe side. Forgotten when the width or text size changes.
  const rowHeight = useRef({ height: 0, key: "" });

  useLayoutEffect(() => {
    const measure = () => {
      const list = listRef.current;
      const region = list?.closest<HTMLElement>("[data-tab-scroll]");
      if (!list || !region) return;
      const gap = 8;
      const key = `${region.clientWidth}|${getComputedStyle(document.documentElement).fontSize}`;
      if (rowHeight.current.key !== key) rowHeight.current = { height: 0, key };
      for (const row of Array.from(list.querySelectorAll("li"))) {
        rowHeight.current.height = Math.max(rowHeight.current.height, row.getBoundingClientRect().height + gap);
      }
      const rowH = rowHeight.current.height || 80;
      const moreH = (moreRef.current?.getBoundingClientRect().height ?? 44) + 12;
      const room = roomBottom(region) - list.getBoundingClientRect().top;
      const all = Math.floor((room + gap) / rowH);
      setFit(all >= people.length ? people.length : Math.max(0, Math.floor((room - moreH + gap) / rowH)));
    };
    measure();
    window.addEventListener("resize", measure);
    // The region resizes with the screen; its content resizes with the text size; the tab bar settles on iPhone.
    const observer = new ResizeObserver(measure);
    const region = listRef.current?.closest("[data-tab-scroll]");
    if (region) {
      observer.observe(region);
      if (region.firstElementChild) observer.observe(region.firstElementChild);
    }
    const tabBar = document.querySelector("nav[data-fas-bottom-nav]");
    if (tabBar) observer.observe(tabBar, { box: "border-box" });
    return () => {
      window.removeEventListener("resize", measure);
      observer.disconnect();
    };
  }, [people.length]);

  // The check after every render, before it's painted: if the last row or "See all due" still reaches past the room
  // (a taller row than any measured so far), drop a row and check again.
  useLayoutEffect(() => {
    const list = listRef.current;
    const region = list?.closest<HTMLElement>("[data-tab-scroll]");
    if (!list || !region || fit === 0) return;
    const bottom = roomBottom(region);
    const rows = list.querySelectorAll("li");
    const lastRow = rows[rows.length - 1]?.getBoundingClientRect().bottom ?? 0;
    const more = moreRef.current?.getBoundingClientRect().bottom ?? 0;
    if (Math.max(lastRow, more) > bottom + 0.5) {
      for (const row of Array.from(rows)) rowHeight.current.height = Math.max(rowHeight.current.height, row.getBoundingClientRect().height + 8);
      setFit((n) => Math.max(0, n - 1));
    }
  });

  return (
    <section aria-labelledby="due-title" className="mt-[24px] [@media(max-height:700px)]:mt-[12px] [@media(max-height:480px)_and_(min-width:560px)]:mt-0">
      <h2 id="due-title" className="mb-[8px] text-lg font-semibold text-ink-strong [@media(max-height:700px)]:text-base">
        Needs attention <span className="font-normal text-muted">({people.length})</span>
      </h2>
      {people.length === 0 ? (
        <p className="text-sm text-muted">Nothing overdue or due in the next 7 days.</p>
      ) : (
        <>
          {/* Every row renders until first measured, so a row's height is known; then the list is cut to fit. */}
          <div ref={listRef}>
            <PersonRows people={people.slice(0, fit)} due={due} navigate={navigate} />
          </div>
          {fit < people.length && (
            <div ref={moreRef} className="mt-[12px]">
              <NavButton href={`${ROUTES.people}?sort=urgent`} onNavigate={navigate} className="w-full">
                See all due ({people.length})
              </NavButton>
            </div>
          )}
        </>
      )}
    </section>
  );
}
