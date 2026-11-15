import { PageHeader, useDocumentTitle } from "@freeappstore/sdk/ui";
import { Actions, ComingSoon, NavButton } from "../components/ui";
import { ROUTES, type Navigate } from "../routes";
import type { IouDirection } from "../types/iou";

export function AddIouPage({ navigate }: { navigate: Navigate }) {
  useDocumentTitle("Add an IOU — PayBack");
  const direction = new URLSearchParams(window.location.search).get("direction") as IouDirection | null;
  const description =
    direction === "iOwe" ? "Record money you owe someone." : direction === "owesMe" ? "Record money someone owes you." : "Record a new IOU.";
  return (
    <>
      <PageHeader title="Add an IOU" description={description} />
      <ComingSoon>A form for the person, amount, note and date will go here.</ComingSoon>
      <Actions>
        <NavButton variant="primary" href={ROUTES.interest} onNavigate={navigate}>Add interest &amp; repayments</NavButton>
        <NavButton href={ROUTES.home} onNavigate={navigate}>Back to Home</NavButton>
      </Actions>
    </>
  );
}
