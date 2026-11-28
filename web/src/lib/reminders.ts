import type { Iou, Person } from "../types/iou";
import { iouLabel, personOf } from "./balances";
import { addDays, buildSchedule, totalCents } from "./repayments";

/** How far ahead Home's Upcoming card looks. */
export const UPCOMING_DAYS = 7;

/** One date something is due on an open IOU: a plan's payment, or a plain IOU's reminder. */
export interface DueItem {
  iouId: string;
  /** "payment" for a plan's monthly payment, "reminder" for a plain IOU's "Remind me on" date. */
  kind: "payment" | "reminder";
  /** ISO date (YYYY-MM-DD). */
  date: string;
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
  const base = { iouId: iou.id, direction: iou.direction, personName, label: iouLabel(iou) };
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

/**
 * What Home's Upcoming card lists: everything overdue (before `today`) and
 * everything due from today through the next `days` days, soonest first.
 */
export function upcoming(ious: Iou[], people: Person[], today: string, days = UPCOMING_DAYS): DueItem[] {
  const until = addDays(today, days);
  return ious
    .flatMap((iou) => dueDates(iou, personOf(people, iou)?.name ?? "Unknown"))
    .filter((item) => item.date <= until)
    .sort((a, b) => a.date.localeCompare(b.date) || a.personName.localeCompare(b.personName) || (a.number ?? 0) - (b.number ?? 0));
}

/** True when `date` is before `today` (both ISO dates, so text order is date order). */
export const isOverdue = (date: string, today: string) => date < today;

/**
 * Set or clear a plain IOU's reminder. An IOU with a plan never keeps one: its
 * payments are its reminders. A blank date removes the field entirely.
 */
export function withReminder(iou: Iou, remindOn: string | undefined): Iou {
  const { remindOn: _old, ...rest } = iou;
  return remindOn && !iou.interest ? { ...rest, remindOn } : rest;
}
