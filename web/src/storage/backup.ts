import { DEFAULT_BACKUP_MAX_BYTES, type BackupFailure, type BackupResult, type BackupSchema, type ImportMode, type TransferHandle } from "@freeappstore/sdk/backup";
import { exportBackup, importBackup, previewBackup, shareOrDownloadBackup } from "../../../fas-capabilities/backup";
import type { Iou } from "../types/iou";
import { isIouList, loadIous, mergeIous, replaceIous, storageProblem } from "./ious";

const APP_ID = "payback";
export const MAX_BACKUP_BYTES = DEFAULT_BACKUP_MAX_BYTES;

interface PayBackBackup {
  ious: Iou[];
}

const schema: BackupSchema<PayBackBackup> = {
  supportedVersions: [1],
  validate: (value: unknown): value is PayBackBackup => {
    if (typeof value !== "object" || value === null || !("ious" in value) || !isIouList(value.ious)) return false;
    return new Set(value.ious.map((i) => i.id)).size === value.ious.length;
  },
  counts: (data) => ({ ious: data.ious.length }),
};

/** Build a backup of these IOUs, then share it, download it or return it as text. */
export async function exportIous(ious: Iou[]): Promise<BackupResult<TransferHandle>> {
  const envelope = await exportBackup({ appId: APP_ID, data: { ious } });
  if (!envelope.ok) return envelope;
  return shareOrDownloadBackup({ envelope: envelope.value });
}

export interface BackupSummary {
  ious: Iou[];
  /** ISO timestamp from the device that made the backup. */
  exportedAt: string;
}

/** Check a file's text completely, without writing anything. */
export async function inspectBackup(raw: string): Promise<BackupResult<BackupSummary>> {
  const inspected = await previewBackup(raw, schema);
  if (!inspected.ok) return inspected;
  const { preview, data } = inspected.value;
  // Every FreeAppStore backup shares one file format, so check it came from PayBack.
  if (preview.appId !== APP_ID) return { ok: false, reason: "validation", detail: "Backup is from another app." };
  return { ok: true, value: { ious: data.ious, exportedAt: preview.exportedAt } };
}

export interface RestoreSummary {
  /** IOUs written from the file. */
  added: number;
  /** IOUs in the file that were already on this device (merge only). */
  kept: number;
}

/** A failed storage result, as an error importBackup can roll back from. */
function storageError(reason: Parameters<typeof storageProblem>[0]): Error {
  const error = new Error(storageProblem(reason));
  if (reason === "quota") error.name = "QuotaExceededError";
  return error;
}

/** Apply a checked backup using the mode the user chose. */
export async function restoreBackup(raw: string, mode: ImportMode): Promise<BackupResult<RestoreSummary>> {
  let summary: RestoreSummary = { added: 0, kept: 0 };
  const result = await importBackup<PayBackBackup, Iou[]>({
    raw,
    mode,
    schema,
    snapshot: async () => {
      const current = await loadIous();
      if (!current.ok) throw storageError(current.reason);
      return current.value;
    },
    apply: async ({ ious }, selectedMode) => {
      if (selectedMode === "replace") {
        const replaced = await replaceIous(ious);
        if (!replaced.ok) throw storageError(replaced.reason);
        summary = { added: ious.length, kept: 0 };
      } else {
        const merged = await mergeIous(ious);
        if (!merged.ok) throw storageError(merged.reason);
        summary = merged.value;
      }
    },
    restore: async (snapshot) => {
      const restored = await replaceIous(snapshot);
      if (!restored.ok) throw storageError(restored.reason);
    },
  });
  return result.ok ? { ok: true, value: summary } : result;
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
      return "There isn't enough storage space for this backup. Your existing IOUs were left as they were.";
    case "rollback":
      return "The import failed and your IOUs may be incomplete. Keep your backup file and try importing it again.";
    case "unavailable":
      return "Your current IOUs couldn't be read, so nothing was imported.";
    default:
      return "The import didn't finish. Your existing IOUs were left as they were.";
  }
}
