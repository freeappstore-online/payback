import { DEFAULT_BACKUP_MAX_BYTES, type BackupFailure, type BackupResult, type BackupSchema, type ImportMode, type TransferHandle } from "@freeappstore/sdk/backup";
import type { StorageFailure } from "@freeappstore/sdk/persist";
import { exportBackup, importBackup, previewBackup, shareOrDownloadBackup } from "../../../fas-capabilities/backup";
import { balancesByPerson, type PersonBalance, type Totals, totals } from "../lib/balances";
import { fromLegacy, isLegacyIouList, isPayBackData, type MergeCounts } from "../lib/people";
import type { PayBackData } from "../types/iou";
import { loadData, mergeImport, replaceData, storageProblem } from "./ious";

const APP_ID = "payback";
export const MAX_BACKUP_BYTES = DEFAULT_BACKUP_MAX_BYTES;

/**
 * Backup versions:
 * 1. `{ ious }`, each IOU naming its person as typed text.
 * 2. `{ people, ious }`, each IOU pointing at a person by id.
 * 3. As 2, and an IOU's interest plan can record which monthly payments are paid.
 * 4. As 3, and a plain IOU can have a "Remind me on" date.
 * 5. As 4, and an IOU can have a different repayment amount, a note and a
 *    reminder time (current).
 * Each older file is already valid current data, because the new fields are
 * optional. Each bump makes older apps refuse newer files rather than silently
 * dropping what they don't know about.
 */
const CURRENT_VERSION = 5;
/** The first version where people are records. */
const PEOPLE_VERSION = 2;

const isVersion1 = (value: unknown): value is { ious: unknown[] } => {
  if (typeof value !== "object" || value === null || !("ious" in value) || !isLegacyIouList(value.ious)) return false;
  return new Set(value.ious.map((i) => i.id)).size === value.ious.length;
};

const schema: BackupSchema<PayBackData> = {
  supportedVersions: [1, PEOPLE_VERSION, 3, 4, CURRENT_VERSION],
  currentVersion: CURRENT_VERSION,
  validate: isPayBackData,
  migrate: ({ version, data }) => {
    // Old backups become people + IOUs the same way old saved data does.
    if (version === 1 && isVersion1(data) && isLegacyIouList(data.ious)) return fromLegacy(data.ious);
    if (version >= PEOPLE_VERSION && version < CURRENT_VERSION && isPayBackData(data)) return data;
    throw new Error("Old backup did not match the app schema.");
  },
  counts: (data) => ({ people: data.people.length, ious: data.ious.length }),
};

/** Build a backup of this data, then share it, download it or return it as text. */
export async function exportData(data: PayBackData): Promise<BackupResult<TransferHandle>> {
  const envelope = await exportBackup({ appId: APP_ID, data, version: CURRENT_VERSION });
  if (!envelope.ok) return envelope;
  return shareOrDownloadBackup({ envelope: envelope.value });
}

export interface BackupSummary {
  data: PayBackData;
  /** ISO timestamp from the device that made the backup. */
  exportedAt: string;
  /** True for a backup made before people were records (people are made from names). */
  oldFormat: boolean;
  /** Each person's open balance, as the backup's owner recorded it. */
  people: PersonBalance[];
  /** Open totals, as the backup's owner recorded them. */
  totals: Totals;
}

/** Check a file's text completely, without writing anything. */
export async function inspectBackup(raw: string): Promise<BackupResult<BackupSummary>> {
  const inspected = await previewBackup(raw, schema);
  if (!inspected.ok) return inspected;
  const { preview, data } = inspected.value;
  // Every FreeAppStore backup shares one file format, so check it came from PayBack.
  if (preview.appId !== APP_ID) return { ok: false, reason: "validation", detail: "Backup is from another app." };
  return {
    ok: true,
    value: {
      data,
      exportedAt: preview.exportedAt,
      oldFormat: preview.version < PEOPLE_VERSION,
      people: balancesByPerson(data.ious, data.people),
      totals: totals(data.ious),
    },
  };
}

/** A failed storage result, as an error importBackup can roll back from. */
function storageError(reason: StorageFailure): Error {
  const error = new Error(storageProblem(reason));
  if (reason === "quota") error.name = "QuotaExceededError";
  return error;
}

/** Apply a checked backup using the mode the user chose. Replace reports everything as added. */
export async function restoreBackup(raw: string, mode: ImportMode): Promise<BackupResult<MergeCounts>> {
  let counts: MergeCounts = { added: 0, kept: 0, peopleAdded: 0 };
  const result = await importBackup<PayBackData, PayBackData>({
    raw,
    mode,
    schema,
    snapshot: async () => {
      const current = await loadData();
      if (!current.ok) throw storageError(current.reason);
      return current.value;
    },
    apply: async (data, selectedMode) => {
      if (selectedMode === "replace") {
        const replaced = await replaceData(data);
        if (!replaced.ok) throw storageError(replaced.reason);
        counts = { added: data.ious.length, kept: 0, peopleAdded: data.people.length };
      } else {
        const merged = await mergeImport(data);
        if (!merged.ok) throw storageError(merged.reason);
        counts = merged.value;
      }
    },
    restore: async (snapshot) => {
      const restored = await replaceData(snapshot);
      if (!restored.ok) throw storageError(restored.reason);
    },
  });
  return result.ok ? { ok: true, value: counts } : result;
}

/** A friendly sentence for a backup file that was rejected or couldn't be applied. */
export function backupProblem(reason: BackupFailure): string {
  switch (reason) {
    case "validation":
      return "That file isn't a PayBack backup. Choose a backup file you exported from PayBack. Nothing was changed.";
    case "corrupt":
      return "That backup is damaged or was edited, so it can't be trusted. Nothing was changed.";
    case "unsupported":
      return "That backup was made by a newer version of PayBack. Update the app and try again. Nothing was changed.";
    case "oversized":
      return "That file is too large to be a PayBack backup. Nothing was changed.";
    case "quota":
      return "There isn't enough storage space for this backup. Your existing data was left as it was.";
    case "rollback":
      return "The import failed and your data may be incomplete. Keep your backup file and try importing it again.";
    case "unavailable":
      return "Your current data couldn't be read, so nothing was imported.";
    default:
      return "The import didn't finish. Your existing data was left as it was.";
  }
}
