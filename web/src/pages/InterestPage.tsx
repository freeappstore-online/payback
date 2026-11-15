import { PageHeader, useDocumentTitle } from "@freeappstore/sdk/ui";
import { Actions, ComingSoon, NavButton } from "../components/ui";
import { ROUTES, type Navigate } from "../routes";

export function InterestPage({ navigate }: { navigate: Navigate }) {
  useDocumentTitle("Interest & repayments — PayBack");
  return (
    <>
      <PageHeader title="Interest & repayments" description="Optional: spread an IOU over monthly repayments with interest." />
      <ComingSoon>Set an annual rate, number of months and the first payment date.</ComingSoon>
      <Actions>
        <NavButton href={ROUTES.addIou} onNavigate={navigate}>Back to Add an IOU</NavButton>
      </Actions>
    </>
  );
}
