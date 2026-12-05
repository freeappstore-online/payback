import { describe, expect, it } from "vitest";
import type { Iou } from "../types/iou";
import { buildIcs, escapeText, eventTitle, foldLine, icsFilename, utcStamp } from "./calendar";
import { isPayBackData } from "./people";
import { dueByPerson, dueDates, withReminder } from "./reminders";
import { addDays, setPaymentPaid } from "./repayments";

const today = "2026-11-26";
// Noon on Nov 26, local time.
const now = new Date(2026, 10, 26, 12, 0);
const people = [
  { id: "p1", name: "Sam Lee" },
  { id: "p2", name: "Alex" },
];
const plain = (id: string, remindOn?: string, extra: Partial<Iou> = {}): Iou => ({
  id,
  personId: "p1",
  amount: 50,
  note: "Tickets",
  date: "2026-11-01",
  direction: "owesMe",
  paid: false,
  ...(remindOn ? { remindOn } : {}),
  ...extra,
});
// $300 at 0% over 3 months: payments due Nov 20 (overdue), Dec 20, Jan 20.
const loan: Iou = { ...plain("loan"), personId: "p2", amount: 300, note: "Car", direction: "iOwe", interest: { annualRate: 0, months: 3, firstPaymentDate: "2026-11-20" } };

describe("dates still due on an IOU", () => {
  it("are each unpaid payment, or a plain IOU's reminder, with what's owed and who it's with", () => {
    expect(dueDates(loan, "Alex").map((i) => [i.date, i.number])).toEqual([
      ["2026-11-20", 1],
      ["2026-12-20", 2],
      ["2027-01-20", 3],
    ]);
    expect(dueDates(loan, "Alex")[0]).toMatchObject({ kind: "payment", number: 1, of: 3, cents: 10000, personName: "Alex", direction: "iOwe" });
    expect(dueDates(plain("c", "2026-11-26"), "Sam Lee")).toEqual([
      expect.objectContaining({ kind: "reminder", date: "2026-11-26", cents: 5000, personName: "Sam Lee", label: "Tickets" }),
    ]);
  });

  it("leave out paid payments, paid IOUs and IOUs with no reminder", () => {
    expect(dueDates(setPaymentPaid(loan, 1, true, today), "Alex").map((i) => i.number)).toEqual([2, 3]);
    expect(dueDates(plain("a"), "Sam Lee")).toEqual([]);
    expect(dueDates(plain("b", "2026-11-27", { paid: true, paidDate: today }), "Sam Lee")).toEqual([]);
  });

  it("count every overdue payment, so the person shows as Overdue on Home", () => {
    const late = { ...loan, interest: { ...loan.interest!, firstPaymentDate: "2026-09-01" } };
    expect(dueDates(late, "Alex").map((i) => i.number)).toEqual([1, 2, 3]);
    expect(dueByPerson([late], now).get("p2")?.state).toBe("overdue");
    expect(dueByPerson([plain("a", "2027-01-01")], now).get("p1")?.state).toBeUndefined();
  });
});

describe("reminders on IOUs", () => {
  it("are dropped when an IOU has a plan, and a blank date removes the field", () => {
    expect(withReminder(plain("a"), "2026-12-01").remindOn).toBe("2026-12-01");
    expect(withReminder(loan, "2026-12-01")).not.toHaveProperty("remindOn");
    expect(withReminder(plain("a", "2026-12-01"), undefined)).not.toHaveProperty("remindOn");
    expect(dueDates(loan, "Alex")).toHaveLength(3);
  });

  it("must be a real date, and never sit on an IOU with a plan, in saved data", () => {
    const data = (iou: Iou) => ({ people, ious: [iou] });
    expect(isPayBackData(data(plain("a", "2026-12-01")))).toBe(true);
    expect(isPayBackData(data(plain("a", "2026-02-30")))).toBe(false);
    expect(isPayBackData(data({ ...loan, remindOn: "2026-12-01" }))).toBe(false);
  });

  it("adds days across months and years", () => {
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("calendar files", () => {
  const now = new Date(Date.UTC(2026, 10, 26, 8, 15, 0));

  it("have one 30-minute event per unpaid payment at the reminder time, with stable ids, CRLF lines and an alert at the start", () => {
    const ics = buildIcs(dueDates(setPaymentPaid(loan, 1, true, today), "Alex"), now);
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("UID:loan-payment-2@payback.freeappstore.online");
    // 9:00 AM local (the default) on Dec 20, written in UTC; 30 minutes long.
    expect(ics).toContain(`DTSTART:${utcStamp(new Date(2026, 11, 20, 9, 0))}\r\nDTEND:${utcStamp(new Date(2026, 11, 20, 9, 30))}`);
    expect(ics).toContain(`DTSTART:${utcStamp(new Date(2027, 0, 20, 9, 0))}`);
    expect(ics).not.toContain("VALUE=DATE");
    expect(ics).toContain("SUMMARY:Pay Alex $100.00 (payment 2 of 3)");
    expect(ics).toContain("TRIGGER;RELATED=START:PT0M");
    expect(ics.split("\r\n").every((line) => !line.includes("\n"))).toBe(true);
  });

  it("have one event for a plain IOU's reminder", () => {
    const ics = buildIcs(dueDates(plain("a", "2026-12-03"), "Sam Lee"), now);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain("UID:a-reminder@payback.freeappstore.online");
    expect(ics).toContain("SUMMARY:Reminder: Sam Lee owes you $50.00");
  });

  it("escape special characters and fold long lines without splitting characters", () => {
    expect(escapeText("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
    const long = `SUMMARY:${"é".repeat(60)}`;
    const folded = foldLine(long).split("\r\n");
    expect(folded.length).toBeGreaterThan(1);
    expect(folded.every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(folded.map((l, i) => (i ? l.slice(1) : l)).join("")).toBe(long);
    expect(eventTitle({ ...dueDates(plain("a", "2026-12-03"), "Sam, Jr.")[0] })).toBe("Reminder: Sam, Jr. owes you $50.00");
  });

  it("get a safe file name", () => {
    expect(icsFilename("Café & concert tickets!")).toBe("payback-cafe-concert-tickets.ics");
    expect(icsFilename("💸")).toBe("payback-iou.ics");
  });
});
