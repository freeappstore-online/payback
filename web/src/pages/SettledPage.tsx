import { useDocumentTitle } from "@freeappstore/sdk/ui";
import { TabPage } from "../components/TabHeader";
import { PersonRows } from "../components/PeopleList";
import { IousPending } from "../components/ui";
import { balancesByPerson, lastSettledByPerson, sortBySettled } from "../lib/balances";
import type { Navigate } from "../routes";
import { useIous } from "../storage/useIous";

/** Everyone with nothing open, most recently settled first. */
export function SettledPage({ navigate }: { navigate: Navigate }) {
  useDocumentTitle("Settled — PayBack");
  const { state, retry } = useIous();
  if (state.status !== "ready") {
    return (
      <TabPage title="Settled">
        <IousPending state={state} onRetry={retry} />
      </TabPage>
    );
  }
  const settled = sortBySettled(
    balancesByPerson(state.ious, state.people).filter((p) => p.openCount === 0),
    lastSettledByPerson(state.ious),
  );
  return (
    <TabPage title="Settled">
      {settled.length === 0 ? (
        <p className="rounded-lg border border-line bg-card p-4 text-muted">No one is settled up yet. People move here once everything with them is paid.</p>
      ) : (
        <PersonRows people={settled} due={new Map()} navigate={navigate} />
      )}
    </TabPage>
  );
}
