import { PageHeader } from "@freeappstore/sdk/ui";
import { balanceTone } from "../components/person";
import { IousPending, VisuallyHidden } from "../components/ui";
import { Welcome } from "../components/Welcome";
import { formatMoney, formatSigned, totals } from "../lib/balances";
import { ROUTES, type Navigate } from "../routes";
import { useIous } from "../storage/useIous";

/** "I lent" (green, up arrow: money out) and "I borrowed" (red, down arrow: money in). They stack when there's no room, so Huge text wraps instead of breaking. */
const ADD_BUTTON =
  "inline-flex min-h-12 grow basis-40 items-center justify-center gap-2 rounded-sm border px-4 py-2 text-center font-semibold [overflow-wrap:normal] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** The bottom tab bar names the screen; keep the h1 for screen readers and Shell's focus-on-navigate. */
function HomeHeader() {
  return (
    <VisuallyHidden>
      <PageHeader title="PayBack" />
    </VisuallyHidden>
  );
}

/**
 * Home: the net balance and the two ways to add an IOU, short enough to fit a
 * phone screen without scrolling. People and Settled have their own tabs.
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

  return (
    <>
      <HomeHeader />

      <section aria-labelledby="net-label" className="rounded-lg border border-line bg-card p-5 shadow-sm [@media(max-height:480px)]:p-4">
        <h2 id="net-label" className="text-lg font-semibold text-muted">
          Net balance
        </h2>
        {/* One line, never split mid-number; at very large text it shrinks to fit the screen width. */}
        <p className={`mt-1 text-[min(2.25rem,12vw)] font-bold whitespace-nowrap ${balanceTone(net)} [@media(max-height:480px)]:text-3xl`}>{formatSigned(net)}</p>
        <div className="mt-4 flex flex-wrap gap-2 [@media(max-height:480px)]:mt-2">
          <span className="rounded-full bg-success-soft px-3 py-1 text-sm font-semibold text-success">Owed to me {formatMoney(owedToMe)}</span>
          <span className="rounded-full bg-danger-soft px-3 py-1 text-sm font-semibold text-danger">I owe {formatMoney(iOwe)}</span>
        </div>
      </section>

      <div className="mt-4 flex flex-wrap gap-2 sm:gap-3 [@media(max-height:480px)]:mt-3">
        <AddLink href={`${ROUTES.addIou}?direction=owesMe`} navigate={navigate} tone="border-success bg-success-soft text-success hover:bg-paper" arrow="↑">
          I lent
        </AddLink>
        <AddLink href={`${ROUTES.addIou}?direction=iOwe`} navigate={navigate} tone="border-danger bg-danger-soft text-danger hover:bg-paper" arrow="↓">
          I borrowed
        </AddLink>
      </div>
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
