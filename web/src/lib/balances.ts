import type { Iou } from "../types/iou";

// Work in whole cents so sums like 0.1 + 0.2 don't drift.
const toCents = (amount: number) => Math.round(amount * 100);

/** Positive when the IOU is money owed to the user, negative when the user owes it. Paid IOUs count as 0. */
const signedCents = (iou: Iou) => (iou.paid ? 0 : iou.direction === "owesMe" ? 1 : -1) * toCents(iou.amount);

export interface Totals {
  owedToMe: number;
  iOwe: number;
  /** owedToMe − iOwe: positive means the user is owed money overall. */
  net: number;
}

/** Totals across all open (unpaid) IOUs. */
export function totals(ious: Iou[]): Totals {
  let owedToMe = 0;
  let iOwe = 0;
  for (const iou of ious) {
    const c = signedCents(iou);
    if (c > 0) owedToMe += c;
    else iOwe -= c;
  }
  return { owedToMe: owedToMe / 100, iOwe: iOwe / 100, net: (owedToMe - iOwe) / 100 };
}

/** Signed amount from the user's side: + they owe you, − you owe them. Ignores paid status. */
export const signedAmount = (iou: Iou) => (iou.direction === "owesMe" ? iou.amount : -iou.amount);

/** The IOU's note, or a plain description when it has none. */
export const iouLabel = (iou: Iou) => iou.note || (iou.direction === "owesMe" ? "Money they owe you" : "Money you owe them");

/** Names match ignoring case and surrounding spaces: "Alex " and "alex" are one person. */
export const personKey = (name: string) => name.trim().toLowerCase();

export interface PersonBalance {
  /** Name as first entered. */
  name: string;
  /** Positive: they owe the user. Negative: the user owes them. */
  balance: number;
  openCount: number;
}

/**
 * One entry per person (names matched ignoring case and surrounding spaces),
 * biggest open balance first, settled people last.
 */
export function balancesByPerson(ious: Iou[]): PersonBalance[] {
  const people = new Map<string, { name: string; cents: number; openCount: number }>();
  for (const iou of ious) {
    const key = personKey(iou.person);
    const entry = people.get(key) ?? { name: iou.person.trim(), cents: 0, openCount: 0 };
    entry.cents += signedCents(iou);
    if (!iou.paid) entry.openCount += 1;
    people.set(key, entry);
  }
  return [...people.values()]
    .map(({ name, cents, openCount }) => ({ name, balance: cents / 100, openCount }))
    .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance) || a.name.localeCompare(b.name));
}

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** "$20.00": the size of an amount, without a sign. */
export const formatMoney = (amount: number) => dollars.format(Math.abs(amount));

/** "+$20.00" when owed to the user, "−$15.00" when the user owes, "$0.00" when settled. */
export const formatSigned = (amount: number) =>
  `${amount > 0 ? "+" : amount < 0 ? "\u2212" : ""}${formatMoney(amount)}`;

/** "2026-11-03" → "Nov 3, 2026", read as a local date (no time-zone shift). */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** Today's date as YYYY-MM-DD in the user's own time zone. */
export function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
