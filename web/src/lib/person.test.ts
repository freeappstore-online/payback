import { describe, expect, it } from "vitest";
import type { Iou } from "../types/iou";
import { personBalanceWording, totals } from "./balances";
import { applyPlan, outstandingCents, setPaymentPaid, settleIou } from "./repayments";

const iou = (id: string, extra: Partial<Iou> = {}): Iou => ({ id, personId: "p1", amount: 10, note: "", date: "2026-11-01", direction: "owesMe", paid: false, ...extra });

describe("a person's balance wording", () => {
  it("is one net figure when money goes both ways", () => {
    const both = [iou("a", { amount: 50 }), iou("b", { amount: 30, direction: "iOwe" })];
    expect(totals(both).net).toBe(20);
    expect(personBalanceWording(both, "Sam")).toEqual({ headline: "You're owed $20.00 overall", breakdown: "Sam owes you $50.00 · You owe Sam $30.00" });
    expect(personBalanceWording([iou("a", { amount: 10 }), iou("b", { amount: 25, direction: "iOwe" })], "Sam").headline).toBe("You owe $15.00 overall");
    expect(personBalanceWording([iou("a"), iou("b", { direction: "iOwe" })], "Sam").headline).toBe("You're even overall");
  });

  it("stays plain when money goes one way, and ignores paid IOUs", () => {
    expect(personBalanceWording([iou("a")], "Sam")).toEqual({ headline: "Sam owes you" });
    expect(personBalanceWording([iou("a", { direction: "iOwe" })], "Sam")).toEqual({ headline: "You owe Sam" });
    expect(personBalanceWording([iou("a"), iou("b", { direction: "iOwe", paid: true, paidDate: "2026-11-02" })], "Sam")).toEqual({ headline: "Sam owes you" });
    expect(personBalanceWording([iou("a", { paid: true, paidDate: "2026-11-02" })], "Sam")).toEqual({ headline: "All settled" });
  });
});

describe("settling an IOU (Settle all)", () => {
  it("marks a plain IOU paid on the date", () => {
    expect(settleIou(iou("a"), "2026-12-05")).toMatchObject({ paid: true, paidDate: "2026-12-05" });
  });

  it("marks every unpaid instalment paid, keeping ones already paid, so nothing is left owing", () => {
    const plan = setPaymentPaid(applyPlan(iou("a", { amount: 300 }), { annualRate: 0, months: 3, firstPaymentDate: "2026-12-01" }), 1, true, "2026-12-01");
    const settled = settleIou(plan, "2026-12-05");
    expect(settled.paid).toBe(true);
    expect(outstandingCents(settled)).toBe(0);
    expect(settled.interest?.paidPayments).toEqual([
      { number: 1, date: "2026-12-01" },
      { number: 2, date: "2026-12-05" },
      { number: 3, date: "2026-12-05" },
    ]);
  });

  it("leaves an IOU that's already paid as it is", () => {
    const paid = iou("a", { paid: true, paidDate: "2026-11-02" });
    expect(settleIou(paid, "2026-12-05")).toBe(paid);
  });
});
