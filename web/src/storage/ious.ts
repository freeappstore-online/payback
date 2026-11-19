import type { RecordTransaction, StorageFailure, StorageResult } from "@freeappstore/sdk/persist";
import { openStore, withTransaction } from "../../../fas-capabilities/persistence";
import type { InterestPlan, Iou } from "../types/iou";

/** All IOUs live in one IndexedDB record, on this device only. */
const NAMESPACE = "payback";
const STORE_VERSION = 1;
const RECORD_KEY = "ious";

/**
 * Where earlier versions kept IOUs in localStorage. These are read once to
 * migrate and deliberately left in place as a safety net. Only "Clear all
 * data" removes them.
 */
const LEGACY_KEY = "payback:v1";
const LEGACY_BROKEN_KEY = "payback:v1:broken";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function isInterestPlan(v: unknown): v is InterestPlan {
  return (
    isObject(v) &&
    typeof v.annualRate === "number" &&
    typeof v.months === "number" &&
    typeof v.firstPaymentDate === "string"
  );
}

function isIou(v: unknown): v is Iou {
  return (
    isObject(v) &&
    typeof v.id === "string" &&
    typeof v.person === "string" &&
    typeof v.amount === "number" &&
    Number.isFinite(v.amount) &&
    typeof v.note === "string" &&
    typeof v.date === "string" &&
    (v.direction === "owesMe" || v.direction === "iOwe") &&
    typeof v.paid === "boolean" &&
    (v.paidDate === undefined || typeof v.paidDate === "string") &&
    (v.interest === undefined || isInterestPlan(v.interest))
  );
}

export const isIouList = (v: unknown): v is Iou[] => Array.isArray(v) && v.every(isIou);

/**
 * The readable IOUs from the old localStorage key. Unreadable text or rows are
 * skipped here but stay untouched under the old key. Throws if localStorage is
 * blocked, so a failed read is never recorded as "nothing to migrate".
 */
function readLegacyIous(): Iou[] {
  const raw = localStorage.getItem(LEGACY_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isIou) : [];
  } catch {
    return [];
  }
}

/**
 * The saved list. The record existing is what marks migration as done, so old
 * data is copied exactly once, in the same transaction as the caller's change.
 */
async function readList(tx: RecordTransaction): Promise<Iou[]> {
  const stored = await tx.get(RECORD_KEY);
  if (stored === undefined) {
    const migrated = readLegacyIous();
    await tx.put(RECORD_KEY, migrated);
    return migrated;
  }
  // A DataError is reported as "corrupt". The stored record is left as it is.
  if (!isIouList(stored)) throw new DOMException("Saved IOUs could not be read.", "DataError");
  return stored;
}

/** Run one all-or-nothing change. The result is ok only after it has committed. */
async function transact<T>(run: (tx: RecordTransaction) => Promise<T>): Promise<StorageResult<T>> {
  const opened = await openStore({ namespace: NAMESPACE, version: STORE_VERSION });
  if (!opened.ok) return opened;
  try {
    return await withTransaction(opened.value, "readwrite", run);
  } finally {
    opened.value.close();
  }
}

/** A sentence for the user explaining why storage failed. */
export function storageProblem(reason: StorageFailure): string {
  if (reason === "quota") return "This device is out of storage space.";
  if (reason === "corrupt" || reason === "validation") return "Your saved IOUs couldn't be read. They have not been changed.";
  return "Your browser may be blocking storage, or it isn't available right now.";
}

/** Read every saved IOU, moving old localStorage data across the first time. */
export function loadIous(): Promise<StorageResult<Iou[]>> {
  return transact(readList);
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Save a new IOU and return it with its generated id. */
export function addIou(iou: Omit<Iou, "id">): Promise<StorageResult<Iou>> {
  return transact(async (tx) => {
    const created: Iou = { ...iou, id: newId() };
    await tx.put(RECORD_KEY, [...(await readList(tx)), created]);
    return created;
  });
}

/** Change fields on one IOU. The value is undefined if the id isn't found. */
export function updateIou(id: string, changes: Partial<Omit<Iou, "id">>): Promise<StorageResult<Iou | undefined>> {
  return transact(async (tx) => {
    const ious = await readList(tx);
    const index = ious.findIndex((i) => i.id === id);
    if (index === -1) return undefined;
    const updated: Iou = { ...ious[index], ...changes, id };
    ious[index] = updated;
    await tx.put(RECORD_KEY, ious);
    return updated;
  });
}

/** Remove one IOU. The value is false if the id isn't found. */
export function deleteIou(id: string): Promise<StorageResult<boolean>> {
  return transact(async (tx) => {
    const ious = await readList(tx);
    const remaining = ious.filter((i) => i.id !== id);
    if (remaining.length === ious.length) return false;
    await tx.put(RECORD_KEY, remaining);
    return true;
  });
}

/** Replace the whole saved list. */
export function replaceIous(ious: Iou[]): Promise<StorageResult<Iou[]>> {
  return transact(async (tx) => {
    await tx.put(RECORD_KEY, ious);
    return ious;
  });
}

/** Add IOUs whose ids are new. An IOU already on this device is kept unchanged. */
export function mergeIous(incoming: Iou[]): Promise<StorageResult<{ added: number; kept: number }>> {
  return transact(async (tx) => {
    const current = await readList(tx);
    const ids = new Set(current.map((i) => i.id));
    const fresh = incoming.filter((i) => !ids.has(i.id));
    if (fresh.length > 0) await tx.put(RECORD_KEY, [...current, ...fresh]);
    return { added: fresh.length, kept: incoming.length - fresh.length };
  });
}

/**
 * Delete every IOU, including the old localStorage copies. The list is emptied
 * rather than removed, so old data can't be migrated back in afterwards. This
 * doesn't read the list, so it also recovers from unreadable saved data.
 */
export async function clearAllIous(): Promise<StorageResult<true>> {
  const cleared = await replaceIous([]);
  if (!cleared.ok) return cleared;
  try {
    localStorage.removeItem(LEGACY_KEY);
    localStorage.removeItem(LEGACY_BROKEN_KEY);
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  return { ok: true, value: true };
}
