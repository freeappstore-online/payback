import { describe, expect, it } from "vitest";
import type { Iou } from "../types/iou";
import { PUSH_LIMIT, plannedReminders, reminderChanges, reminderId } from "./push";
import { dueAt } from "./reminders";
import { addDays, applyPlan, setPaymentPaid, settleIou } from "./repayments";

const people = [{ id: "p1", name: "Sam Lee" }];
const now = new Date(2026, 10, 28, 12, 0); // noon on Nov 28, local time
const iou = (extra: Partial<Iou> = {}): Iou => ({ id: "a", personId: "p1", amount: 2400, note: "Car", date: "2026-11-01", direction: "owesMe", paid: false, ...extra });
// 24 monthly payments from Nov 20 2026 (already past) at 6:30 PM.
const loan = applyPlan(iou({ remindAt: "18:30" }), { annualRate: 0, months: 24, firstPaymentDate: "2026-11-20" });

// 25 IOUs with a reminder on each of the next 25 days, at 9:00 AM.
const daily = Array.from({ length: 25 }, (_, i) => iou({ id: `d${i}`, remindOn: addDays("2026-11-29", i) }));

describe("which reminders get scheduled", () => {
  it("are future due dates only, at the IOU's time, soonest first, capped at 20", () => {
    const planned = plannedReminders([...daily, iou({ id: "b", remindOn: "2026-11-28", remindAt: "18:00" })], people, now);
    expect(planned).toHaveLength(PUSH_LIMIT);
    expect(planned[0].at).toEqual(dueAt("2026-11-28", "18:00")); // tonight's comes first
    expect(planned[1].at).toEqual(dueAt("2026-11-29", "09:00"));
    expect(planned.at(-1)?.at).toEqual(dueAt(addDays("2026-11-29", 18), "09:00"));
  });

  it("top up as things are paid: paying one brings in the 21st", () => {
    const before = plannedReminders(daily, people, now).map((p) => p.id);
    const after = plannedReminders([{ ...daily[0], paid: true, paidDate: "2026-11-28" }, ...daily.slice(1)], people, now).map((p) => p.id);
    const id = (i: number) => reminderId({ iouId: `d${i}`, kind: "reminder" });
    expect(before).toHaveLength(20);
    expect(before).not.toContain(id(20));
    expect(after).toHaveLength(20);
    expect(after).not.toContain(id(0));
    expect(after).toContain(id(20));
  });

  it("use a plan's payment times, skipping payments already made or past", () => {
    const planned = plannedReminders([setPaymentPaid(loan, 2, true, "2026-11-28")], people, now);
    expect(planned[0].at).toEqual(dueAt("2027-01-20", "18:30")); // payment 1 is past, payment 2 is paid
  });

  it("leave out paid IOUs, reminders that have passed, and dates over a year ahead (fas.push's limit)", () => {
    expect(plannedReminders([iou({ remindOn: "2026-11-28", remindAt: "11:00" })], people, now)).toEqual([]);
    expect(plannedReminders([iou({ remindOn: "2026-12-01", paid: true, paidDate: "2026-11-02" })], people, now)).toEqual([]);
    expect(plannedReminders([iou({ remindOn: "2027-12-01" })], people, now)).toEqual([]);
    expect(plannedReminders([loan], people, now)).toHaveLength(12); // Dec 2026 to Nov 2027
  });
});

describe("reminder ids", () => {
  it("are stable, valid for fas.push, and say nothing about the person, amount or note", () => {
    const id = reminderId({ iouId: "7f3c1d2e-0a9b-4c8d-9e7f-123456789abc", kind: "payment", number: 12 });
    expect(id).toBe(reminderId({ iouId: "7f3c1d2e-0a9b-4c8d-9e7f-123456789abc", kind: "payment", number: 12 }));
    expect(id).toMatch(/^pb-[a-z0-9]+-12$/);
    expect(id.length).toBeLessThanOrEqual(64);
    expect(reminderId({ iouId: "x", kind: "reminder" })).toMatch(/^pb-[a-z0-9]+-r$/);
    for (const p of plannedReminders([loan], people, now)) expect(p.id).not.toMatch(/sam|car|2400/i);
  });
});

describe("syncing with what's scheduled", () => {
  const at = (d: string) => dueAt(d, "09:00");
  it("cancels stale ones first, keeps unchanged ones, and never touches other apps' ids", () => {
    const planned = [
      { id: "pb-keep-1", at: at("2026-12-01") },
      { id: "pb-moved-2", at: at("2026-12-02") },
      { id: "pb-new-3", at: at("2026-12-03") },
    ];
    const scheduled = [
      { reminderId: "pb-keep-1", nextAt: at("2026-12-01") },
      { reminderId: "pb-moved-2", nextAt: at("2026-12-09") },
      { reminderId: "pb-gone-4", nextAt: at("2026-12-04") },
      { reminderId: "other-app", nextAt: at("2026-12-05") },
    ];
    expect(reminderChanges(scheduled, planned)).toEqual({
      cancel: ["pb-moved-2", "pb-gone-4"],
      schedule: [planned[1], planned[2]],
    });
  });

  it("does nothing when everything already matches", () => {
    const planned = [{ id: "pb-a-1", at: at("2026-12-01") }];
    expect(reminderChanges([{ reminderId: "pb-a-1", nextAt: at("2026-12-01") }], planned)).toEqual({ cancel: [], schedule: [] });
  });
});

// Issue #917: phone reminders use the same due dates, so the first instalment is scheduled too.
describe("instalment plans and phone reminders", () => {
  const noon = new Date(2026, 11, 10, 12, 0);
  const plan = (first: string) => applyPlan(iou({ amount: 300, remindAt: "18:30" }), { annualRate: 0, months: 3, firstPaymentDate: first });

  it("schedule the first instalment at the IOU's time", () => {
    expect(plannedReminders([plan("2026-12-13")], people, noon).map((r) => r.at)).toEqual([
      dueAt("2026-12-13", "18:30"),
      dueAt("2027-01-13", "18:30"),
      dueAt("2027-02-13", "18:30"),
    ]);
  });

  it("skip an instalment whose time has passed (a reminder can't be sent in the past), keeping the rest", () => {
    expect(plannedReminders([plan("2026-12-09")], people, noon).map((r) => r.at)).toEqual([dueAt("2027-01-09", "18:30"), dueAt("2027-02-09", "18:30")]);
  });

  it("move on to the next instalment once one is paid, and stop when all are", () => {
    const first = plan("2026-12-13");
    expect(plannedReminders([setPaymentPaid(first, 1, true, "2026-12-10")], people, noon)[0].at).toEqual(dueAt("2027-01-13", "18:30"));
    expect(plannedReminders([settleIou(first, "2026-12-10")], people, noon)).toEqual([]);
  });
});
