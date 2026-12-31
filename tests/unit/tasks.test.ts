import { expect, it } from "vitest";
import { pickPriority } from "@/lib/tasks";

const task = (id: number, done: boolean, isPriority = true) => ({ id, done, isPriority });

it("prefers an open priority over a finished one, wherever it is in the list", () => {
  expect(pickPriority([task(1, true), task(2, false)])?.id).toBe(2);
  expect(pickPriority([task(2, false), task(3, true)])?.id).toBe(2);
});
it("takes the newest when old data has several open", () => {
  expect(pickPriority([task(4, false), task(9, false), task(7, false)])?.id).toBe(9);
});
it("shows a finished priority when none is open", () => {
  expect(pickPriority([task(1, true), task(2, false, false)])?.id).toBe(1);
  expect(pickPriority([task(2, false, false)])).toBeUndefined();
});
