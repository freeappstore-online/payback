import type { InterestPlan, Iou } from "../types/iou";

/** All IOUs live in this browser's localStorage under this one key. */
export const STORAGE_KEY = "payback:v1";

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

/** Where unreadable saved data is copied before the app starts fresh. */
export const BACKUP_KEY = "payback:v1:broken";

/** Keep a copy of data we couldn't fully read, so the next save doesn't destroy it. */
function backUp(raw: string) {
  try {
    localStorage.setItem(BACKUP_KEY, raw);
  } catch {
    // Storage is full or blocked; nothing more we can do without losing the app.
  }
}

/**
 * Read every saved IOU. Missing data gives an empty list. If the data can't be
 * read (bad JSON, not a list, or some entries malformed), the raw text is first
 * copied to BACKUP_KEY; valid entries are still returned so one bad row can't
 * hide the rest. The backup holds the most recent unreadable copy.
 */
export function loadIous(): Iou[] {
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return []; // Storage blocked (e.g. some private modes).
  }
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      backUp(raw);
      return [];
    }
    const valid = parsed.filter(isIou);
    if (valid.length !== parsed.length) backUp(raw);
    return valid;
  } catch {
    backUp(raw);
    return [];
  }
}

/** Replace the whole saved list. Throws if the browser refuses (e.g. storage full or blocked). */
export function saveIous(ious: Iou[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(ious));
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Save a new IOU and return it with its generated id. */
export function addIou(iou: Omit<Iou, "id">): Iou {
  const created: Iou = { ...iou, id: newId() };
  saveIous([...loadIous(), created]);
  return created;
}

/** Change fields on one IOU. Returns the updated IOU, or undefined if the id isn't found. */
export function updateIou(id: string, changes: Partial<Omit<Iou, "id">>): Iou | undefined {
  const ious = loadIous();
  const index = ious.findIndex((i) => i.id === id);
  if (index === -1) return undefined;
  const updated: Iou = { ...ious[index], ...changes, id };
  ious[index] = updated;
  saveIous(ious);
  return updated;
}

/** Remove one IOU. Returns false if the id isn't found. */
export function deleteIou(id: string): boolean {
  const ious = loadIous();
  const remaining = ious.filter((i) => i.id !== id);
  if (remaining.length === ious.length) return false;
  saveIous(remaining);
  return true;
}
