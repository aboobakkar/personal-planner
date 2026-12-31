import { expect, it } from "vitest";
import { compareBackup, parseReceipt, type Receipt } from "@/scripts/backup";

const now = Date.parse("2027-01-10T12:00:00Z");
const receipt: Receipt = { sha256: "abc", dumpedAt: "2027-01-10T08:00:00Z", counts: { tasks: 5, habits: 4, events: 0 }, migrations: ["a", "b"] };
const live = { counts: { tasks: 5, habits: 4, events: 0 }, migrations: ["a", "b"] };

it("accepts a fresh dump of the same database and lists what changed since", () => {
  expect(compareBackup(receipt, "abc", live, now)).toEqual([]);
  expect(compareBackup(receipt, "abc", { ...live, counts: { ...live.counts, tasks: 6 } }, now)).toEqual(["tasks: 5 in the dump, 6 now"]);
});

it("rejects a dump that could not bring the database back", () => {
  expect(() => compareBackup(receipt, "abd", live, now)).toThrow("changed since");
  expect(() => compareBackup({ ...receipt, dumpedAt: "2027-01-09T11:00:00Z" }, "abc", live, now)).toThrow("24 hours");
  expect(() => compareBackup({ ...receipt, dumpedAt: "2027-01-11T11:00:00Z" }, "abc", live, now)).toThrow("24 hours");
  expect(() => compareBackup(receipt, "abc", { ...live, migrations: ["a"] }, now)).toThrow("history");
  expect(() => compareBackup(receipt, "abc", { ...live, counts: { ...live.counts, goals: 0 } }, now)).toThrow("goals");
  expect(() => compareBackup(receipt, "abc", { ...live, counts: { ...live.counts, events: 1 } }, now)).toThrow("events");
});

it("treats a damaged receipt as no receipt", () => {
  expect(parseReceipt(JSON.stringify(receipt))).toEqual(receipt);
  for (const text of ["", "null", "{}", JSON.stringify({ ...receipt, dumpedAt: "soon" }), JSON.stringify({ ...receipt, counts: { tasks: "5" } })]) {
    expect(() => parseReceipt(text), text).toThrow();
  }
});
