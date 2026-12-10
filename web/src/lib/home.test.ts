import { describe, expect, it } from "vitest";
import type { Iou } from "../types/iou";
import { balancesByPerson, lastSettledByPerson, nameMatches, sortBySettled, sortPeopleBy } from "./balances";
import { dueByPerson } from "./reminders";
import { applyPlan, setPaymentPaid, settleIou } from "./repayments";

const now = new Date(2026, 11, 5, 12, 0); // noon on Dec 5, local time
const iou = (id: string, personId: string, extra: Partial<Iou> = {}): Iou => ({
  id, personId, amount: 10, note: "", date: "2026-11-01", direction: "owesMe", paid: false, ...extra,
});

describe("each person's due state", () => {
  it("is overdue once a reminder's date and time have passed", () => {
    expect(dueByPerson([iou("a", "p1", { remindOn: "2026-12-05", remindAt: "11:59" })], now).get("p1")?.state).toBe("overdue");
    expect(dueByPerson([iou("a", "p1", { remindOn: "2026-12-05", remindAt: "12:00" })], now).get("p1")?.state).toBe("soon");
  });

  it("is due soon only within 7 × 24 hours from now: exactly 7 days is in, a minute later is out", () => {
    expect(dueByPerson([iou("a", "p1", { remindOn: "2026-12-12", remindAt: "12:00" })], now).get("p1")?.state).toBe("soon");
    expect(dueByPerson([iou("a", "p1", { remindOn: "2026-12-12", remindAt: "12:01" })], now).get("p1")?.state).toBeUndefined();
    // Later the same calendar day 7 is NOT within 7 days.
    expect(dueByPerson([iou("a", "p1", { remindOn: "2026-12-12", remindAt: "18:00" })], now).get("p1")?.state).toBeUndefined();
  });

  it("uses unpaid instalment dates at the IOU's time, and overdue wins over due soon", () => {
    const plan = applyPlan(iou("a", "p1", { amount: 300, remindAt: "09:00" }), { annualRate: 0, months: 3, firstPaymentDate: "2026-12-01" });
    expect(dueByPerson([plan], now).get("p1")?.state).toBe("overdue"); // Dec 1, 9:00 AM unpaid
    const paidFirst = setPaymentPaid(plan, 1, true, "2026-12-02");
    expect(dueByPerson([paidFirst], now).get("p1")?.state).toBeUndefined(); // next is Jan 1
    expect(dueByPerson([paidFirst, iou("b", "p1", { remindOn: "2026-12-06" })], now).get("p1")?.state).toBe("soon");
    expect(dueByPerson([paidFirst, iou("b", "p1", { remindOn: "2026-12-04" })], now).get("p1")?.state).toBe("overdue");
  });

  it("ignores paid IOUs and IOUs with no dates", () => {
    expect(dueByPerson([iou("a", "p1", { remindOn: "2026-12-01", paid: true, paidDate: "2026-12-02" }), iou("b", "p1")], now).has("p1")).toBe(false);
  });
});

describe("sorting people", () => {
  const people = [{ id: "p1", name: "Cara" }, { id: "p2", name: "alex" }, { id: "p3", name: "Ben" }, { id: "p4", name: "Dee" }];
  const ious = [
    iou("a", "p1", { amount: 5 }),
    iou("b", "p2", { amount: 50, remindOn: "2026-12-20" }),
    iou("c", "p3", { amount: 20, remindOn: "2026-12-07" }),
    iou("d", "p4", { amount: 30, direction: "iOwe", remindOn: "2026-12-01" }),
  ];
  const balances = balancesByPerson(ious, people);
  const due = dueByPerson(ious, now);
  const order = (sort: "owed" | "name" | "urgent") => sortPeopleBy(balances, sort, due).map((p) => p.name);

  it("by most owed: biggest balance either way first", () => expect(order("owed")).toEqual(["alex", "Dee", "Ben", "Cara"]));
  it("by name: A to Z, ignoring case", () => expect(order("name")).toEqual(["alex", "Ben", "Cara", "Dee"]));
  it("by most urgent: overdue, then due soon, then later dates, then the rest", () => expect(order("urgent")).toEqual(["Dee", "Ben", "alex", "Cara"]));
});

describe("Settled up order", () => {
  const people = [{ id: "p1", name: "Cara" }, { id: "p2", name: "alex" }, { id: "p3", name: "Ben" }, { id: "p4", name: "Dee" }];
  const paid = (id: string, personId: string, paidDate: string) => iou(id, personId, { paid: true, paidDate });
  const ious = [
    paid("a", "p1", "2026-11-02"),
    paid("b", "p1", "2026-12-01"), // Cara's latest
    paid("c", "p2", "2026-11-20"),
    paid("d", "p3", "2026-12-04"),
    iou("e", "p3"), // Ben still has one open: open IOUs don't count as settled
  ];

  it("uses each person's latest paid date", () => {
    expect(Object.fromEntries(lastSettledByPerson(ious))).toEqual({ p1: "2026-12-01", p2: "2026-11-20", p3: "2026-12-04" });
  });

  it("puts the most recently settled first, and people never settled with last", () => {
    const order = sortBySettled(balancesByPerson(ious, people), lastSettledByPerson(ious)).map((p) => p.name);
    expect(order).toEqual(["Ben", "Cara", "alex", "Dee"]);
  });
});

describe("searching people by name", () => {
  it("matches any part of the name, ignoring case and extra spaces", () => {
    expect(nameMatches("Sam Lee", "sam")).toBe(true);
    expect(nameMatches("Sam Lee", "LEE")).toBe(true);
    expect(nameMatches("Sam Lee", "  sam   l ")).toBe(true);
    expect(nameMatches("Sam Lee", "")).toBe(true);
    expect(nameMatches("Sam Lee", "alex")).toBe(false);
  });
});

// Issue #917: IOUs "By instalments" must set the person's badge from every unpaid
// instalment, the first one included, at the IOU's reminder time.
describe("instalment plans and the person's badge", () => {
  const noon = new Date(2026, 11, 10, 12, 0); // noon on Dec 10
  const planned = (id: string, personId: string, firstPaymentDate: string, remindAt?: string) =>
    applyPlan(iou(id, personId, { amount: 300, ...(remindAt ? { remindAt } : {}) }), { annualRate: 0, months: 3, firstPaymentDate });

  it("is Due soon when the first instalment is in 3 days", () => {
    expect(dueByPerson([planned("a", "p1", "2026-12-13")], noon).get("p1")?.state).toBe("soon");
  });

  it("is Overdue when the first instalment was yesterday", () => {
    expect(dueByPerson([planned("a", "p1", "2026-12-09")], noon).get("p1")?.state).toBe("overdue");
  });

  it("uses the IOU's reminder time for each instalment", () => {
    expect(dueByPerson([planned("a", "p1", "2026-12-10", "08:00")], noon).get("p1")?.state).toBe("overdue");
    expect(dueByPerson([planned("a", "p1", "2026-12-10", "18:00")], noon).get("p1")?.state).toBe("soon");
  });

  it("is Due soon for a later instalment once the earlier ones are paid", () => {
    // Payments on Nov 15, Dec 15 and Jan 15.
    const plan = planned("a", "p1", "2026-11-15");
    expect(dueByPerson([plan], noon).get("p1")?.state).toBe("overdue"); // Nov 15 unpaid
    const firstPaid = setPaymentPaid(plan, 1, true, "2026-11-15");
    expect(dueByPerson([firstPaid], noon).get("p1")?.state).toBe("soon"); // Dec 15 is 5 days away
    expect(dueByPerson([setPaymentPaid(firstPaid, 2, true, "2026-12-10")], noon).get("p1")?.state).toBeUndefined(); // Jan 15
  });

  it("shows no badge once the plan is fully paid", () => {
    const paid = settleIou(planned("a", "p1", "2026-12-09"), "2026-12-10");
    expect(paid.paid).toBe(true);
    expect(dueByPerson([paid], noon).has("p1")).toBe(false);
  });

  it("puts overdue plans first in Most urgent, then the soonest", () => {
    const ious = [planned("a", "p1", "2026-12-13"), planned("b", "p2", "2026-12-09"), planned("c", "p3", "2026-12-11"), iou("d", "p4")];
    const people = [{ id: "p1", name: "Ann" }, { id: "p2", name: "Ben" }, { id: "p3", name: "Cy" }, { id: "p4", name: "Dee" }];
    const order = sortPeopleBy(balancesByPerson(ious, people), "urgent", dueByPerson(ious, noon)).map((p) => p.name);
    expect(order).toEqual(["Ben", "Cy", "Ann", "Dee"]);
  });
});
