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
    (v.interest === undefined || isInterestPlan(v.interest))
  );
}

/**
 * Read every saved IOU. Missing, unreadable or malformed data gives an empty
 * list; individual broken entries are skipped so one bad row can't hide the rest.
 */
export function loadIous(): Iou[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isIou) : [];
  } catch {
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
