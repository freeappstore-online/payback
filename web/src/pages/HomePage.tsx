import { useState } from "react";
import { Card, EmptyState, ListRow, PageHeader } from "@freeappstore/sdk/ui";
import { Actions, NavButton } from "../components/ui";
import { balancesByPerson, formatMoney, totals } from "../lib/balances";
import { ROUTES, type Navigate } from "../routes";
import { loadIous } from "../storage/ious";

/** Green when they owe the user, red when the user owes them. */
const tone = (amount: number) => (amount > 0 ? "text-success" : amount < 0 ? "text-danger" : "text-muted");

export function HomePage({ navigate }: { navigate: Navigate }) {
  // Read fresh on every visit to Home; totals are always derived, never stored.
  const [ious] = useState(loadIous);

  if (ious.length === 0) {
    return (
      <>
        <PageHeader title="PayBack" />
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
      <PageHeader title="PayBack" />

      <div className="grid grid-cols-2 gap-3">
        <Card className="col-span-2">
          <p className="text-sm text-muted">Net balance</p>
          <p className={`text-3xl font-bold ${tone(net)}`}>
            {net < 0 && "−"}
            {formatMoney(net)}
          </p>
          <p className="text-sm text-muted">
            {net > 0 ? "You're owed more than you owe." : net < 0 ? "You owe more than you're owed." : "You're all square."}
          </p>
        </Card>
        <Card>
          <p className="text-sm text-muted">Owed to me</p>
          <p className="text-xl font-bold text-success">{formatMoney(owedToMe)}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted">I owe</p>
          <p className="text-xl font-bold text-danger">{formatMoney(iOwe)}</p>
        </Card>
      </div>

      <Actions>
        <NavButton variant="primary" href={`${ROUTES.addIou}?direction=owesMe`} onNavigate={navigate}>
          Someone owes me
        </NavButton>
        <NavButton variant="primary" href={`${ROUTES.addIou}?direction=iOwe`} onNavigate={navigate}>
          I owe someone
        </NavButton>
      </Actions>

      <h2 className="mt-8 mb-2 text-lg font-semibold text-ink-strong">People</h2>
      <ul className="overflow-hidden rounded border border-line bg-panel">
        {people.map((p) => (
          <li key={p.name.toLowerCase()} className="[&:last-child>button]:border-b-0">
            <ListRow
              title={p.name}
              subtitle={p.balance > 0 ? "Owes you" : p.balance < 0 ? "You owe them" : "Settled up"}
              trailing={<span className={`font-bold ${tone(p.balance)}`}>{formatMoney(p.balance)}</span>}
              onClick={() => navigate(ROUTES.person(p.name))}
            />
          </li>
        ))}
      </ul>
    </>
  );
}
