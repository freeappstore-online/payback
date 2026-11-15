import { PageHeader, useDocumentTitle } from "@freeappstore/sdk/ui";
import { Actions, ComingSoon, NavButton } from "../components/ui";
import { ROUTES, type Navigate } from "../routes";

export function PersonPage({ name, navigate }: { name: string; navigate: Navigate }) {
  useDocumentTitle(`${name} — PayBack`);
  return (
    <>
      <PageHeader title={name} description="Everything between you and this person." />
      <ComingSoon>Their balance and IOU history will show here.</ComingSoon>
      <Actions>
        <NavButton variant="primary" href={ROUTES.loan("example")} onNavigate={navigate}>Example loan</NavButton>
        <NavButton href={ROUTES.home} onNavigate={navigate}>Back to Home</NavButton>
      </Actions>
    </>
  );
}
