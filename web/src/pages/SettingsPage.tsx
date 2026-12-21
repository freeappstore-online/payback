import { type ChangeEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { ImportMode } from "@freeappstore/sdk/backup";
import { ProfilePage, Spinner, useDocumentTitle, useToast } from "@freeappstore/sdk/ui";
import { ConfirmDialog, Modal } from "../components/dialogs";
import { useAuth } from "@freeappstore/sdk/hooks";
import { fas } from "../fas";
import { RemindersControl } from "../components/Reminders";
import { ActionButton } from "../components/ui";
import { formatDate, formatMoney, type PersonBalance, type Totals } from "../lib/balances";
import { mergeData } from "../lib/people";
import { pwa } from "../pwa";
import { backupProblem, exportData, inspectBackup, MAX_BACKUP_BYTES, restoreBackup } from "../storage/backup";
import { clearAllData, loadData, storageProblem } from "../storage/ious";

const iouCount = (n: number) => `${n} ${n === 1 ? "IOU" : "IOUs"}`;
const peopleCount = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

/** A checked backup file waiting for the user to choose Merge or Replace and confirm. */
interface PendingImport {
  raw: string;
  exportedAt: string;
  oldFormat: boolean;
  inFile: { people: number; ious: number };
  people: PersonBalance[];
  totals: Totals;
  onDevice: { people: number; ious: number };
  /** What a merge would add. */
  fresh: { people: number; ious: number };
}

/** The backup as text, for browsers that can neither share nor download it. */
interface CopyableBackup {
  filename: string;
  text: string;
}

export function SettingsPage() {
  // Not a tab (the top-right settings icon opens it), so it names the browser tab itself.
  useDocumentTitle("Settings — PayBack");
  const { user } = useAuth(fas);
  const sdkToast = useToast();
  // Toasts sit above dialogs, and a tall one like Import reaches down to them: a toast's × landed on "Replace my data".
  // So the toasts this screen showed are cleared whenever one of its dialogs opens.
  const shownToasts = useRef<number[]>([]);
  const toast = {
    show: (...args: Parameters<typeof sdkToast.show>) => {
      shownToasts.current.push(sdkToast.show(...args));
    },
  };
  const clearToasts = () => {
    for (const id of shownToasts.current) sdkToast.dismiss(id);
    shownToasts.current = [];
  };
  const fileInput = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [copyable, setCopyable] = useState<CopyableBackup | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);

  // One action at a time. Buttons stay enabled so keyboard focus isn't lost mid-action.
  const running = useRef(false);
  // What's in progress, shown so a slow export, import or clear doesn't look stuck.
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (action: () => Promise<void>, label: string) => {
    if (running.current) return;
    running.current = true;
    setProblem(null);
    setBusy(label);
    try {
      await action();
    } finally {
      running.current = false;
      setBusy(null);
    }
  };

  // Don't let an app update reload the page during an import or a clear.
  const importWaiting = useRef(false);
  importWaiting.current = pending !== null;
  useEffect(() => pwa.addBusyGuard(() => running.current || importWaiting.current), []);

  const exportBackup = () =>
    run(async () => {
      const current = await loadData();
      if (!current.ok) return setProblem(`Couldn't create a backup. ${storageProblem(current.reason)}`);
      const { people, ious } = current.value;
      if (people.length === 0 && ious.length === 0) {
        toast.show("There's nothing to back up yet.");
        return;
      }
      const result = await exportData(current.value);
      if (!result.ok) {
        // Closing the share sheet is a choice, not an error.
        if (result.reason !== "cancelled") setProblem("Couldn't create the backup. Please try again.");
        return;
      }
      const { method, filename, text } = result.value;
      if (method === "text" && text) {
        clearToasts();
        setCopyable({ filename, text });
      }
      else
        toast.show(`Backup of ${peopleCount(people.length)} and ${iouCount(ious.length)} ${method === "share" ? "shared" : "downloaded"}. Use Import backup to bring it back.`, {
          variant: "success",
        });
    }, "Making your backup…");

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
      const current = await loadData();
      if (!current.ok) return setProblem(`Couldn't import. ${storageProblem(current.reason)}`);
      const { data, exportedAt, oldFormat, people, totals } = inspected.value;
      const { counts } = mergeData(current.value, data);
      clearToasts();
      setPending({
        raw,
        exportedAt,
        oldFormat,
        people,
        totals,
        inFile: { people: data.people.length, ious: data.ious.length },
        onDevice: { people: current.value.people.length, ious: current.value.ious.length },
        fresh: { people: counts.peopleAdded, ious: counts.added },
      });
    }, "Checking the backup file…");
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
      const { added, kept, peopleAdded } = result.value;
      toast.show(
        mode === "replace"
          ? `Restored ${peopleCount(peopleAdded)} and ${iouCount(added)} from the backup.`
          : peopleAdded + added === 0
            ? "Nothing new to import: everything in this backup is already on this device."
            : `Merged: ${peopleCount(peopleAdded)} and ${iouCount(added)} added, ${kept} already on this device.`,
        { variant: "success" },
      );
    }, "Importing…");

  const clearData = () => {
    setConfirmingClear(false);
    void run(async () => {
      const result = await clearAllData();
      if (!result.ok) return setProblem(`Couldn't clear your data. ${storageProblem(result.reason)}`);
      toast.show("All PayBack data on this device was cleared.", { variant: "success" });
    }, "Clearing your data…");
  };

  // The SDK's Settings page (heading, appearance, install steps, account, About), with PayBack's own settings after it.
  return (
    <ProfilePage
      app={fas}
      // The SDK's Account section (sign out, delete account) only once signed in for phone reminders. Signed
      // out, it would offer to "sync your account across devices", which PayBack doesn't do.
      signIn={user !== null}
      appName="PayBack"
      about="PayBack keeps track of money you lend and borrow. Your IOUs stay on this device; nothing is sent to a server unless you turn on phone reminders."
    >

      {/* Always in the page, so screen readers announce progress when it appears. */}
      <div role="status" className="empty:hidden mb-4">
        {busy && (
          // A div, not a p: Spinner renders a div, which can't sit inside a paragraph.
          <div className="flex items-center gap-3 rounded-sm border border-line bg-card px-4 py-3 text-ink">
            <Spinner size={18} />
            {busy}
          </div>
        )}
      </div>

      {problem && (
        <p role="alert" className="mb-4 rounded-sm border border-danger bg-danger-soft px-4 py-3 font-semibold text-danger">
          {problem}
        </p>
      )}

      <div className="flex flex-col gap-3">
        <section aria-labelledby="reminders-title" className="flex flex-col gap-2 rounded-lg border border-line bg-card p-4 shadow-sm">
          <h2 id="reminders-title" className="font-semibold text-ink-strong">
            Phone reminders
          </h2>
          <p className="text-sm text-muted">
            A notification at each payment's time, saying only "You have a payment due". Needs a free FreeAppStore sign-in.
            Your IOUs stay on this device; FreeAppStore keeps only the times of your next 20 due dates, under your account,
            until you turn reminders off.
          </p>
          <RemindersControl />
        </section>
        <DataAction
          title="Export backup"
          description="Save a copy of your people and IOUs as a backup file (.json) to keep somewhere safe. It's for PayBack to read, not for reading yourself: bring it back with Import backup, on this device or another."
          action={<ActionButton onClick={() => void exportBackup()}>Export backup</ActionButton>}
        />
        <DataAction
          title="Import backup"
          description="Bring people and IOUs in from a PayBack backup file. You'll see what's in it before anything changes."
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
          description="Delete every person and IOU saved on this device."
          action={
            <ActionButton
              variant="danger"
              onClick={() => {
                clearToasts();
                setConfirmingClear(true);
              }}
            >
              Clear all data
            </ActionButton>
          }
        />
      </div>

      <p className="mt-6 text-muted">
        Your people and IOUs are stored only in this browser on this device. Nobody else can read them, and clearing your
        browser's site data deletes them, so keep a backup.
      </p>

      <Modal open={pending !== null} onClose={cancelImport} title="Import this backup?">
        {pending && <ImportPreview pending={pending} onImport={(mode) => void applyImport(mode)} onCancel={cancelImport} />}
      </Modal>

      <CopyBackupDialog backup={copyable} onClose={() => setCopyable(null)} />

      <ConfirmDialog
        open={confirmingClear}
        title="Clear all data?"
        message="Every person and IOU on this device will be deleted. Export a backup first if you might need them. This can't be undone."
        confirmLabel="Clear all data"
        variant="danger"
        onConfirm={clearData}
        onCancel={() => setConfirmingClear(false)}
      />
    </ProfilePage>
  );
}

/** What's in the file, from its owner's point of view, then an explicit Merge or Replace and a confirm. */
function ImportPreview({ pending, onImport, onCancel }: { pending: PendingImport; onImport: (mode: ImportMode) => void; onCancel: () => void }) {
  const [mode, setMode] = useState<ImportMode | null>(null);
  const [missingChoice, setMissingChoice] = useState(false);
  const firstChoice = useRef<HTMLInputElement>(null);
  const listId = useId();
  const { inFile, onDevice, fresh } = pending;
  const nothingNew = fresh.people + fresh.ious === 0 && onDevice.people + onDevice.ious > 0;

  const confirm = () => {
    if (!mode) {
      setMissingChoice(true);
      firstChoice.current?.focus();
      return;
    }
    onImport(mode);
  };

  const owes = (p: PersonBalance) =>
    p.balance > 0 ? `owes the owner ${formatMoney(p.balance)}` : p.balance < 0 ? `is owed ${formatMoney(p.balance)} by the owner` : "settled";

  const choice = (value: ImportMode, title: string, detail: string) => (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-sm border border-line p-3 has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
      <input
        ref={value === "merge" ? firstChoice : undefined}
        type="radio"
        name="import-mode"
        value={value}
        checked={mode === value}
        onChange={() => {
          setMode(value);
          setMissingChoice(false);
        }}
        className="mt-1 size-5 shrink-0 accent-accent"
        {...(missingChoice ? { "aria-invalid": true, "aria-describedby": "import-mode-error" } : {})}
      />
      <span className="min-w-0">
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted">{detail}</span>
      </span>
    </label>
  );

  return (
    <div className="flex flex-col gap-4 text-ink">
      {/* Focus starts here, not on a button lower down, so the summary and warning are on screen and read first. */}
      <p data-autofocus tabIndex={-1} className="focus:outline-none">
        This file has <strong>{peopleCount(inFile.people)}</strong> and <strong>{iouCount(inFile.ious)}</strong>, exported{" "}
        {formatDate(pending.exportedAt.slice(0, 10))}.
        {pending.oldFormat && " It's from an older version of PayBack, so people are made from the names on its IOUs."}
      </p>

      {nothingNew && (
        // Importing the file just exported, on the same device, adds nothing; say so before anyone chooses.
        <p role="note" className="rounded-sm border border-line bg-panel p-3 text-sm text-ink">
          <strong>Everything in this file is already on this device</strong>, so Merge won't change anything. Choose Replace to
          make this device match the file exactly, or Cancel.
        </p>
      )}

      <p role="note" className="rounded-sm border border-warning bg-warning-soft p-3 text-sm text-ink">
        <strong>Amounts are from the point of view of whoever made this backup (the owner).</strong> If it's someone else's
        backup, “owes me” means owed to them, not to you.
      </p>

      <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted">Owed to the owner</dt>
          <dd className="font-semibold">{formatMoney(pending.totals.owedToMe)}</dd>
        </div>
        <div>
          <dt className="text-muted">Owed by the owner</dt>
          <dd className="font-semibold">{formatMoney(pending.totals.iOwe)}</dd>
        </div>
      </dl>

      {pending.people.length > 0 && (
        <div>
          <h3 id={listId} className="mb-1 text-sm font-semibold">
            People in this file
          </h3>
          {/* Scrolls on its own so a long list doesn't push the choices off screen; focusable for keyboard scrolling. */}
          <ul aria-labelledby={listId} tabIndex={0} className="max-h-40 overflow-y-auto rounded-sm border border-line text-sm focus-visible:outline-2 focus-visible:outline-accent">
            {pending.people.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-x-3 border-b border-line px-3 py-2 last:border-b-0">
                <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{p.name}</span>
                <span className="text-muted">{owes(p)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">How should it be imported?</legend>
        {choice(
          "merge",
          "Merge",
          nothingNew
            ? "Adds nothing: everything in this file is already here."
            : `Adds ${peopleCount(fresh.people)} and ${iouCount(fresh.ious)}. Everything on this device stays as it is, and people with the same name are joined.`,
        )}
        {choice(
          "replace",
          "Replace",
          onDevice.people + onDevice.ious === 0
            ? "Restores everything in the file."
            : `Removes the ${peopleCount(onDevice.people)} and ${iouCount(onDevice.ious)} on this device and keeps only what's in the file.`,
        )}
        {missingChoice && (
          <p id="import-mode-error" className="text-sm font-semibold text-danger">
            Choose Merge or Replace first.
          </p>
        )}
      </fieldset>

      <div className="flex flex-wrap justify-end gap-2">
        <ActionButton onClick={onCancel}>
          Cancel
        </ActionButton>
        <ActionButton variant={mode === "replace" ? "danger" : "primary"} onClick={confirm}>
          {mode === "replace" ? "Replace my data" : mode === "merge" ? "Merge into my data" : "Import"}
        </ActionButton>
      </div>
    </div>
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
