import { describe, expect, it } from "vitest";
import type { Iou, PayBackData } from "../types/iou";
import { totals } from "./balances";
import { isPayBackData } from "./people";
import { addMonths, applyPlan, buildSchedule, checkPlan, exactMonthlyPayment, outstandingCents, planSummary, setPaymentPaid } from "./repayments";

const plan = (annualRate: number, months: number, firstPaymentDate = "2026-12-01") => ({ annualRate, months, firstPaymentDate });
const amounts = (amount: number, annualRate: number, months: number) => buildSchedule(amount, plan(annualRate, months)).payments.map((p) => p.cents / 100);
const sum = (cents: number[]) => cents.reduce((a, b) => a + b, 0);

describe("the loan formula", () => {
  it("matches P·r / (1 − (1 + r)^−n) with r = annual rate / 12 / 100", () => {
    // $1,000 at 12% a year: r = 1% a month.
    expect(exactMonthlyPayment(1000, 12, 12)).toBeCloseTo(88.848789, 5);
    expect(exactMonthlyPayment(5000, 6, 36)).toBeCloseTo(152.109689, 5);
  });

  it("works out a loan with interest, with the last payment taking up the rounding", () => {
    const summary = planSummary(1000, plan(12, 12));
    expect(summary).toEqual({ monthly: 88.85, lastPayment: 88.84, totalInterest: 66.19, total: 1066.19 });
    const payments = amounts(1000, 12, 12);
    expect(payments.slice(0, 11).every((a) => a === 88.85)).toBe(true);
    expect(payments[11]).toBe(88.84);
  });

  it("splits the amount evenly at 0% and adds no interest", () => {
    expect(amounts(1200, 0, 12).every((a) => a === 100)).toBe(true);
    expect(planSummary(1200, plan(0, 12))).toEqual({ monthly: 100, lastPayment: undefined, totalInterest: 0, total: 1200 });
  });

  it("makes a 1-month loan a single payment of the amount plus one month's interest", () => {
    expect(amounts(1000, 12, 1)).toEqual([1010]);
    expect(amounts(250, 0, 1)).toEqual([250]);
    expect(buildSchedule(1000, plan(12, 1)).interestCents).toBe(1000);
  });

  it("rounds to cents and makes the payments add up to exactly the total", () => {
    // $100 over 3 months at 0%: 33.33 + 33.33 + 33.34.
    expect(amounts(100, 0, 3)).toEqual([33.33, 33.33, 33.34]);
    // $10 over 7 months: 1.43 × 6 rounds up, so the last payment is a little smaller.
    expect(amounts(10, 0, 7)).toEqual([1.43, 1.43, 1.43, 1.43, 1.43, 1.43, 1.42]);
    for (const [amount, rate, months] of [
      [1000, 12, 12],
      [999.99, 7.5, 36],
      [0.37, 3, 30],
      [3.5, 0, 200],
      [123456.78, 99.9, 360],
    ]) {
      const { payments, totalCents } = buildSchedule(amount, plan(rate, months));
      expect(sum(payments.map((p) => p.cents))).toBe(totalCents);
      expect(payments.every((p) => Number.isInteger(p.cents) && p.cents > 0)).toBe(true);
    }
  });
});

describe("due dates", () => {
  it("are a month apart, keeping the day where the month has it", () => {
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2027-01-31", 2)).toBe("2027-03-31");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(buildSchedule(30, plan(0, 3, "2026-11-30")).payments.map((p) => p.dueDate)).toEqual(["2026-11-30", "2026-12-30", "2027-01-30"]);
  });
});

describe("checkPlan", () => {
  const ok = { rate: "5", months: "12", firstPayment: "2026-12-01" };
  it("accepts the edges of each range", () => {
    expect(checkPlan({ ...ok, rate: "0", months: "1" }).plan).toEqual(plan(0, 1));
    expect(checkPlan({ ...ok, rate: "100", months: "360" }).plan).toEqual(plan(100, 360));
    expect(checkPlan({ ...ok, rate: "4,5" }).plan?.annualRate).toBe(4.5);
  });
  it("blocks a rate outside 0–100, months outside 1–360 or not whole, and impossible dates", () => {
    expect(checkPlan({ ...ok, rate: "-1" }).errors.rate).toMatch(/0 to 100/);
    expect(checkPlan({ ...ok, rate: "100.01" }).errors.rate).toMatch(/0 to 100/);
    expect(checkPlan({ ...ok, rate: "abc" }).errors.rate).toBeDefined();
    expect(checkPlan({ ...ok, months: "0" }).errors.months).toMatch(/1 to 360/);
    expect(checkPlan({ ...ok, months: "361" }).errors.months).toMatch(/1 to 360/);
    expect(checkPlan({ ...ok, months: "2.5" }).errors.months).toMatch(/whole number/);
    expect(checkPlan({ ...ok, firstPayment: "" }).errors.firstPayment).toBeDefined();
    expect(checkPlan({ ...ok, firstPayment: "2027-02-30" }).errors.firstPayment).toMatch(/real date/);
    expect(checkPlan({ ...ok, months: "0" }).plan).toBeUndefined();
  });
});

describe("paying an IOU's plan", () => {
  const iou: Iou = { id: "a", personId: "p1", amount: 100, note: "", date: "2026-11-01", direction: "owesMe", paid: false, interest: plan(0, 3) };

  it("takes each payment off what is owed, and marks the IOU paid only after the last one", () => {
    let current = setPaymentPaid(iou, 2, true, "2026-11-20");
    expect(outstandingCents(current)).toBe(3333 + 3334);
    expect(current.paid).toBe(false);
    current = setPaymentPaid(setPaymentPaid(current, 1, true, "2026-11-21"), 3, true, "2026-11-22");
    expect(current.paid).toBe(true);
    expect(current.paidDate).toBe("2026-11-22");
    expect(outstandingCents(current)).toBe(0);
    current = setPaymentPaid(current, 3, false, "2026-11-23");
    expect(current.paid).toBe(false);
    expect(current.paidDate).toBeUndefined();
    expect(outstandingCents(current)).toBe(3334);
  });

  it("counts what is still owed in the person's totals", () => {
    // $1,066.19 to repay, less the first payment of $88.85.
    const paidOne = setPaymentPaid({ ...iou, amount: 1000, interest: plan(12, 12) }, 1, true, "2026-12-01");
    expect(totals([paidOne]).owedToMe).toBe(977.34);
    expect(totals([{ ...iou, direction: "iOwe" }]).iOwe).toBe(100);
  });

  it("keeps payments still in a changed plan, and doesn't reopen an IOU settled before it had a plan", () => {
    const paidTwo = setPaymentPaid(setPaymentPaid(iou, 1, true, "2026-11-20"), 3, true, "2026-11-21");
    expect(applyPlan(paidTwo, plan(0, 2)).interest?.paidPayments).toEqual([{ number: 1, date: "2026-11-20" }]);
    const settled = applyPlan({ ...iou, interest: undefined, paid: true, paidDate: "2026-11-05" }, plan(5, 4));
    expect(settled.paid).toBe(true);
    expect(settled.interest?.paidPayments).toHaveLength(4);
    expect(applyPlan(paidTwo, undefined)).not.toHaveProperty("interest");
  });
});

describe("saved data and backups with plans", () => {
  const data = (interest: unknown): unknown => ({
    people: [{ id: "p1", name: "Sam" }],
    ious: [{ id: "a", personId: "p1", amount: 100, note: "", date: "2026-11-01", direction: "owesMe", paid: false, interest }],
  });
  it("accepts plans with or without paid payments (older backups have none)", () => {
    expect(isPayBackData(data(plan(5, 12)))).toBe(true);
    expect(isPayBackData(data({ ...plan(5, 12), paidPayments: [{ number: 1, date: "2026-12-01" }] }))).toBe(true);
    expect(isPayBackData(data(undefined) as PayBackData)).toBe(true);
  });
  it("rejects plans out of range or with impossible paid payments", () => {
    expect(isPayBackData(data(plan(101, 12)))).toBe(false);
    expect(isPayBackData(data(plan(5, 0)))).toBe(false);
    expect(isPayBackData(data(plan(5, 12, "2026-13-01")))).toBe(false);
    expect(isPayBackData(data({ ...plan(5, 2), paidPayments: [{ number: 3, date: "2026-12-01" }] }))).toBe(false);
    expect(
      isPayBackData(data({ ...plan(5, 2), paidPayments: [{ number: 1, date: "2026-12-01" }, { number: 1, date: "2026-12-02" }] })),
    ).toBe(false);
  });
});
