import type { RecordTransaction, StorageFailure, StorageResult } from "@freeappstore/sdk/persist";
import { openStore, withTransaction } from "../../../fas-capabilities/persistence";
import {
  deletePerson,
  fromLegacy,
  isLegacyIou,
  isLegacyIouList,
  isPayBackData,
  type MergeCounts,
  mergeData,
  mergePeople,
  newId,
  type PersonChoice,
  type ProfileUpdate,
  resolvePerson,
  updateProfile,
} from "../lib/people";
import { withRemindAt, withReminder } from "../lib/reminders";
import { applyPlan, setPaymentPaid, settleIou, withDetails, withRepayAmount } from "../lib/repayments";
import type { InterestPlan, Iou, LegacyIou, PayBackData, Person, PersonProfile } from "../types/iou";

/** People and IOUs live together in one IndexedDB record, on this device only. */
const NAMESPACE = "payback";
const STORE_VERSION = 1;
const DATA_KEY = "data";

/**
 * Older copies, read once to migrate and deliberately left in place as a safety
 * net. Only "Clear all data" removes them.
 * - IndexedDB record "ious": IOUs with typed names, before people were records.
 * - localStorage "payback:v1": the same list, from before IndexedDB.
 */
const V1_RECORD_KEY = "ious";
const LEGACY_KEY = "payback:v1";
const LEGACY_BROKEN_KEY = "payback:v1:broken";

/**
 * The readable IOUs from localStorage. Unreadable text or rows are skipped here
 * but stay untouched under the old key. Throws if localStorage is blocked, so a
 * failed read is never recorded as "nothing to migrate".
 */
function readLocalStorageIous(): LegacyIou[] {
  const raw = localStorage.getItem(LEGACY_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isLegacyIou) : [];
  } catch {
    return [];
  }
}

const unreadable = () => new DOMException("Saved data could not be read.", "DataError");

/**
 * The saved data. The first time, it is built from the newest older copy, in
 * the same transaction as the caller's change, so migration happens exactly once.
 */
async function readData(tx: RecordTransaction): Promise<PayBackData> {
  const stored = await tx.get(DATA_KEY);
  if (stored !== undefined) {
    // A DataError is reported as "corrupt". The stored record is left as it is.
    if (!isPayBackData(stored)) throw unreadable();
    return stored;
  }
  const v1 = await tx.get(V1_RECORD_KEY);
  if (v1 !== undefined && !isLegacyIouList(v1)) throw unreadable();
  const data = fromLegacy(v1 ?? readLocalStorageIous());
  await tx.put(DATA_KEY, data);
  return data;
}

/** Fired on window after saved data has changed, once the change has committed. */
export const DATA_CHANGED = "payback:data-changed";
const announceChange = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(DATA_CHANGED));
};

/** Run one all-or-nothing change. The result is ok only after it has committed. */
async function transact<T>(run: (tx: RecordTransaction) => Promise<T>): Promise<StorageResult<T>> {
  const opened = await openStore({ namespace: NAMESPACE, version: STORE_VERSION });
  if (!opened.ok) return opened;
  try {
    return await withTransaction(opened.value, "readwrite", run);
  } finally {
    opened.value.close();
  }
}

/**
 * Read, change and write the data in one transaction. `change` returns the new
 * data (or nothing, to write nothing) and the caller's result. Data that breaks
 * the rules is never written.
 */
async function update<T>(change: (data: PayBackData) => { next?: PayBackData; value: T }): Promise<StorageResult<T>> {
  let wrote = false;
  const result = await transact(async (tx) => {
    const { next, value } = change(await readData(tx));
    if (next) {
      if (!isPayBackData(next)) throw new DOMException("Refused to save inconsistent data.", "DataError");
      await tx.put(DATA_KEY, next);
      wrote = true;
    }
    return value;
  });
  if (result.ok && wrote) announceChange();
  return result;
}

/** A sentence for the user explaining why storage failed. */
export function storageProblem(reason: StorageFailure): string {
  if (reason === "quota") return "This device is out of storage space.";
  if (reason === "corrupt" || reason === "validation") return "Your saved data couldn't be read. It has not been changed.";
  return "Your browser may be blocking storage, or it isn't available right now.";
}

/** Read everything, moving older data across the first time. */
export function loadData(): Promise<StorageResult<PayBackData>> {
  return transact(readData);
}

/** What the IOU form produces: checked values, who the IOU is with, and any repayment plan. */
export interface IouFields extends Pick<Iou, "amount" | "note" | "date" | "direction" | "remindOn" | "remindAt" | "repayAmount" | "details"> {
  person: PersonChoice;
  /** Undefined for a plain IOU (or to remove a plan when editing). */
  interest?: Omit<InterestPlan, "paidPayments">;
}

/** An IOU with the form's optional parts applied: plan first, as it decides whether a reminder or repayment amount can stay. */
function applyOptional(
  base: Iou,
  { interest, remindOn, remindAt, repayAmount, details }: Pick<IouFields, "interest" | "remindOn" | "remindAt" | "repayAmount" | "details">,
): Iou {
  return withDetails(withRepayAmount(withRemindAt(withReminder(applyPlan(base, interest), remindOn), remindAt), repayAmount), details);
}

/** Save a new IOU, adding its person if new. Undefined if the chosen person no longer exists. */
export function addIou(fields: IouFields): Promise<StorageResult<{ iou: Iou; person: Person } | undefined>> {
  return update((data) => {
    const { person: choice, interest, remindOn, remindAt, repayAmount, details, ...rest } = fields;
    const resolved = resolvePerson(data.people, choice);
    if (!resolved) return { value: undefined };
    const iou = applyOptional({ ...rest, id: newId(), personId: resolved.person.id, paid: false }, { interest, remindOn, remindAt, repayAmount, details });
    return { next: { people: resolved.people, ious: [...data.ious, iou] }, value: { iou, person: resolved.person } };
  });
}

/**
 * Change an IOU's details, including who it's with and its plan (see applyPlan
 * for what happens to payments already paid). Undefined if the IOU or person is gone.
 */
export function editIou(id: string, fields: IouFields): Promise<StorageResult<Iou | undefined>> {
  return update((data) => {
    const current = data.ious.find((i) => i.id === id);
    const { person: choice, interest, remindOn, remindAt, repayAmount, details, ...rest } = fields;
    const resolved = current && resolvePerson(data.people, choice);
    if (!current || !resolved) return { value: undefined };
    const edited = applyOptional({ ...current, ...rest, personId: resolved.person.id }, { interest, remindOn, remindAt, repayAmount, details });
    return { next: { people: resolved.people, ious: data.ious.map((i) => (i.id === id ? edited : i)) }, value: edited };
  });
}

/**
 * Change paid status (or other fields that don't involve the person). Undefined if the id isn't found.
 * For an IOU with a plan, use markPayment instead: its paid status follows its payments.
 */
export function updateIou(id: string, changes: Partial<Omit<Iou, "id" | "personId">>): Promise<StorageResult<Iou | undefined>> {
  return update((data) => {
    const current = data.ious.find((i) => i.id === id);
    if (!current) return { value: undefined };
    const changed: Iou = { ...current, ...changes, id };
    return { next: { ...data, ious: data.ious.map((i) => (i.id === id ? changed : i)) }, value: changed };
  });
}

/**
 * Mark one monthly payment paid today, or undo it. The IOU becomes paid when
 * every payment is, and open again when one is undone. Undefined if the IOU,
 * its plan or that payment is gone.
 */
export function markPayment(id: string, number: number, paid: boolean, date: string): Promise<StorageResult<Iou | undefined>> {
  return update((data) => {
    const current = data.ious.find((i) => i.id === id);
    if (!current?.interest || number > current.interest.months) return { value: undefined };
    const changed = setPaymentPaid(current, number, paid, date);
    return { next: { ...data, ious: data.ious.map((i) => (i.id === id ? changed : i)) }, value: changed };
  });
}

/**
 * Mark every open IOU with this person paid on `date`, in one save. IOUs with
 * instalments get every unpaid payment marked, so they count as paid too.
 * The value is how many IOUs were settled (0 if there were none open).
 */
export function settleAll(personId: string, date: string): Promise<StorageResult<number>> {
  return update((data) => {
    let settled = 0;
    const ious = data.ious.map((iou) => {
      if (iou.personId !== personId || iou.paid) return iou;
      settled += 1;
      return settleIou(iou, date);
    });
    return settled ? { next: { ...data, ious }, value: settled } : { value: 0 };
  });
}

/** Remove one IOU. The value is false if the id isn't found. Its person stays. */
export function deleteIou(id: string): Promise<StorageResult<boolean>> {
  return update((data) => {
    if (!data.ious.some((i) => i.id === id)) return { value: false };
    return { next: { ...data, ious: data.ious.filter((i) => i.id !== id) }, value: true };
  });
}

export type PersonSave = Exclude<ProfileUpdate, { status: "saved" }> | { status: "saved"; person: Person };

/** Save a person's profile. A name that belongs to someone else saves nothing and reports a conflict. */
export function savePerson(id: string, profile: PersonProfile): Promise<StorageResult<PersonSave>> {
  return update<PersonSave>((data) => {
    const result = updateProfile(data, id, profile);
    if (result.status !== "saved") return { value: result };
    return { next: result.data, value: { status: "saved", person: result.person } };
  });
}

/** Merge one person into another (see mergePeople). Undefined if either is gone. */
export function mergePerson(fromId: string, intoId: string, edits?: PersonProfile): Promise<StorageResult<Person | undefined>> {
  return update((data) => {
    const merged = mergePeople(data, fromId, intoId, edits);
    return merged ? { next: merged.data, value: merged.person } : { value: undefined };
  });
}

/** Delete a person and every IOU with them. The value is how many IOUs went, or undefined if the person was already gone. */
export function removePerson(id: string): Promise<StorageResult<number | undefined>> {
  return update((data) => {
    const removed = deletePerson(data, id);
    return removed ? { next: removed.data, value: removed.removedIous } : { value: undefined };
  });
}

/** Replace everything with this data. */
export function replaceData(data: PayBackData): Promise<StorageResult<true>> {
  return update(() => ({ next: data, value: true as const }));
}

/** Add a backup's people and IOUs to this device's (see mergeData). */
export function mergeImport(incoming: PayBackData): Promise<StorageResult<MergeCounts>> {
  return update((data) => {
    const merged = mergeData(data, incoming);
    return { next: merged.counts.added + merged.counts.peopleAdded > 0 ? merged.data : undefined, value: merged.counts };
  });
}

/**
 * Delete every person and IOU, including the older copies. The data is emptied
 * rather than removed, so old data can't be migrated back in afterwards. This
 * doesn't read the data, so it also recovers from unreadable saved data.
 */
export async function clearAllData(): Promise<StorageResult<true>> {
  const cleared = await transact(async (tx) => {
    await tx.put(DATA_KEY, { people: [], ious: [] } satisfies PayBackData);
    await tx.delete(V1_RECORD_KEY);
    return true as const;
  });
  if (!cleared.ok) return cleared;
  announceChange();
  try {
    localStorage.removeItem(LEGACY_KEY);
    localStorage.removeItem(LEGACY_BROKEN_KEY);
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  return { ok: true, value: true };
}
