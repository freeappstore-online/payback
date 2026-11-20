import { describe, expect, it } from "vitest";
import type { LegacyIou, PayBackData } from "../types/iou";
import { deletePerson, findByName, fromLegacy, isPayBackData, mergeData, mergePeople, resolvePerson, updateProfile } from "./people";

const base = { amount: 10, note: "", date: "2026-10-01", direction: "owesMe" as const, paid: false };
const legacy = (id: string, person: string): LegacyIou => ({ ...base, id, person });
const counter = () => {
  let n = 0;
  return () => `p${++n}`;
};

describe("fromLegacy", () => {
  it("makes one person per name, ignoring case and extra spaces, and keeps every IOU", () => {
    const data = fromLegacy([legacy("a", "Sam Lee"), legacy("b", " sam  lee "), legacy("c", "SAM LEE"), legacy("d", "Alex")], counter());
    expect(data.people).toEqual([
      { id: "p1", name: "Sam Lee" },
      { id: "p2", name: "Alex" },
    ]);
    expect(data.ious.map((i) => [i.id, i.personId])).toEqual([["a", "p1"], ["b", "p1"], ["c", "p1"], ["d", "p2"]]);
    expect(data.ious[0]).not.toHaveProperty("person");
    expect(isPayBackData(data)).toBe(true);
  });

  it("keeps IOUs with a blank name or a repeated id", () => {
    const data = fromLegacy([legacy("a", "  "), legacy("a", "Sam")], counter());
    expect(data.ious).toHaveLength(2);
    expect(new Set(data.ious.map((i) => i.id)).size).toBe(2);
    expect(data.people.map((p) => p.name)).toEqual(["Unknown", "Sam"]);
    expect(isPayBackData(data)).toBe(true);
  });
});

describe("isPayBackData", () => {
  const ok: PayBackData = { people: [{ id: "p1", name: "Sam" }], ious: [{ ...base, id: "a", personId: "p1" }] };
  it("accepts valid data and rejects broken links, duplicate names and duplicate ids", () => {
    expect(isPayBackData(ok)).toBe(true);
    expect(isPayBackData({ ...ok, ious: [{ ...base, id: "a", personId: "nobody" }] })).toBe(false);
    expect(isPayBackData({ ...ok, people: [...ok.people, { id: "p2", name: " SAM " }] })).toBe(false);
    expect(isPayBackData({ ...ok, ious: [...ok.ious, ...ok.ious] })).toBe(false);
    expect(isPayBackData({ people: [{ id: "p1", name: "  " }], ious: [] })).toBe(false);
  });
});

describe("resolvePerson", () => {
  const people = [{ id: "p1", name: "Sam Lee" }];
  it("reuses an existing person when a new name matches in a different case", () => {
    expect(resolvePerson(people, { newName: "  SAM   lee" })?.person.id).toBe("p1");
    expect(resolvePerson(people, { newName: "  SAM   lee" })?.people).toHaveLength(1);
  });
  it("adds a new person with a tidy name", () => {
    const r = resolvePerson(people, { newName: "  Alex   Kim " });
    expect(r?.person.name).toBe("Alex Kim");
    expect(r?.people).toHaveLength(2);
  });
  it("reports a chosen person that no longer exists", () => {
    expect(resolvePerson(people, { id: "gone" })).toBeUndefined();
  });
});

describe("updateProfile and mergePeople", () => {
  const data: PayBackData = {
    people: [
      { id: "p1", name: "Sam", phone: "555 0100", note: "Neighbour" },
      { id: "p2", name: "Samuel", email: "sam@example.com", note: "Work" },
    ],
    ious: [
      { ...base, id: "a", personId: "p1" },
      { ...base, id: "b", personId: "p2" },
      { ...base, id: "c", personId: "p2" },
    ],
  };

  it("renames without touching IOUs, and allows a case-only change", () => {
    const r = updateProfile(data, "p1", { name: "  sam  ", nickname: " " });
    expect(r.status).toBe("saved");
    if (r.status !== "saved") return;
    expect(r.person).toEqual({ id: "p1", name: "sam" });
    expect(r.data.ious).toBe(data.ious);
  });

  it("reports a name clash with someone else instead of saving", () => {
    expect(updateProfile(data, "p2", { name: "SAM" })).toEqual({ status: "conflict", other: data.people[0] });
  });

  it("merges: moves every IOU, keeps the target's details, fills gaps and keeps both notes", () => {
    const r = mergePeople(data, "p2", "p1");
    expect(r?.data.people).toEqual([{ id: "p1", name: "Sam", phone: "555 0100", email: "sam@example.com", note: "Neighbour\n\nWork" }]);
    expect(r?.data.ious.every((i) => i.personId === "p1")).toBe(true);
    expect(r?.data.ious).toHaveLength(3);
    expect(isPayBackData(r?.data)).toBe(true);
  });
});

describe("deletePerson", () => {
  const data: PayBackData = {
    people: [{ id: "p1", name: "Sam" }, { id: "p2", name: "Alex" }],
    ious: [{ ...base, id: "a", personId: "p1" }, { ...base, id: "b", personId: "p2" }, { ...base, id: "c", personId: "p1" }],
  };
  it("removes the person and only their IOUs", () => {
    const r = deletePerson(data, "p1");
    expect(r?.removedIous).toBe(2);
    expect(r?.data).toEqual({ people: [{ id: "p2", name: "Alex" }], ious: [{ ...base, id: "b", personId: "p2" }] });
    expect(isPayBackData(r?.data)).toBe(true);
  });
  it("reports a person who is already gone", () => {
    expect(deletePerson(data, "nobody")).toBeUndefined();
  });
});

describe("mergeData", () => {
  it("matches people by name, keeps this device's IOUs, and adds only new ones", () => {
    const device: PayBackData = { people: [{ id: "p1", name: "Sam" }], ious: [{ ...base, id: "a", personId: "p1", paid: true }] };
    const file: PayBackData = {
      people: [{ id: "x1", name: "sam" }, { id: "x2", name: "Alex" }],
      ious: [{ ...base, id: "a", personId: "x1" }, { ...base, id: "b", personId: "x1" }, { ...base, id: "c", personId: "x2" }],
    };
    const { data, counts } = mergeData(device, file);
    expect(counts).toEqual({ added: 2, kept: 1, peopleAdded: 1 });
    expect(data.people.map((p) => p.name)).toEqual(["Sam", "Alex"]);
    expect(data.ious.find((i) => i.id === "a")?.paid).toBe(true);
    expect(data.ious.find((i) => i.id === "b")?.personId).toBe("p1");
    expect(findByName(data.people, "ALEX")?.id).toBe("x2");
    expect(isPayBackData(data)).toBe(true);
  });
});
