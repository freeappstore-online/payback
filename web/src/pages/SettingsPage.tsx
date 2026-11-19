import { type ChangeEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { ImportMode } from "@freeappstore/sdk/backup";
import { ConfirmDialog, Modal, PageHeader, useToast } from "@freeappstore/sdk/ui";
import { ActionButton } from "../components/ui";
import { formatDate } from "../lib/balances";
import { pwa } from "../pwa";
import { backupProblem, exportIous, inspectBackup, MAX_BACKUP_BYTES, restoreBackup } from "../storage/backup";
import { clearAllIous, loadIous, storageProblem } from "../storage/ious";

const iouCount = (n: number) => `${n} ${n === 1 ? "IOU" : "IOUs"}`;

/** A checked backup file waiting for the user to choose Merge or Replace. */
interface PendingImport {
  raw: string;
  inFile: number;
  exportedAt: string;
  onDevice: number;
  /** IOUs in the file whose ids aren't on this device yet. */
  fresh: number;
}

/** The backup as text, for browsers that can neither share nor download it. */
interface CopyableBackup {
  filename: string;
  text: string;
}

export function SettingsPage() {
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [copyable, setCopyable] = useState<CopyableBackup | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);

  // One action at a time. Buttons stay enabled so keyboard focus isn't lost mid-action.
  const running = useRef(false);
  const run = async (action: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setProblem(null);
    try {
      await action();
    } finally {
      running.current = false;
    }
  };

  // Don't let an app update reload the page during an import or a clear.
  const importWaiting = useRef(false);
  importWaiting.current = pending !== null;
  useEffect(() => pwa.addBusyGuard(() => running.current || importWaiting.current), []);

  const exportData = () =>
    run(async () => {
      const current = await loadIous();
      if (!current.ok) return setProblem(`Couldn't create a backup. ${storageProblem(current.reason)}`);
      if (current.value.length === 0) {
        toast.show("There are no IOUs to back up yet.");
        return;
      }
      const result = await exportIous(current.value);
      if (!result.ok) {
        // Closing the share sheet is a choice, not an error.
        if (result.reason !== "cancelled") setProblem("Couldn't create the backup. Please try again.");
        return;
      }
      const { method, filename, text } = result.value;
      if (method === "text" && text) setCopyable({ filename, text });
      else toast.show(`Backup of ${iouCount(current.value.length)} ${method === "share" ? "shared" : "downloaded"}.`, { variant: "success" });
    });

  const onFileChosen = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // Lets the same file be chosen again.
    if (!file) return;
    void run(async () => {
      if (file.size > MAX_BACKUP_BYTES) return setProblem(backupProblem("oversized"));
      let raw: string;
      try {
        raw = await file.text();
      } catch {
        return setProblem("That file couldn't be opened. Nothing was changed.");
      }
      const inspected = await inspectBackup(raw);
      if (!inspected.ok) return setProblem(backupProblem(inspected.reason));
      const current = await loadIous();
      if (!current.ok) return setProblem(`Couldn't import. ${storageProblem(current.reason)}`);
      const ids = new Set(current.value.map((i) => i.id));
      setPending({
        raw,
        inFile: inspected.value.ious.length,
        exportedAt: inspected.value.exportedAt,
        onDevice: current.value.length,
        fresh: inspected.value.ious.filter((i) => !ids.has(i.id)).length,
      });
    });
  };

  // Once an import has started, the dialog stays until it finishes.
  const cancelImport = () => {
    if (!running.current) setPending(null);
  };

  const applyImport = (mode: ImportMode) =>
    run(async () => {
      if (!pending) return;
      const result = await restoreBackup(pending.raw, mode);
      setPending(null);
      if (!result.ok) return setProblem(backupProblem(result.reason));
      const { added, kept } = result.value;
      toast.show(
        mode === "replace"
          ? `Restored ${iouCount(added)} from your backup.`
          : `Merged: ${added} added, ${kept} already on this device.`,
        { variant: "success" },
      );
    });

  const clearData = () => {
    setConfirmingClear(false);
    void run(async () => {
      const result = await clearAllIous();
      if (!result.ok) return setProblem(`Couldn't clear your data. ${storageProblem(result.reason)}`);
      toast.show("All PayBack data on this device was cleared.", { variant: "success" });
    });
  };

  return (
    <>
      <PageHeader title="Settings" />

      {problem && (
        <p role="alert" className="mb-4 rounded-sm border border-danger bg-danger-soft px-4 py-3 font-semibold text-danger">
          {problem}
        </p>
      )}

      <div className="flex flex-col gap-3">
        <DataAction
          title="Export backup"
          description="Save a copy of your IOUs as a file you can keep somewhere safe."
          action={<ActionButton onClick={() => void exportData()}>Export backup</ActionButton>}
        />
        <DataAction
          title="Import backup"
          description="Bring IOUs back from a PayBack backup file. You'll see what's in it before anything changes."
          action={
            <>
              <ActionButton onClick={() => fileInput.current?.click()}>Import backup</ActionButton>
              <input
                ref={fileInput}
                type="file"
                accept=".json,application/json"
                aria-label="Backup file"
                tabIndex={-1}
                className="hidden"
                onChange={onFileChosen}
              />
            </>
          }
        />
        <DataAction
          title="Clear all data"
          description="Delete every IOU saved on this device."
          action={<ActionButton variant="danger" onClick={() => setConfirmingClear(true)}>Clear all data</ActionButton>}
        />
      </div>

      <p className="mt-6 text-muted">
        PayBack is a free app on{" "}
        <a className="text-accent-deep underline" href="https://freeappstore.online">FreeAppStore</a>. Your IOUs are stored
        only in this browser on this device. Nobody else can read them, and clearing your browser's site data deletes them,
        so keep a backup.
      </p>

      <Modal open={pending !== null} onClose={cancelImport} title="Import this backup?">
        {pending && (
          <div className="flex flex-col gap-4 text-ink">
            <p>
              This file has <strong>{iouCount(pending.inFile)}</strong>, exported {formatDate(pending.exportedAt.slice(0, 10))}.
              This device has {iouCount(pending.onDevice)}.
            </p>
            <div>
              <ActionButton variant="primary" className="w-full" onClick={() => void applyImport("merge")}>
                Merge
              </ActionButton>
              <p className="mt-1 text-sm text-muted">
                Adds {iouCount(pending.fresh)} from the file. IOUs already on this device stay as they are.
              </p>
            </div>
            <div>
              <ActionButton variant="danger" className="w-full" onClick={() => void applyImport("replace")}>
                Replace
              </ActionButton>
              <p className="mt-1 text-sm text-muted">
                {pending.onDevice === 0
                  ? `Restores the ${iouCount(pending.inFile)} in the file.`
                  : `Removes the ${iouCount(pending.onDevice)} on this device and keeps only the ${iouCount(pending.inFile)} in the file.`}
              </p>
            </div>
            <ActionButton data-autofocus onClick={cancelImport}>
              Cancel
            </ActionButton>
          </div>
        )}
      </Modal>

      <CopyBackupDialog backup={copyable} onClose={() => setCopyable(null)} />

      <ConfirmDialog
        open={confirmingClear}
        title="Clear all data?"
        message="Every IOU on this device will be deleted. Export a backup first if you might need them. This can't be undone."
        confirmLabel="Clear all data"
        variant="danger"
        onConfirm={clearData}
        onCancel={() => setConfirmingClear(false)}
      />
    </>
  );
}

function DataAction({ title, description, action }: { title: string; description: string; action: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-line bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h2 className="font-semibold text-ink-strong">{title}</h2>
        <p className="text-sm text-muted">{description}</p>
      </div>
      <div className="shrink-0">{action}</div>
    </section>
  );
}

function CopyBackupDialog({ backup, onClose }: { backup: CopyableBackup | null; onClose: () => void }) {
  const toast = useToast();
  const textId = useId();
  const copy = async () => {
    if (!backup) return;
    try {
      await navigator.clipboard.writeText(backup.text);
      toast.show("Backup copied.", { variant: "success" });
    } catch {
      toast.show("Couldn't copy automatically. Select the text and copy it yourself.", { variant: "error" });
    }
  };
  return (
    <Modal open={backup !== null} onClose={onClose} title="Copy your backup">
      {backup && (
        <div className="flex flex-col gap-3 text-ink">
          <label htmlFor={textId} className="font-semibold">
            This browser can't save files. Copy this text into a file named {backup.filename}.
          </label>
          <textarea
            id={textId}
            readOnly
            rows={6}
            value={backup.text}
            className="w-full rounded-sm border border-line-strong bg-paper p-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
          />
          <ActionButton variant="primary" onClick={() => void copy()}>Copy</ActionButton>
        </div>
      )}
    </Modal>
  );
}
