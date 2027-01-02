import { describe, expect, it } from "vitest";
import { timeZoneLabel, timeZoneOptions, timeZoneToSave } from "./time-zone";

describe("timeZoneToSave", () => {
  it("saves the browser's zone when the user has none", () => {
    expect(timeZoneToSave("", "Asia/Kuala_Lumpur")).toBe("Asia/Kuala_Lumpur");
  });

  it("never replaces a saved zone", () => {
    expect(timeZoneToSave("America/New_York", "Asia/Kuala_Lumpur")).toBeNull();
  });

  it("does nothing without a browser zone or on an API without the field", () => {
    expect(timeZoneToSave("", "")).toBeNull();
    expect(timeZoneToSave(undefined, "Asia/Kuala_Lumpur")).toBeNull();
  });
});

describe("timeZoneOptions", () => {
  it("includes UTC and the given zones once each, sorted", () => {
    const options = timeZoneOptions("Asia/Kuala_Lumpur", "", "Zz/Alias");
    expect(options).toContain("UTC");
    expect(options).toContain("Zz/Alias");
    expect(options).not.toContain("");
    expect(options.filter((z) => z === "Asia/Kuala_Lumpur")).toHaveLength(1);
    expect(options).toEqual([...options].sort());
  });
});

it("labels zones with spaces", () => {
  expect(timeZoneLabel("America/Argentina/Buenos_Aires")).toBe(
    "America/Argentina/Buenos Aires"
  );
});
