import { PageHeader } from "@freeappstore/sdk/ui";
import { ComingSoon } from "../components/ui";

export function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" />
      <ComingSoon>Export, import and clear all data options will go here.</ComingSoon>
      <p className="mt-6 text-muted">
        PayBack is a free app on{" "}
        <a className="text-accent-deep underline" href="https://freeappstore.online">FreeAppStore</a>. Your IOUs will be
        stored only in this browser on this device.
      </p>
    </>
  );
}
