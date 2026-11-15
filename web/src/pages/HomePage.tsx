import { useState } from "react";
import { EmptyState, ListRow, PageHeader } from "@freeappstore/sdk/ui";
import { NavButton, VisuallyHidden } from "../components/ui";
import { balancesByPerson, formatMoney, formatSigned, type PersonBalance, totals } from "../lib/balances";
import { ROUTES, type Navigate } from "../routes";
import { loadIous } from "../storage/ious";

/** Green when the user is owed, red when the user owes, muted when settled. */
const tone = (amount: number) => (amount > 0 ? "text-success" : amount < 0 ? "text-danger" : "text-muted");

/** "Sam Lee" → "SL", "alex" → "A". */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "?";

function personLine(p: PersonBalance) {
  const who = p.balance > 0 ? "Owes you" : p.balance < 0 ? "You owe" : "Settled up";
  return p.openCount > 0 ? `${who} · ${p.openCount} open` : who;
}

export function HomePage({ navigate }: { navigate: Navigate }) {
  // Read fresh on every visit to Home; totals are always derived, never stored.
  const [ious] = useState(loadIous);

  if (ious.length === 0) {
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
  const people = balancesByPerson(ious);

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
        <p className={`mt-1 text-4xl font-bold ${tone(net)}`}>{formatSigned(net)}</p>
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
        <NavButton className="w-full px-2! text-center [overflow-wrap:normal] max-[359px]:text-sm" href={ROUTES.home} onNavigate={navigate}>
          Settle up
        </NavButton>
      </div>

      <h2 className="mt-8 mb-3 text-lg font-semibold text-ink-strong">People</h2>
      <ul className="flex flex-col gap-2">
        {people.map((p) => (
          <li
            key={p.name.toLowerCase()}
            className="rounded-lg border border-line bg-card shadow-sm [&>button]:rounded-lg [&>button]:border-b-0 [&>button]:px-3 [&>button]:py-3"
          >
            <ListRow
              icon={
                <span
                  aria-hidden="true"
                  className="flex size-10 items-center justify-center rounded-full bg-accent-soft text-sm font-bold text-accent-deep"
                >
                  {initials(p.name)}
                </span>
              }
              title={p.name}
              subtitle={personLine(p)}
              trailing={<span className={`font-bold ${tone(p.balance)}`}>{formatSigned(p.balance)}</span>}
              onClick={() => navigate(ROUTES.person(p.name))}
            />
          </li>
        ))}
      </ul>
    </>
  );
}
