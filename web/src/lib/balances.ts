import type { Iou, Person } from "../types/iou";
import { outstandingCents, totalCents } from "./repayments";

const sign = (iou: Iou) => (iou.direction === "owesMe" ? 1 : -1);

/**
 * What is still owed, in whole cents (so sums like 0.1 + 0.2 don't drift):
 * positive when owed to the user, negative when the user owes it. Paid IOUs
 * count as 0, and repayments already made are taken off.
 */
const signedCents = (iou: Iou) => sign(iou) * outstandingCents(iou);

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

/** Signed total from the user's side, including any interest: + they owe you, − you owe them. Ignores paid status. */
export const signedAmount = (iou: Iou) => (sign(iou) * totalCents(iou)) / 100;

/** Signed amount still owed: like signedAmount, less repayments made, and 0 once paid. */
export const signedOutstanding = (iou: Iou) => signedCents(iou) / 100;

/** The IOU's note, or a plain description when it has none. */
export const iouLabel = (iou: Iou) => iou.note || (iou.direction === "owesMe" ? "Money they owe you" : "Money you owe them");

export interface PersonBalance {
  id: string;
  name: string;
  /** Positive: they owe the user. Negative: the user owes them. */
  balance: number;
  openCount: number;
}

/**
 * One entry per person, including people with no IOUs: biggest open balance
 * first, settled people last.
 */
export function balancesByPerson(ious: Iou[], people: Person[]): PersonBalance[] {
  const byId = new Map(people.map((p) => [p.id, { id: p.id, name: p.name, cents: 0, openCount: 0 }]));
  for (const iou of ious) {
    const entry = byId.get(iou.personId);
    if (!entry) continue;
    entry.cents += signedCents(iou);
    if (!iou.paid) entry.openCount += 1;
  }
  return [...byId.values()]
    .map(({ id, name, cents, openCount }) => ({ id, name, balance: cents / 100, openCount }))
    .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance) || a.name.localeCompare(b.name));
}

/** The person an IOU is with, by id. */
export const personOf = (people: Person[], iou: Iou) => people.find((p) => p.id === iou.personId);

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

/** "18:30" → "6:30 PM", in the user's own clock style for en-US. */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/** Today's date as YYYY-MM-DD in the user's own time zone. */
export function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** How the people list can be ordered. */
export type PeopleSort = "owed" | "name" | "urgent";

/**
 * Order people for Home. "owed": biggest balance either way first. "name": A to Z.
 * "urgent": overdue first, then due soon, then anything else with a date ahead,
 * each soonest first; then by balance. Ties go by name.
 */
export function sortPeopleBy(
  people: PersonBalance[],
  sort: PeopleSort,
  due: Map<string, { state?: "overdue" | "soon"; nextAt?: number }>,
): PersonBalance[] {
  const byName = (a: PersonBalance, b: PersonBalance) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  const byOwed = (a: PersonBalance, b: PersonBalance) => Math.abs(b.balance) - Math.abs(a.balance) || byName(a, b);
  if (sort === "name") return [...people].sort(byName);
  if (sort === "owed") return [...people].sort(byOwed);
  const rank = (p: PersonBalance) => {
    const d = due.get(p.id);
    return d?.state === "overdue" ? 0 : d?.state === "soon" ? 1 : d?.nextAt !== undefined ? 2 : 3;
  };
  const next = (p: PersonBalance) => due.get(p.id)?.nextAt ?? Infinity;
  return [...people].sort((a, b) => rank(a) - rank(b) || next(a) - next(b) || byOwed(a, b));
}

/**
 * The headline for one person's balance. With money going both ways it's one
 * net figure, said as such ("You're owed $20.00 overall"), with the two sides
 * beneath; otherwise the plain direction. Paid IOUs don't count.
 */
export function personBalanceWording(ious: Iou[], name: string): { headline: string; breakdown?: string } {
  const open = ious.filter((i) => !i.paid);
  if (open.length === 0) return { headline: "All settled" };
  const t = totals(open);
  const mixed = t.owedToMe > 0 && t.iOwe > 0;
  if (!mixed) return { headline: t.net > 0 ? `${name} owes you` : t.net < 0 ? `You owe ${name}` : "All settled" };
  const breakdown = `${name} owes you ${formatMoney(t.owedToMe)} · You owe ${name} ${formatMoney(t.iOwe)}`;
  if (t.net > 0) return { headline: `You're owed ${formatMoney(t.net)} overall`, breakdown };
  if (t.net < 0) return { headline: `You owe ${formatMoney(t.net)} overall`, breakdown };
  return { headline: "You're even overall", breakdown };
}

/**
 * When each person was last settled with: the latest paid date among their
 * paid IOUs (ISO dates compare as text). People with nothing paid aren't in the map.
 */
export function lastSettledByPerson(ious: Iou[]): Map<string, string> {
  const latest = new Map<string, string>();
  for (const iou of ious) {
    if (!iou.paid) continue;
    const when = iou.paidDate ?? iou.date;
    if (when > (latest.get(iou.personId) ?? "")) latest.set(iou.personId, when);
  }
  return latest;
}

/** Most recently settled first; people never settled with (no paid IOUs) last, by name. */
export function sortBySettled(people: PersonBalance[], lastSettled: Map<string, string>): PersonBalance[] {
  return [...people].sort(
    (a, b) =>
      (lastSettled.get(b.id) ?? "").localeCompare(lastSettled.get(a.id) ?? "") || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

/** Whether a name contains what was typed, ignoring case and extra spaces ("sam  l" finds "Sam Lee"). */
export function nameMatches(name: string, query: string): boolean {
  const tidy = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
  return tidy(name).includes(tidy(query));
}
