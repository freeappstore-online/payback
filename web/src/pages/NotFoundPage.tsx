import { useDocumentTitle } from "@freeappstore/sdk/ui";
import { TabPage } from "../components/TabHeader";
import { Actions, NavButton } from "../components/ui";
import { ROUTES, type Navigate } from "../routes";

export function NotFoundPage({ navigate }: { navigate: Navigate }) {
  useDocumentTitle("Page not found — PayBack");
  return (
    <TabPage title="Page not found" back={{ href: ROUTES.home, to: "Home", onNavigate: navigate }}>
      <p className="text-muted">That address doesn't match any page in PayBack.</p>
      <Actions>
        <NavButton variant="primary" href={ROUTES.home} onNavigate={navigate}>Go to Home</NavButton>
      </Actions>
    </TabPage>
  );
}
