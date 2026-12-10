import { describe, expect, it } from "vitest";
import { nextIndex } from "./roving-focus";

describe("nextIndex", () => {
  it("steps and wraps in a list", () => {
    expect(nextIndex("ArrowDown", 0, 3)).toBe(1);
    expect(nextIndex("ArrowDown", 2, 3)).toBe(0);
    expect(nextIndex("ArrowUp", 0, 3)).toBe(2);
    expect(nextIndex("Home", 2, 3)).toBe(0);
    expect(nextIndex("End", 0, 3)).toBe(2);
  });

  it("moves a row at a time in a grid, staying put at the edges", () => {
    // 7 tiles, 4 columns: the second row holds 4, 5, 6.
    expect(nextIndex("ArrowDown", 1, 7, 4)).toBe(5);
    expect(nextIndex("ArrowDown", 3, 7, 4)).toBe(3);
    expect(nextIndex("ArrowUp", 5, 7, 4)).toBe(1);
    expect(nextIndex("ArrowUp", 2, 7, 4)).toBe(2);
    expect(nextIndex("ArrowRight", 3, 8, 4)).toBe(4);
  });

  it("ignores other keys and empty groups", () => {
    expect(nextIndex("a", 0, 3)).toBeNull();
    expect(nextIndex("ArrowDown", 0, 0)).toBeNull();
  });
});
