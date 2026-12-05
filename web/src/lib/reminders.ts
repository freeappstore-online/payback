import { DEFAULT_REMIND_AT, type Iou, type Person } from "../types/iou";
import { formatTime, iouLabel, personOf } from "./balances";
import { addDays, buildSchedule, totalCents } from "./repayments";

/** How far ahead Home's Due soon card looks. */
export const UPCOMING_DAYS = 7;

/** One date something is due on an open IOU: a plan's payment, or a plain IOU's reminder. */
export interface DueItem {
  iouId: string;
  /** "payment" for a plan's monthly payment, "reminder" for a plain IOU's "Remind me on" date. */
  kind: "payment" | "reminder";
  /** ISO date (YYYY-MM-DD). */
  date: string;
  /** Local time, "HH:MM": the IOU's reminder time. */
  time: string;
  /** The payment's amount, or all a plain IOU owes (its repayment amount if different). */
  cents: number;
  /** Payment number (plans only). */
  number?: number;
  /** Number of payments in the plan (plans only). */
  of?: number;
  direction: Iou["direction"];
  personName: string;
  label: string;
}

/**
 * Every date still due on one IOU: each unpaid payment of its plan, or its
 * reminder. Nothing for a paid IOU, and a plain IOU's reminder is ignored once
 * it has a plan.
 */
export function dueDates(iou: Iou, personName: string): DueItem[] {
  if (iou.paid) return [];
  const base = { iouId: iou.id, direction: iou.direction, personName, label: iouLabel(iou), time: iou.remindAt ?? DEFAULT_REMIND_AT };
  if (iou.interest) {
    const paid = new Set((iou.interest.paidPayments ?? []).map((p) => p.number));
    const { payments } = buildSchedule(iou.amount, iou.interest);
    return payments
      .filter((p) => !paid.has(p.number))
      .map((p) => ({ ...base, kind: "payment" as const, date: p.dueDate, cents: p.cents, number: p.number, of: payments.length }));
  }
  if (!iou.remindOn) return [];
  return [{ ...base, kind: "reminder", date: iou.remindOn, cents: totalCents(iou) }];
}

/** The moment a date and local time ("HH:MM") fall on, in the device's time zone. */
export function dueAt(date: string, time: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return new Date(y, m - 1, d, h, min);
}

/** Overdue only once the date and the time have both passed. */
export const isOverdue = (date: string, time: string, now: Date) => now.getTime() > dueAt(date, time).getTime();

/** Today's date (YYYY-MM-DD) for `now`, in the device's time zone. */
const localIso = (now: Date) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

/**
 * What Home's Due soon card lists: everything overdue, and everything due from
 * now through the next `days` days, soonest first.
 */
export function upcoming(ious: Iou[], people: Person[], now: Date, days = UPCOMING_DAYS): DueItem[] {
  const until = addDays(localIso(now), days);
  return ious
    .flatMap((iou) => dueDates(iou, personOf(people, iou)?.name ?? "Unknown"))
    .filter((item) => item.date <= until)
    .sort(
      (a, b) =>
        dueAt(a.date, a.time).getTime() - dueAt(b.date, b.time).getTime() ||
        a.personName.localeCompare(b.personName) ||
        (a.number ?? 0) - (b.number ?? 0),
    );
}

/** "Overdue · Nov 20, 9:00 AM", "Today, 6:30 PM", "Tomorrow, 9:00 AM" or "Wed, Dec 3, 9:00 AM" (with the year if it isn't this year). */
export function dueLabel(date: string, time: string, now: Date): string {
  const today = localIso(now);
  const at = formatTime(time);
  // The year only when it isn't this year: "Nov 27", "Dec 30, 2025".
  const short = (d: string) =>
    dueAt(d, time).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}) });
  if (isOverdue(date, time, now)) return `Overdue · ${date === today ? "Today" : short(date)}, ${at}`;
  if (date === today) return `Today, ${at}`;
  if (date === addDays(today, 1)) return `Tomorrow, ${at}`;
  const day = dueAt(date, time).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(date.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}),
  });
  return `${day}, ${at}`;
}

/**
 * Set or clear a plain IOU's reminder. An IOU with a plan never keeps one: its
 * payments are its reminders. A blank date removes the field entirely.
 */
export function withReminder(iou: Iou, remindOn: string | undefined): Iou {
  const { remindOn: _old, ...rest } = iou;
  return remindOn && !iou.interest ? { ...rest, remindOn } : rest;
}

/**
 * Set or clear the reminder time. Kept only when there's something to remind
 * about: a reminder date, or a plan's payment dates.
 */
export function withRemindAt(iou: Iou, remindAt: string | undefined): Iou {
  const { remindAt: _old, ...rest } = iou;
  return remindAt && (iou.remindOn || iou.interest) ? { ...rest, remindAt } : rest;
}

/** "overdue" once a date and time have passed; "soon" when due within the next 7 days (7 × 24 hours) from now. */
export type DueState = "overdue" | "soon";

export interface PersonDue {
  /** The most pressing state across this person's open IOUs, if any. */
  state?: DueState;
  /** When their earliest unpaid due date falls (overdue ones count), for "Most urgent". */
  nextAt?: number;
}

/**
 * For each person, whether anything of theirs is overdue or due soon, from
 * each IOU's reminder date or unpaid payment dates at that IOU's time.
 * People with nothing due aren't in the map.
 */
export function dueByPerson(ious: Iou[], now: Date, days = UPCOMING_DAYS): Map<string, PersonDue> {
  const until = now.getTime() + days * 24 * 60 * 60 * 1000;
  const result = new Map<string, PersonDue>();
  for (const iou of ious) {
    for (const item of dueDates(iou, "")) {
      const at = dueAt(item.date, item.time).getTime();
      const entry = result.get(iou.personId) ?? {};
      entry.nextAt = Math.min(entry.nextAt ?? Infinity, at);
      if (isOverdue(item.date, item.time, now)) entry.state = "overdue";
      else if (at <= until && entry.state !== "overdue") entry.state = "soon";
      result.set(iou.personId, entry);
    }
  }
  return result;
}
