import { PageHeader, useDocumentTitle } from "@freeappstore/sdk/ui";
import { Actions, ComingSoon, NavButton } from "../components/ui";
import { ROUTES, type Navigate } from "../routes";

export function LoanPage({ id, navigate }: { id: string; navigate: Navigate }) {
  useDocumentTitle("Loan — PayBack");
  return (
    <>
      <PageHeader title="Loan detail" description={`IOU ${id}`} />
      <ComingSoon>The amount, note, repayment schedule and a “mark as paid” action will show here.</ComingSoon>
      <Actions>
        <NavButton href={ROUTES.person("Sam")} onNavigate={navigate}>Example person</NavButton>
        <NavButton href={ROUTES.home} onNavigate={navigate}>Back to Home</NavButton>
      </Actions>
    </>
  );
}
