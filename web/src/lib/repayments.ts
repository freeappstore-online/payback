import type { InterestPlan, Iou, PaidPayment } from "../types/iou";

/** Limits the form and saved data both enforce. */
export const PLAN_LIMITS = { minRate: 0, maxRate: 100, minMonths: 1, maxMonths: 360 } as const;

/** One monthly repayment. Amounts are in whole cents so totals never drift. */
export interface Payment {
  /** 1-based. */
  number: number;
  /** ISO date (YYYY-MM-DD). */
  dueDate: string;
  cents: number;
}

export interface Schedule {
  payments: Payment[];
  /** Every payment added up: exactly the amount plus interest. */
  totalCents: number;
  interestCents: number;
}

/**
 * The standard loan payment, unrounded: P·r / (1 − (1 + r)^−n), where r is the
 * monthly rate (annual % / 12 / 100). At 0% the amount is split evenly.
 */
export function exactMonthlyPayment(principal: number, annualRate: number, months: number): number {
  const r = annualRate / 12 / 100;
  if (r === 0) return principal / months;
  return (principal * r) / (1 - (1 + r) ** -months);
}

/** True for a real calendar date written as YYYY-MM-DD (so "2026-02-30" is not). */
export function isIsoDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return y >= 1 && date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** True for a 24-hour time written as HH:MM, like "09:00" or "18:30". */
export const isTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/**
 * The date `count` months after `iso`, keeping the same day of the month where
 * it exists: Jan 31 + 1 month is Feb 28 (or 29), and + 2 months is Mar 31.
 */
export function addMonths(iso: string, count: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const monthIndex = m - 1 + count;
  const year = y + Math.floor(monthIndex / 12);
  const month = ((monthIndex % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${pad(year, 4)}-${pad(month + 1)}-${pad(Math.min(d, lastDay))}`;
}

/** The date `count` days after `iso` (before, if negative). */
export function addDays(iso: string, count: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + count));
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/**
 * Every payment for `amount` under `plan`. Each payment is the formula's amount
 * rounded to the cent, and the last one takes up the rounding so the payments
 * add up to exactly the total (the unrounded payment × months, to the cent).
 */
export function buildSchedule(amount: number, plan: Pick<InterestPlan, "annualRate" | "months" | "firstPaymentDate">): Schedule {
  const { annualRate, months, firstPaymentDate } = plan;
  const principalCents = Math.round(amount * 100);
  const exactCents = exactMonthlyPayment(principalCents, annualRate, months);
  // At 0% the total is the amount itself, with no floating-point leftovers.
  const totalCents = annualRate === 0 ? principalCents : Math.round(exactCents * months);
  let regular = Math.round(exactCents);
  // Rounding up on a tiny amount over many months could leave the last payment at 0 or less.
  if (months > 1 && totalCents - regular * (months - 1) <= 0) regular = Math.floor(totalCents / months);
  const payments: Payment[] = [];
  for (let i = 0; i < months; i++) {
    const last = i === months - 1;
    payments.push({
      number: i + 1,
      dueDate: addMonths(firstPaymentDate, i),
      cents: last ? totalCents - regular * (months - 1) : regular,
    });
  }
  return { payments, totalCents, interestCents: totalCents - principalCents };
}

/** Amounts a plan works out to, in dollars, for showing before it is saved. */
export function planSummary(amount: number, plan: Pick<InterestPlan, "annualRate" | "months" | "firstPaymentDate">) {
  const { payments, totalCents, interestCents } = buildSchedule(amount, plan);
  return {
    monthly: payments[0].cents / 100,
    /** Set only when the last payment differs from the rest because of rounding. */
    lastPayment: payments.at(-1)!.cents !== payments[0].cents ? payments.at(-1)!.cents / 100 : undefined,
    totalInterest: interestCents / 100,
    total: totalCents / 100,
  };
}

/** Plan values typed into a form, checked. Each message says how to fix the field. */
export type PlanErrors = Partial<Record<"rate" | "months" | "firstPayment", string>>;

export function checkPlan(input: { rate: string; months: string; firstPayment: string }): { plan?: Omit<InterestPlan, "paidPayments">; errors: PlanErrors } {
  const errors: PlanErrors = {};
  const rateText = input.rate.trim().replace(",", ".");
  const rate = Number(rateText);
  if (!rateText || !Number.isFinite(rate)) errors.rate = "Enter an interest rate. Enter 0 for no interest.";
  else if (rate < PLAN_LIMITS.minRate || rate > PLAN_LIMITS.maxRate) errors.rate = "The interest rate must be from 0 to 100%.";

  const monthsText = input.months.trim();
  const months = Number(monthsText);
  if (!monthsText || !Number.isFinite(months)) errors.months = "Enter the number of monthly payments, like 12.";
  else if (!Number.isInteger(months)) errors.months = "The number of months must be a whole number.";
  else if (months < PLAN_LIMITS.minMonths || months > PLAN_LIMITS.maxMonths) errors.months = "The number of months must be from 1 to 360.";

  if (!input.firstPayment) errors.firstPayment = "Pick the date of the first payment.";
  else if (!isIsoDate(input.firstPayment)) errors.firstPayment = "Enter a real date, like 2026-12-01.";

  if (errors.rate || errors.months || errors.firstPayment) return { errors };
  return { plan: { annualRate: rate, months, firstPaymentDate: input.firstPayment }, errors };
}

/**
 * What's wrong with a typed amount, or undefined if it's fine. Shown as soon as
 * it's known (while typing a 0, or on leaving an empty field), not only on Save.
 */
export function amountProblem(text: string, what: "amount" | "repay"): string | undefined {
  const n = Number(text.trim().replace(",", "."));
  if (!text.trim() || !Number.isFinite(n)) return what === "amount" ? "Enter an amount, like 12.50." : "Enter what will be paid back, like 120.";
  if (n <= 0) return what === "amount" ? "The amount must be more than 0." : "What's paid back must be more than 0.";
  return undefined;
}

/**
 * What still has to be filled in (or fixed) before the instalment preview can
 * show, in the order the form asks for it. Empty when the preview can show.
 */
export function previewMissing(input: { amount: string; rate: string; months: string; firstPayment: string }): string[] {
  const { errors } = checkPlan(input);
  const missing: string[] = [];
  if (amountProblem(input.amount, "amount")) missing.push("an amount");
  if (errors.rate) missing.push("an interest rate");
  if (errors.months) missing.push("number of months");
  if (errors.firstPayment) missing.push("a first payment date");
  return missing;
}

/** "Enter an amount and number of months to see the repayments." */
export function previewPrompt(missing: string[]): string {
  const list = missing.length < 2 ? missing.join("") : `${missing.slice(0, -1).join(", ")} and ${missing.at(-1)}`;
  return `Enter ${list} to see the repayments.`;
}

/** A saved plan is in range and well formed. Payments recorded as paid point at real, distinct payments. */
export function isValidPlan(plan: InterestPlan): boolean {
  const { annualRate, months, firstPaymentDate, paidPayments = [] } = plan;
  if (!Number.isFinite(annualRate) || annualRate < PLAN_LIMITS.minRate || annualRate > PLAN_LIMITS.maxRate) return false;
  if (!Number.isInteger(months) || months < PLAN_LIMITS.minMonths || months > PLAN_LIMITS.maxMonths) return false;
  if (!isIsoDate(firstPaymentDate)) return false;
  const numbers = paidPayments.map((p) => p.number);
  return numbers.every((n) => Number.isInteger(n) && n >= 1 && n <= months) && new Set(numbers).size === numbers.length;
}

// ---- An IOU's repayments (pure: they return a new IOU) --------------------------

/** What is owed in all, in cents: a plan's total, a different repayment amount, or the amount itself. */
export const totalCents = (iou: Iou) =>
  iou.interest ? buildSchedule(iou.amount, iou.interest).totalCents : Math.round((iou.repayAmount ?? iou.amount) * 100);

/** What is still owed, in cents: 0 once paid; otherwise the total less the payments made. */
export function outstandingCents(iou: Iou): number {
  if (iou.paid) return 0;
  if (!iou.interest) return totalCents(iou);
  const paid = new Set((iou.interest.paidPayments ?? []).map((p) => p.number));
  return buildSchedule(iou.amount, iou.interest)
    .payments.filter((p) => !paid.has(p.number))
    .reduce((sum, p) => sum + p.cents, 0);
}

/** Sets `paid` (and its date) from the plan: the IOU is paid exactly when every payment is. */
function withPaidStatus(iou: Iou): Iou {
  const plan = iou.interest;
  if (!plan) return iou;
  const paidPayments = plan.paidPayments ?? [];
  if (paidPayments.length < plan.months) return { ...iou, paid: false, paidDate: undefined };
  const latest = paidPayments.map((p) => p.date).sort().at(-1);
  return { ...iou, paid: true, paidDate: latest };
}

/** Mark one payment paid on `date`, or undo it. Unchanged if the payment doesn't exist. */
export function setPaymentPaid(iou: Iou, number: number, paid: boolean, date: string): Iou {
  const plan = iou.interest;
  if (!plan || number < 1 || number > plan.months) return iou;
  const others = (plan.paidPayments ?? []).filter((p) => p.number !== number);
  const paidPayments: PaidPayment[] = paid ? [...others, { number, date }].sort((a, b) => a.number - b.number) : others;
  return withPaidStatus({ ...iou, interest: { ...plan, paidPayments } });
}

/** The first payment not yet paid, if any. */
export function nextUnpaid(iou: Iou): Payment | undefined {
  if (!iou.interest) return undefined;
  const paid = new Set((iou.interest.paidPayments ?? []).map((p) => p.number));
  return buildSchedule(iou.amount, iou.interest).payments.find((p) => !paid.has(p.number));
}

/** The most recently paid payment's number (latest date, then highest number). */
export function lastPaidNumber(iou: Iou): number | undefined {
  const paid = [...(iou.interest?.paidPayments ?? [])];
  paid.sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number);
  return paid.at(-1)?.number;
}

/**
 * Apply a plan from the edit form to an IOU. Payments already marked paid stay
 * paid when they still exist. An IOU that was already settled with no plan has
 * every payment marked paid on its paid date, so adding a plan doesn't reopen it.
 * Removing the plan keeps the IOU's paid status as it was.
 */
export function applyPlan(iou: Iou, plan: Omit<InterestPlan, "paidPayments"> | undefined): Iou {
  if (!plan) {
    const { interest: _removed, ...rest } = iou;
    return rest;
  }
  let paidPayments: PaidPayment[];
  if (iou.interest) {
    paidPayments = (iou.interest.paidPayments ?? []).filter((p) => p.number <= plan.months);
  } else if (iou.paid) {
    const date = iou.paidDate ?? iou.date;
    paidPayments = Array.from({ length: plan.months }, (_, i) => ({ number: i + 1, date }));
  } else {
    paidPayments = [];
  }
  return withPaidStatus({ ...iou, interest: { ...plan, paidPayments } });
}

/**
 * Set or clear a different repayment amount. Dropped when the IOU has a plan
 * (the plan decides what's paid back) or when it equals the amount.
 */
export function withRepayAmount(iou: Iou, repayAmount: number | undefined): Iou {
  const { repayAmount: _old, ...rest } = iou;
  return repayAmount !== undefined && !iou.interest && Math.round(repayAmount * 100) !== Math.round(iou.amount * 100) ? { ...rest, repayAmount } : rest;
}

/** Set or clear the note. A blank note removes the field. */
export function withDetails(iou: Iou, details: string | undefined): Iou {
  const { details: _old, ...rest } = iou;
  return details?.trim() ? { ...rest, details: details.trim() } : rest;
}

/** An IOU marked paid on `date`. With instalments, every unpaid payment is marked, so its paid status stays true to them. */
export function settleIou(iou: Iou, date: string): Iou {
  if (iou.paid) return iou;
  if (!iou.interest) return { ...iou, paid: true, paidDate: date };
  const done = new Set((iou.interest.paidPayments ?? []).map((p) => p.number));
  let next = iou;
  for (let n = 1; n <= iou.interest.months; n++) if (!done.has(n)) next = setPaymentPaid(next, n, true, date);
  return next;
}
