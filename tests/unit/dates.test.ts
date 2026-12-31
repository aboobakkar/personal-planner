import { describe, expect, it } from "vitest";
import { addDays, addMonths, hourIn, isDate, isMonth, todayIn } from "@/lib/dates";

describe("today in a time zone", () => {
  it("changes at local midnight, not UTC midnight", () => {
    expect(todayIn("Asia/Kolkata", new Date("2026-12-31T18:29:59Z"))).toBe("2026-12-31");
    expect(todayIn("Asia/Kolkata", new Date("2026-12-31T18:30:00Z"))).toBe("2027-01-01");
    expect(todayIn("America/New_York", new Date("2027-01-01T04:59:00Z"))).toBe("2026-12-31");
  });
  it("gives the hour as 0 to 23", () => {
    expect(hourIn("Asia/Kolkata", new Date("2026-12-31T18:30:00Z"))).toBe(0);
  });
  it("rejects an unknown zone", () => {
    expect(() => todayIn("Mars/Base")).toThrow();
  });
});

describe("calendar arithmetic", () => {
  it("crosses months, years and leap days", () => {
    expect(addDays("2027-01-31", 1)).toBe("2027-02-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
  });
  it("accepts only real dates", () => {
    expect(isDate("2028-02-29")).toBe(true);
    expect(isDate("2027-02-29")).toBe(false);
    expect(isDate("2027-13-01")).toBe(false);
    expect(isMonth("2027-12")).toBe(true);
    expect(isMonth("2027-00")).toBe(false);
  });
});
