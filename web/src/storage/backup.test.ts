import { describe, expect, it } from "vitest";
import { exportBackup } from "../../../fas-capabilities/backup";
import type { PayBackData } from "../types/iou";
import { inspectBackup } from "./backup";

const iou = { id: "a", personId: "p1", amount: 1000, note: "Car", date: "2026-11-01", direction: "owesMe" as const, paid: false };
const people = [{ id: "p1", name: "Sam" }];

/** The text of a backup file as PayBack (at `version`) would write it. */
async function file(data: unknown, version: number) {
  const envelope = await exportBackup({ appId: "payback", data, version });
  if (!envelope.ok) throw new Error(envelope.reason);
  return JSON.stringify(envelope.value);
}

describe("backups with interest plans", () => {
  it("keep the plan and its paid payments, and count only what is still owed", async () => {
    const data: PayBackData = {
      people,
      ious: [{ ...iou, interest: { annualRate: 12, months: 12, firstPaymentDate: "2026-12-01", paidPayments: [{ number: 1, date: "2026-12-01" }] } }],
    };
    const inspected = await inspectBackup(await file(data, 5));
    expect(inspected.ok && inspected.value.data).toEqual(data);
    expect(inspected.ok && inspected.value.totals.owedToMe).toBe(977.34);
  });

  it("still import from before payments could be marked (version 2, no paidPayments)", async () => {
    const data = { people, ious: [{ ...iou, interest: { annualRate: 0, months: 4, firstPaymentDate: "2026-12-01" } }] };
    const inspected = await inspectBackup(await file(data, 2));
    expect(inspected.ok).toBe(true);
    expect(inspected.ok && inspected.value.data).toEqual(data);
    expect(inspected.ok && inspected.value.oldFormat).toBe(false);
  });

  it("still import from before people were records (version 1)", async () => {
    const inspected = await inspectBackup(await file({ ious: [{ ...iou, personId: undefined, person: "Sam" }] }, 1));
    expect(inspected.ok && inspected.value.oldFormat).toBe(true);
    expect(inspected.ok && inspected.value.data.people.map((p) => p.name)).toEqual(["Sam"]);
  });

  it("keep a plain IOU's reminder date (version 4)", async () => {
    const data: PayBackData = { people, ious: [{ ...iou, remindOn: "2026-12-03" }] };
    const inspected = await inspectBackup(await file(data, 4));
    expect(inspected.ok && inspected.value.data).toEqual(data);
  });

  it("still import version 3 files, from before reminders", async () => {
    const data = { people, ious: [{ ...iou, interest: { annualRate: 12, months: 12, firstPaymentDate: "2026-12-01", paidPayments: [] } }] };
    const inspected = await inspectBackup(await file(data, 3));
    expect(inspected.ok && inspected.value.data).toEqual(data);
  });

  it("keep repayment amounts, notes and reminder times (version 5)", async () => {
    const data: PayBackData = {
      people,
      ious: [
        { ...iou, repayAmount: 1200, details: "Half by Christmas,\nthe rest in January.", remindOn: "2026-12-03", remindAt: "18:30" },
        { ...iou, id: "b", interest: { annualRate: 0, months: 2, firstPaymentDate: "2026-12-01" }, remindAt: "07:15" },
      ],
    };
    const inspected = await inspectBackup(await file(data, 5));
    expect(inspected.ok && inspected.value.data).toEqual(data);
    expect(inspected.ok && inspected.value.totals.owedToMe).toBe(2200);
  });

  it("still import version 4 files, from before repayment amounts, notes and times", async () => {
    const data = { people, ious: [{ ...iou, remindOn: "2026-12-03" }] };
    const inspected = await inspectBackup(await file(data, 4));
    expect(inspected.ok && inspected.value.data).toEqual(data);
  });

  it("reject a reminder time that isn't HH:MM", async () => {
    const data = { people, ious: [{ ...iou, remindOn: "2026-12-03", remindAt: "6pm" }] };
    expect((await inspectBackup(await file(data, 5))).ok).toBe(false);
  });

  it("reject a plan outside the allowed ranges", async () => {
    const data = { people, ious: [{ ...iou, interest: { annualRate: 250, months: 12, firstPaymentDate: "2026-12-01" } }] };
    const inspected = await inspectBackup(await file(data, 3));
    expect(inspected.ok).toBe(false);
  });
});
