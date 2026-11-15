import { PageHeader } from "@freeappstore/sdk/ui";
import { Actions, ComingSoon, NavButton } from "../components/ui";
import { ROUTES, type Navigate } from "../routes";

export function HomePage({ navigate }: { navigate: Navigate }) {
  return (
    <>
      <PageHeader title="PayBack" description="Keep track of who owes whom, privately on this device." />
      <ComingSoon>Your balances and IOUs will show here.</ComingSoon>
      <Actions>
        <NavButton variant="primary" href={`${ROUTES.addIou}?direction=owesMe`} onNavigate={navigate}>
          Someone owes me
        </NavButton>
        <NavButton variant="primary" href={`${ROUTES.addIou}?direction=iOwe`} onNavigate={navigate}>
          I owe someone
        </NavButton>
      </Actions>
      <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
        <span>Preview:</span>
        <NavButton variant="link" href={ROUTES.person("Sam")} onNavigate={navigate}>Example person</NavButton>
        <NavButton variant="link" href={ROUTES.loan("example")} onNavigate={navigate}>Example loan</NavButton>
      </p>
    </>
  );
}
