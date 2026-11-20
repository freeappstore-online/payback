import { EmptyState, ListRow, PageHeader, useToast } from "@freeappstore/sdk/ui";
import { Initials, balanceTone } from "../components/person";
import { ActionButton, IousPending, NavButton, VisuallyHidden } from "../components/ui";
import { balancesByPerson, formatMoney, formatSigned, type PersonBalance, totals } from "../lib/balances";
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
        <li
          key={p.id}
          className="rounded-lg border border-line bg-card shadow-sm [&>button]:rounded-lg [&>button]:border-b-0 [&>button]:px-3 [&>button]:py-3"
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

export function HomePage({ navigate }: { navigate: Navigate }) {
  // Read fresh on every visit to Home; totals are always derived, never stored.
  const { state, retry } = useIous();
  const toast = useToast();

  if (state.status !== "ready") {
    return (
      <>
        <VisuallyHidden>
          <PageHeader title="PayBack" />
        </VisuallyHidden>
        <IousPending state={state} onRetry={retry} />
      </>
    );
  }

  const { ious, people: saved } = state;

  if (ious.length === 0 && saved.length === 0) {
    return (
      <>
        {/* The top bar already shows the name; keep the h1 for screen readers and Shell's focus-on-navigate. */}
      <VisuallyHidden>
        <PageHeader title="PayBack" />
      </VisuallyHidden>
        {/* Pull EmptyState's fixed 3rem padding in on short landscape phones so Home fits without scrolling. */}
        <div className="[@media(max-height:480px)]:-my-8">
          <EmptyState
            title="No IOUs yet"
            message="Lent someone money or borrowed some? Add it here. It stays private on this device."
            action={
              <NavButton variant="primary" href={ROUTES.addIou} onNavigate={navigate}>
                Add your first IOU
              </NavButton>
            }
          />
        </div>
      </>
    );
  }

  const { owedToMe, iOwe, net } = totals(ious);
  const people = balancesByPerson(ious, saved);
  // Biggest open balance first (balancesByPerson's order); people with nothing open go in a collapsed section.
  const open = people.filter((p) => p.openCount > 0);
  const settled = people.filter((p) => p.openCount === 0);

  // People are sorted by biggest open balance, so the first unsettled one is the most pressing.
  const settleUp = () => {
    const next = people.find((p) => p.balance !== 0);
    if (next) navigate(ROUTES.person(next.id));
    else toast.show("Everything's settled. Nobody owes anything.", { variant: "success" });
  };

  return (
    <>
      {/* The top bar already shows the name; keep the h1 for screen readers and Shell's focus-on-navigate. */}
      <VisuallyHidden>
        <PageHeader title="PayBack" />
      </VisuallyHidden>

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
