import { describe, expect, it } from "vitest";
import type { Iou } from "../types/iou";
import { balancesByPerson, signedAmount, signedOutstanding, totals } from "./balances";
import { buildIcs, googleCalendarUrl, nextDue, utcStamp } from "./calendar";
import { isPayBackData } from "./people";
import { dueAt, dueDates, dueLabel, isOverdue, upcoming, withRemindAt } from "./reminders";
import { applyPlan, outstandingCents, totalCents, withDetails, withRepayAmount } from "./repayments";

const people = [
  { id: "p1", name: "Sam" },
  { id: "p2", name: "Alex" },
];
const iou = (extra: Partial<Iou> = {}): Iou => ({ id: "a", personId: "p1", amount: 100, note: "Concert", date: "2026-11-01", direction: "owesMe", paid: false, ...extra });

describe("a different repayment amount", () => {
  it("is what's owed: totals, the person's balance and the signed amounts use it", () => {
    const lent = iou({ repayAmount: 120 });
    const borrowed = iou({ id: "b", personId: "p2", direction: "iOwe", amount: 50, repayAmount: 45 });
    expect(totalCents(lent)).toBe(12000);
    expect(outstandingCents(lent)).toBe(12000);
    expect(totals([lent, borrowed])).toEqual({ owedToMe: 120, iOwe: 45, net: 75 });
    expect(balancesByPerson([lent, borrowed], people).map((p) => [p.name, p.balance])).toEqual([
      ["Sam", 120],
      ["Alex", -45],
    ]);
    expect(signedAmount(lent)).toBe(120);
    expect(signedOutstanding(borrowed)).toBe(-45);
  });

  it("counts as nothing once paid, and Due soon shows it for a reminder", () => {
    expect(totals([iou({ repayAmount: 120, paid: true, paidDate: "2026-11-02" })]).owedToMe).toBe(0);
    expect(dueDates(iou({ repayAmount: 120, remindOn: "2026-12-01" }), "Sam")[0].cents).toBe(12000);
  });

  it("is dropped when it equals the amount, when cleared, or when the IOU has a plan", () => {
    expect(withRepayAmount(iou(), 120).repayAmount).toBe(120);
    expect(withRepayAmount(iou(), 100)).not.toHaveProperty("repayAmount");
    expect(withRepayAmount(iou({ repayAmount: 120 }), undefined)).not.toHaveProperty("repayAmount");
    const planned = applyPlan(iou({ repayAmount: 120 }), { annualRate: 0, months: 2, firstPaymentDate: "2026-12-01" });
    expect(withRepayAmount(planned, 120)).not.toHaveProperty("repayAmount");
  });

  it("must be more than 0 and never on an IOU with a plan, in saved data", () => {
    const data = (i: Iou) => ({ people, ious: [i] });
    expect(isPayBackData(data(iou({ repayAmount: 120 })))).toBe(true);
    expect(isPayBackData(data(iou({ repayAmount: 0 })))).toBe(false);
    expect(isPayBackData(data(iou({ repayAmount: 120, interest: { annualRate: 0, months: 2, firstPaymentDate: "2026-12-01" } })))).toBe(false);
  });
});

describe("notes", () => {
  it("are trimmed, removed when blank, and limited to 500 characters in saved data", () => {
    expect(withDetails(iou(), "  Pay by Friday  ").details).toBe("Pay by Friday");
    expect(withDetails(iou({ details: "x" }), "   ")).not.toHaveProperty("details");
    expect(isPayBackData({ people, ious: [iou({ details: "a".repeat(500) })] })).toBe(true);
    expect(isPayBackData({ people, ious: [iou({ details: "a".repeat(501) })] })).toBe(false);
  });
});

describe("reminder times", () => {
  const now = new Date(2026, 10, 28, 12, 0); // noon on Nov 28, local time

  it("make something overdue only once the date and time have both passed", () => {
    expect(isOverdue("2026-11-28", "11:59", now)).toBe(true);
    expect(isOverdue("2026-11-28", "12:00", now)).toBe(false); // due this very minute: not yet overdue
    expect(isOverdue("2026-11-28", "18:30", now)).toBe(false);
    expect(isOverdue("2026-11-27", "23:59", now)).toBe(true);
    expect(isOverdue("2026-11-28", "12:00", new Date(2026, 10, 28, 12, 0, 1))).toBe(true);
  });

  it("default to 9:00 AM for IOUs saved without one", () => {
    expect(dueDates(iou({ remindOn: "2026-11-28" }), "Sam")[0].time).toBe("09:00");
    expect(dueDates(iou({ remindOn: "2026-11-28", remindAt: "18:30" }), "Sam")[0].time).toBe("18:30");
  });

  it("read as Today, Tomorrow, a weekday, or Overdue", () => {
    expect(dueLabel("2026-11-28", "18:30", now)).toBe("Today, 6:30 PM");
    expect(dueLabel("2026-11-28", "08:00", now)).toBe("Overdue · Today, 8:00 AM");
    expect(dueLabel("2026-11-29", "09:00", now)).toBe("Tomorrow, 9:00 AM");
    expect(dueLabel("2026-12-03", "09:00", now)).toBe("Thu, Dec 3, 9:00 AM");
    expect(dueLabel("2026-11-20", "09:00", now)).toBe("Overdue · Nov 20, 9:00 AM");
  });

  it("order Due soon by date and time", () => {
    const items = upcoming(
      [iou({ id: "late", remindOn: "2026-11-28", remindAt: "18:30" }), iou({ id: "early", remindOn: "2026-11-28", remindAt: "07:15" })],
      people,
      now,
    );
    expect(items.map((i) => i.iouId)).toEqual(["early", "late"]);
  });

  it("are kept only with a reminder date or a plan, and must be HH:MM in saved data", () => {
    expect(withRemindAt(iou({ remindOn: "2026-12-01" }), "18:30").remindAt).toBe("18:30");
    expect(withRemindAt(iou(), "18:30")).not.toHaveProperty("remindAt");
    expect(isPayBackData({ people, ious: [iou({ remindOn: "2026-12-01", remindAt: "18:30" })] })).toBe(true);
    expect(isPayBackData({ people, ious: [iou({ remindOn: "2026-12-01", remindAt: "6:30 PM" })] })).toBe(false);
    expect(isPayBackData({ people, ious: [iou({ remindOn: "2026-12-01", remindAt: "24:00" })] })).toBe(false);
  });
});

describe("calendar events", () => {
  const item = dueDates(iou({ remindOn: "2026-12-03", remindAt: "18:30", repayAmount: 120 }), "Sam")[0];

  it("are 30 minutes long at the reminder time, in UTC from the device's time zone, with an alert at the start", () => {
    const ics = buildIcs([item], new Date(Date.UTC(2026, 10, 28)));
    const start = dueAt("2026-12-03", "18:30");
    expect(ics).toContain(`DTSTART:${utcStamp(start)}\r\nDTEND:${utcStamp(new Date(start.getTime() + 30 * 60_000))}`);
    expect(utcStamp(start)).toMatch(/^\d{8}T\d{6}Z$/);
    expect(ics).toContain("SUMMARY:Reminder: Sam owes you $120.00");
    expect(ics).toContain("BEGIN:VALARM\r\nACTION:DISPLAY");
    expect(ics).toContain("TRIGGER;RELATED=START:PT0M");
    expect(ics).not.toContain("VALUE=DATE");
  });
});

describe("the Google Calendar link", () => {
  it("opens Google's create-event page with the title, time and details filled in", () => {
    const item = dueDates(iou({ remindOn: "2026-12-03", remindAt: "18:30" }), "Sam")[0];
    const url = new URL(googleCalendarUrl(item));
    const start = dueAt("2026-12-03", "18:30");
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("text")).toBe("Reminder: Sam owes you $100.00");
    expect(url.searchParams.get("dates")).toBe(`${utcStamp(start)}/${utcStamp(new Date(start.getTime() + 30 * 60_000))}`);
    expect(url.searchParams.get("details")).toBe("Concert\nFrom PayBack. Mark it paid in the app when it's done.");
  });

  it("uses the next date not yet overdue, or the earliest if all are overdue", () => {
    const plan = applyPlan(iou(), { annualRate: 0, months: 3, firstPaymentDate: "2026-11-20" });
    const items = dueDates(plan, "Sam");
    expect(nextDue(items, new Date(2026, 10, 28, 12))?.date).toBe("2026-12-20");
    expect(nextDue(items, new Date(2027, 5, 1))?.date).toBe("2026-11-20");
  });
});
