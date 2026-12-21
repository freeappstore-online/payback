import { useLayoutEffect, useRef, useState } from "react";
import { PersonRows } from "../components/PeopleList";
import { balanceTone } from "../components/person";
import { TabHeader } from "../components/TabHeader";
import { IousPending, NavButton } from "../components/ui";
import { Welcome } from "../components/Welcome";
import { balancesByPerson, formatMoney, formatSigned, type PersonBalance, sortPeopleBy, totals } from "../lib/balances";
import { dueByPerson, type PersonDue } from "../lib/reminders";
import { ROUTES, type Navigate } from "../routes";
import { useIous } from "../storage/useIous";

/** The same title row as People's and Settled's. The Shell's top bar is the app's frame, so no app name here. */
const HomeHeader = () => <TabHeader title="Overview" />;

/**
 * Home: the net balance, Add IOU, and the people with something overdue or due
 * within 7 days. Only as many people show as fit on the screen, so Home never
 * scrolls; "See all due" opens the People tab sorted Most urgent.
 */
export function HomePage({ navigate }: { navigate: Navigate }) {
  // Read fresh on every visit to Home; totals are always derived, never stored.
  const { state, retry } = useIous();

  if (state.status !== "ready") {
    return (
      <>
        <HomeHeader />
        <IousPending state={state} onRetry={retry} />
      </>
    );
  }

  const { ious, people } = state;

  // First use: the Welcome screen instead of empty balances.
  if (ious.length === 0 && people.length === 0) {
    return (
      <>
        <HomeHeader />
        <Welcome navigate={navigate} />
      </>
    );
  }

  const { owedToMe, iOwe, net } = totals(ious);
  // Overdue or due within 7 days (7 × 24 hours), from each IOU's reminder or payment dates and time.
  const due = dueByPerson(ious, new Date());
  const duePeople = sortPeopleBy(balancesByPerson(ious, people), "urgent", due).filter((p) => due.get(p.id)?.state);

  return (
    <>
      <HomeHeader />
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
    </>
  );
}

/**
 * People with something overdue or due soon, most urgent first, cut to as many
 * rows as fit above the tab bar (measured, so it follows the screen size and
 * text size). The rest are a tap away on the People tab.
 */
function DueOnHome({ people, due, navigate }: { people: PersonBalance[]; due: Map<string, PersonDue>; navigate: Navigate }) {
  const listRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(people.length);
  // A row's height, kept from the first measurement so the list can drop to zero rows and still be measured.
  const rowHeight = useRef(0);

  useLayoutEffect(() => {
    const measure = () => {
      const list = listRef.current;
      if (!list) return;
      // Where the screen ends: the top of the Shell's fixed bottom tab bar, or the window's bottom (desktop).
      const tabBar = document.querySelector("nav[data-fas-bottom-nav]");
      const bottom = tabBar && getComputedStyle(tabBar).position === "fixed" ? tabBar.getBoundingClientRect().top : window.innerHeight;
      const container = list.closest("main")?.firstElementChild;
      const padBottom = container ? parseFloat(getComputedStyle(container).paddingBottom) : 16;
      const firstRow = list.querySelector("li");
      const gap = 8;
      if (firstRow) rowHeight.current = firstRow.getBoundingClientRect().height + gap;
      const rowH = rowHeight.current || 80;
      const moreH = (moreRef.current?.getBoundingClientRect().height ?? 44) + 12;
      // Measured from the page's top, so it doesn't matter where the page is scrolled.
      const top = list.getBoundingClientRect().top + window.scrollY;
      const room = bottom + window.scrollY - top - padBottom;
      const all = Math.floor((room + gap) / rowH);
      setFit(all >= people.length ? people.length : Math.max(0, Math.floor((room - moreH + gap) / rowH)));
    };
    measure();
    window.addEventListener("resize", measure);
    // Text size changes don't resize the window; watch the page's own size too.
    const observer = new ResizeObserver(measure);
    observer.observe(document.documentElement);
    return () => {
      window.removeEventListener("resize", measure);
      observer.disconnect();
    };
  }, [people.length]);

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
