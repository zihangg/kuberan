import { describe, expect, it } from "vitest";
import { dateFieldLabel, isFutureDay } from "./date-field";

describe("dateFieldLabel", () => {
  it("names today and yesterday", () => {
    expect(dateFieldLabel("2026-12-10", "2026-12-10")).toBe("Today");
    expect(dateFieldLabel("2026-12-09", "2026-12-10")).toBe("Yesterday");
  });

  it("treats the last day of the previous month as yesterday", () => {
    expect(dateFieldLabel("2026-11-30", "2026-12-01")).toBe("Yesterday");
    expect(dateFieldLabel("2025-12-31", "2026-01-01")).toBe("Yesterday");
  });

  it("shows day and month for older days this year", () => {
    expect(dateFieldLabel("2026-12-08", "2026-12-10")).toBe("8 Dec");
  });

  it("adds the year for another year", () => {
    expect(dateFieldLabel("2025-12-08", "2026-12-10")).toBe("8 Dec 2025");
  });

  it("does not call a future day Today or Yesterday", () => {
    expect(dateFieldLabel("2026-12-11", "2026-12-10")).toBe("11 Dec");
  });
});

describe("isFutureDay", () => {
  it("is false for today and the past, true after today", () => {
    expect(isFutureDay("2026-12-10", "2026-12-10")).toBe(false);
    expect(isFutureDay("2026-12-09", "2026-12-10")).toBe(false);
    expect(isFutureDay("2026-12-11", "2026-12-10")).toBe(true);
    expect(isFutureDay("2027-01-01", "2026-12-31")).toBe(true);
  });
});
