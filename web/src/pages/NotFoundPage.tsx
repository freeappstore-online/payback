import { PageHeader, useDocumentTitle } from "@freeappstore/sdk/ui";
import { Actions, NavButton } from "../components/ui";
import { ROUTES, type Navigate } from "../routes";

export function NotFoundPage({ navigate }: { navigate: Navigate }) {
  useDocumentTitle("Page not found — PayBack");
  return (
    <>
      <PageHeader title="Page not found" description="That address doesn't match any page in PayBack." />
      <Actions>
        <NavButton variant="primary" href={ROUTES.home} onNavigate={navigate}>Go to Home</NavButton>
      </Actions>
    </>
  );
}
