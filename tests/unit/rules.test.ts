import { describe, expect, it } from "vitest";
import { level, longestStreak, streak } from "@/lib/game";
import { goalProgress } from "@/lib/goals";
import { parseField } from "@/lib/parse";

describe("levels and streaks", () => {
  it("starts a level every 100 points", () => {
    expect(level(0)).toMatchObject({ number: 1, toNext: 100 });
    expect(level(99)).toMatchObject({ number: 1, toNext: 1 });
    expect(level(100)).toMatchObject({ number: 2, toNext: 100 });
  });
  it("keeps the streak alive until today is over", () => {
    const days = ["2026-12-30", "2026-12-31", "2027-01-01"];
    expect(streak(days, "2027-01-01")).toBe(3);
    expect(streak(days, "2027-01-02")).toBe(3);
    expect(streak(days, "2027-01-03")).toBe(0);
  });
  it("finds the longest run across a leap day", () => {
    expect(longestStreak(["2028-02-28", "2028-02-29", "2028-03-01", "2028-03-05"])).toBe(3);
  });
});

describe("goal progress", () => {
  it("comes from sub-tasks when there are any", () => {
    expect(goalProgress([{ isDone: true }, { isDone: false }], true)).toMatchObject({ percent: 50, complete: false });
    expect(goalProgress([], true)).toMatchObject({ percent: 100, complete: true });
  });
  it("does not round up to complete", () => {
    const almost = Array.from({ length: 200 }, (_, i) => ({ isDone: i > 0 }));
    expect(goalProgress(almost, false).complete).toBe(false);
  });
});

describe("form validation", () => {
  it("stores money in minor units", () => {
    const amount = { name: "amount", label: "Amount", type: "money" } as const;
    expect(parseField(amount, "19.99")).toBe(1999);
    expect(parseField(amount, "0.1")).toBe(10);
    expect(parseField(amount, "1.005")).toBe(100);
    expect(() => parseField(amount, "-1")).toThrow("between");
    expect(() => parseField(amount, "abc")).toThrow();
  });
  it("rejects unsafe links and unknown choices", () => {
    expect(() => parseField({ name: "u", label: "Link", type: "url" }, "javascript:alert(1)")).toThrow();
    expect(() => parseField({ name: "u", label: "Link", type: "url" }, "http://example.com/a.png")).toThrow("https://");
    expect(() => parseField({ name: "s", label: "Pick", type: "select", options: ["A"] }, "B")).toThrow();
    expect(() => parseField({ name: "t", label: "Title", type: "text", required: true }, "  ")).toThrow("required");
  });
});
