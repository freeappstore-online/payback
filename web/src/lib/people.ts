import { isIsoDate, isTime, isValidPlan } from "./repayments";
import { NOTE_MAX } from "../types/iou";
import type { InterestPlan, Iou, LegacyIou, PayBackData, Person, PersonProfile } from "../types/iou";

/** A name tidied for display: trimmed, with runs of spaces collapsed. */
export const cleanName = (name: string) => name.normalize("NFC").trim().replace(/\s+/g, " ");

/** Names match ignoring case and extra spaces: "Sam Lee", "sam lee " and "SAM  LEE" are one person. */
export const nameKey = (name: string) => cleanName(name).toLocaleLowerCase();

export const findByName = (people: readonly Person[], name: string) => {
  const key = nameKey(name);
  return people.find((p) => nameKey(p.name) === key);
};

export const sortPeople = (people: readonly Person[]) =>
  [...people].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

/** "Samantha Lee (Sam)" when there's a nickname. */
export const personLabel = (p: Person) => (p.nickname ? `${p.name} (${p.nickname})` : p.name);

export function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// ---- Shape checks -------------------------------------------------------------

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const optionalString = (v: unknown) => v === undefined || typeof v === "string";

const isPaidPayment = (v: unknown) => isObject(v) && typeof v.number === "number" && typeof v.date === "string";

/** A plan in range. `paidPayments` may be missing (older saves and backups). */
function isInterestPlan(v: unknown): v is InterestPlan {
  if (!isObject(v) || typeof v.annualRate !== "number" || typeof v.months !== "number" || typeof v.firstPaymentDate !== "string") return false;
  if (v.paidPayments !== undefined && !(Array.isArray(v.paidPayments) && v.paidPayments.every(isPaidPayment))) return false;
  return isValidPlan(v as unknown as InterestPlan);
}

/** The fields every IOU has, old or new. */
function hasIouFields(v: Record<string, unknown>) {
  return (
    typeof v.id === "string" &&
    typeof v.amount === "number" &&
    Number.isFinite(v.amount) &&
    typeof v.note === "string" &&
    typeof v.date === "string" &&
    (v.direction === "owesMe" || v.direction === "iOwe") &&
    typeof v.paid === "boolean" &&
    optionalString(v.paidDate) &&
    (v.interest === undefined || isInterestPlan(v.interest)) &&
    // A reminder is a real date, and only on an IOU without a plan.
    (v.remindOn === undefined || (typeof v.remindOn === "string" && isIsoDate(v.remindOn) && v.interest === undefined)) &&
    // A different repayment amount is more than 0, and only on an IOU without a plan.
    (v.repayAmount === undefined || (typeof v.repayAmount === "number" && Number.isFinite(v.repayAmount) && v.repayAmount > 0 && v.interest === undefined)) &&
    (v.remindAt === undefined || (typeof v.remindAt === "string" && isTime(v.remindAt))) &&
    (v.details === undefined || (typeof v.details === "string" && v.details.length <= NOTE_MAX))
  );
}

export const isLegacyIou = (v: unknown): v is LegacyIou => isObject(v) && hasIouFields(v) && typeof v.person === "string";
export const isLegacyIouList = (v: unknown): v is LegacyIou[] => Array.isArray(v) && v.every(isLegacyIou);

const isIou = (v: unknown): v is Iou => isObject(v) && hasIouFields(v) && typeof v.personId === "string";

const isPerson = (v: unknown): v is Person =>
  isObject(v) &&
  typeof v.id === "string" &&
  typeof v.name === "string" &&
  cleanName(v.name) !== "" &&
  optionalString(v.nickname) &&
  optionalString(v.phone) &&
  optionalString(v.email) &&
  optionalString(v.note);

const allUnique = (values: string[]) => new Set(values).size === values.length;

/** Valid saved data: well-formed records, no repeated ids or names, and every IOU's person exists. */
export function isPayBackData(v: unknown): v is PayBackData {
  if (!isObject(v) || !Array.isArray(v.people) || !Array.isArray(v.ious)) return false;
  if (!v.people.every(isPerson) || !v.ious.every(isIou)) return false;
  const people = v.people as Person[];
  const ious = v.ious as Iou[];
  if (!allUnique(people.map((p) => p.id)) || !allUnique(people.map((p) => nameKey(p.name))) || !allUnique(ious.map((i) => i.id))) {
    return false;
  }
  const ids = new Set(people.map((p) => p.id));
  return ious.every((i) => ids.has(i.personId));
}

// ---- Changes (pure: they return new data and never touch storage) -----------------

/** Drop blank optional fields so "" and missing mean the same thing. */
export function tidyProfile(profile: PersonProfile): PersonProfile {
  const out: PersonProfile = { name: cleanName(profile.name) };
  for (const key of ["nickname", "phone", "email", "note"] as const) {
    const value = profile[key]?.trim();
    if (value) out[key] = value;
  }
  return out;
}

/**
 * Turn IOUs from before people were records into people + IOUs: one person per
 * name, matched ignoring case and extra spaces. Every IOU is kept. A blank name
 * becomes "Unknown", and a repeated IOU id gets a fresh one.
 */
export function fromLegacy(legacy: readonly LegacyIou[], makeId: () => string = newId): PayBackData {
  const people: Person[] = [];
  const byKey = new Map<string, Person>();
  const seenIds = new Set<string>();
  const ious = legacy.map(({ person, ...rest }) => {
    const name = cleanName(person) || "Unknown";
    let owner = byKey.get(nameKey(name));
    if (!owner) {
      owner = { id: makeId(), name };
      byKey.set(nameKey(name), owner);
      people.push(owner);
    }
    const id = seenIds.has(rest.id) ? makeId() : rest.id;
    seenIds.add(id);
    return { ...rest, id, personId: owner.id };
  });
  return { people, ious };
}

/** Who an IOU is with: someone already saved, or a new name. */
export type PersonChoice = { id: string } | { newName: string };

/**
 * The person id for a choice, adding a new person if needed. A new name that
 * matches someone already saved uses that person, so no duplicates appear.
 * Undefined when the chosen id no longer exists.
 */
export function resolvePerson(people: Person[], choice: PersonChoice): { people: Person[]; person: Person } | undefined {
  if ("id" in choice) {
    const person = people.find((p) => p.id === choice.id);
    return person && { people, person };
  }
  const existing = findByName(people, choice.newName);
  if (existing) return { people, person: existing };
  const person: Person = { id: newId(), name: cleanName(choice.newName) };
  return { people: [...people, person], person };
}

export type ProfileUpdate =
  | { status: "saved"; data: PayBackData; person: Person }
  | { status: "conflict"; other: Person }
  | { status: "missing" };

/**
 * Change a person's profile. A rename needs no IOU changes, because IOUs point
 * at the person's id. If the new name belongs to someone else, nothing changes
 * and that person is returned, so the user can choose to merge.
 */
export function updateProfile(data: PayBackData, id: string, profile: PersonProfile): ProfileUpdate {
  const current = data.people.find((p) => p.id === id);
  if (!current) return { status: "missing" };
  const tidy = tidyProfile(profile);
  const other = findByName(
    data.people.filter((p) => p.id !== id),
    tidy.name,
  );
  if (other) return { status: "conflict", other };
  const person: Person = { id, ...tidy };
  return { status: "saved", person, data: { ...data, people: data.people.map((p) => (p.id === id ? person : p)) } };
}

const joinNotes = (a?: string, b?: string) => (a && b && a !== b ? `${a}\n\n${b}` : a || b);

/**
 * Merge person `fromId` into `intoId`. All of `from`'s IOUs move across and
 * `from` is removed. `into` keeps its name and details; any detail it lacks is
 * taken from `from` (with `edits` applied); both notes are kept.
 */
export function mergePeople(
  data: PayBackData,
  fromId: string,
  intoId: string,
  edits?: PersonProfile,
): { data: PayBackData; person: Person } | undefined {
  const fromSaved = data.people.find((p) => p.id === fromId);
  const into = data.people.find((p) => p.id === intoId);
  if (!fromSaved || !into || fromId === intoId) return undefined;
  const from = edits ? { ...tidyProfile(edits), id: fromId } : fromSaved;
  const person: Person = {
    id: into.id,
    ...tidyProfile({
      name: into.name,
      nickname: into.nickname || from.nickname,
      phone: into.phone || from.phone,
      email: into.email || from.email,
      note: joinNotes(into.note, from.note),
    }),
  };
  return {
    person,
    data: {
      people: data.people.filter((p) => p.id !== fromId).map((p) => (p.id === intoId ? person : p)),
      ious: data.ious.map((i) => (i.personId === fromId ? { ...i, personId: intoId } : i)),
    },
  };
}

/** Remove a person and every IOU with them. Undefined if they're already gone. */
export function deletePerson(data: PayBackData, id: string): { data: PayBackData; removedIous: number } | undefined {
  if (!data.people.some((p) => p.id === id)) return undefined;
  const ious = data.ious.filter((i) => i.personId !== id);
  return { data: { people: data.people.filter((p) => p.id !== id), ious }, removedIous: data.ious.length - ious.length };
}

export interface MergeCounts {
  /** IOUs from the file that were new here. */
  added: number;
  /** IOUs from the file that were already here (kept as they are on this device). */
  kept: number;
  /** People from the file who weren't here yet, by id or by name. */
  peopleAdded: number;
}

/**
 * Add a backup's data to this device's. People match by id, then by name; an
 * IOU already here (same id) keeps this device's version.
 */
export function mergeData(current: PayBackData, incoming: PayBackData): { data: PayBackData; counts: MergeCounts } {
  const people = [...current.people];
  const idMap = new Map<string, string>();
  let peopleAdded = 0;
  for (const p of incoming.people) {
    const match = people.find((d) => d.id === p.id) ?? findByName(people, p.name);
    if (match) {
      idMap.set(p.id, match.id);
    } else {
      people.push(p);
      idMap.set(p.id, p.id);
      peopleAdded += 1;
    }
  }
  const known = new Set(current.ious.map((i) => i.id));
  const fresh: Iou[] = incoming.ious
    .filter((i) => !known.has(i.id))
    .map((i) => ({ ...i, personId: idMap.get(i.personId) ?? i.personId }));
  return {
    data: { people, ious: [...current.ious, ...fresh] },
    counts: { added: fresh.length, kept: incoming.ious.length - fresh.length, peopleAdded },
  };
}
