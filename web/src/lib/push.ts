import type { Iou, Person } from "../types/iou";
import { type DueItem, dueAt, dueDates } from "./reminders";

/**
 * Phone reminders through fas.push. The platform only ever learns an opaque
 * id and a time for each reminder: never a name, amount or note. The
 * notification's text lives in the service worker (src/push-sw.ts).
 */

/** fas.push keeps at most this many reminders per user per app. */
export const PUSH_LIMIT = 20;
/** fas.push won't take a one-off reminder more than a year ahead. */
const MAX_LEAD_MS = 365 * 24 * 60 * 60 * 1000;
/** Every PayBack reminder id starts with this, so syncing never touches anything else. */
export const PUSH_PREFIX = "pb-";

/** A short, stable, opaque id for one due date: the same IOU payment always gets the same id. */
export function reminderId(item: Pick<DueItem, "iouId" | "kind" | "number">): string {
  const key = `${item.iouId}:${item.kind === "payment" ? item.number : "r"}`;
  // FNV-1a, 32-bit: enough to keep ids apart, and nothing readable in them.
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${PUSH_PREFIX}${(hash >>> 0).toString(36)}-${item.kind === "payment" ? item.number : "r"}`;
}

export interface PlannedReminder {
  id: string;
  at: Date;
}

/**
 * The reminders PayBack wants scheduled: every unpaid payment date and
 * "Remind me on" date still in the future, at its IOU's reminder time,
 * soonest first, capped at PUSH_LIMIT. Later ones are topped up as these pass.
 */
export function plannedReminders(ious: Iou[], people: Person[], now: Date, limit = PUSH_LIMIT): PlannedReminder[] {
  return ious
    .flatMap((iou) => dueDates(iou, people.find((p) => p.id === iou.personId)?.name ?? ""))
    .map((item) => ({ id: reminderId(item), at: dueAt(item.date, item.time) }))
    .filter(({ at }) => at.getTime() > now.getTime() && at.getTime() - now.getTime() <= MAX_LEAD_MS)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, limit);
}

/** What's scheduled now, as fas.push.list() reports it. */
export interface ScheduledReminder {
  reminderId: string;
  nextAt: Date;
}

/**
 * The changes that turn what's scheduled into what's planned. Cancels come
 * first, so the platform's 20-reminder limit is never exceeded on the way.
 * Reminders that aren't PayBack's are left alone.
 */
export function reminderChanges(scheduled: ScheduledReminder[], planned: PlannedReminder[]): { cancel: string[]; schedule: PlannedReminder[] } {
  const want = new Map(planned.map((p) => [p.id, p.at.getTime()]));
  const ours = scheduled.filter((s) => s.reminderId.startsWith(PUSH_PREFIX));
  // A minute's leeway: the platform may round the time it stores.
  const same = (s: ScheduledReminder) => Math.abs(new Date(s.nextAt).getTime() - (want.get(s.reminderId) ?? Number.NaN)) < 60_000;
  const keep = new Set(ours.filter(same).map((s) => s.reminderId));
  return {
    cancel: ours.filter((s) => !keep.has(s.reminderId)).map((s) => s.reminderId),
    schedule: planned.filter((p) => !keep.has(p.id)),
  };
}
