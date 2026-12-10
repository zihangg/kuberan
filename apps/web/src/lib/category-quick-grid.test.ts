import { describe, expect, it } from "vitest";
import {
  INITIAL_CATEGORY_CHOICE,
  categoryChoiceReducer,
  nextCategoryOnTap,
  quickGridIds,
} from "./category-quick-grid";

const cats = "abcdefghij".split("").map((id) => ({ id }));

describe("quickGridIds", () => {
  it("lists recents in recency order, then tops up alphabetically", () => {
    expect(quickGridIds({ recentIds: ["h", "c"], categories: cats })).toEqual([
      "h", "c", "a", "b", "d", "e", "f",
    ]);
  });

  it("ignores recents that no longer exist or repeat", () => {
    expect(quickGridIds({ recentIds: ["zz", "b", "b"], categories: cats })).toEqual([
      "b", "a", "c", "d", "e", "f", "g",
    ]);
  });

  it("returns fewer tiles when there are fewer categories", () => {
    expect(quickGridIds({ recentIds: [], categories: cats.slice(0, 3) })).toEqual(["a", "b", "c"]);
  });

  it("puts a selected category outside the grid in the last slot only", () => {
    const base = quickGridIds({ recentIds: [], categories: cats });
    const ids = quickGridIds({ recentIds: [], categories: cats, selectedId: "j" });
    expect(ids.slice(0, 6)).toEqual(base.slice(0, 6));
    expect(ids[6]).toBe("j");
    expect(ids).toHaveLength(7);
  });

  it("leaves the grid alone when the selection is already in it", () => {
    const base = quickGridIds({ recentIds: [], categories: cats });
    expect(quickGridIds({ recentIds: [], categories: cats, selectedId: "c" })).toEqual(base);
  });

  it("shows a suggestion in the last slot when nothing is selected", () => {
    expect(quickGridIds({ recentIds: [], categories: cats, suggestedId: "i" })[6]).toBe("i");
  });

  it("prefers the selection over the suggestion for the extra slot", () => {
    const ids = quickGridIds({
      recentIds: [], categories: cats, selectedId: "j", suggestedId: "i",
    });
    expect(ids[6]).toBe("j");
    expect(ids).not.toContain("i");
  });

  it("keeps a search pick in the last slot after the user taps a grid tile", () => {
    const ids = quickGridIds({
      recentIds: [], categories: cats, selectedId: "a", pinnedId: "j",
    });
    expect(ids[6]).toBe("j");
  });

  it("ignores a selected id that is not a category of this type", () => {
    const base = quickGridIds({ recentIds: [], categories: cats });
    expect(quickGridIds({ recentIds: [], categories: cats, selectedId: "nope" })).toEqual(base);
  });
});

describe("categoryChoiceReducer", () => {
  it("pre-selects a suggestion", () => {
    const s = categoryChoiceReducer(INITIAL_CATEGORY_CHOICE, { type: "suggest", categoryId: "x" });
    expect(s).toMatchObject({ value: "x", fromSuggestion: true, touched: false });
  });

  it("follows a changed suggestion until the user picks", () => {
    let s = categoryChoiceReducer(INITIAL_CATEGORY_CHOICE, { type: "suggest", categoryId: "x" });
    s = categoryChoiceReducer(s, { type: "suggest", categoryId: "y" });
    expect(s.value).toBe("y");
  });

  it("never overrides a user's pick", () => {
    let s = categoryChoiceReducer(INITIAL_CATEGORY_CHOICE, { type: "suggest", categoryId: "x" });
    s = categoryChoiceReducer(s, { type: "pick", categoryId: "z" });
    s = categoryChoiceReducer(s, { type: "suggest", categoryId: "y" });
    expect(s).toMatchObject({ value: "z", fromSuggestion: false, touched: true });
  });

  it("respects a user clearing the suggested category", () => {
    let s = categoryChoiceReducer(INITIAL_CATEGORY_CHOICE, { type: "suggest", categoryId: "x" });
    s = categoryChoiceReducer(s, { type: "pick", categoryId: "" });
    s = categoryChoiceReducer(s, { type: "suggest", categoryId: "x" });
    expect(s.value).toBe("");
  });

  it("drops a suggestion that goes away, but not the user's choice", () => {
    const suggested = categoryChoiceReducer(INITIAL_CATEGORY_CHOICE, { type: "suggest", categoryId: "x" });
    expect(categoryChoiceReducer(suggested, { type: "suggest", categoryId: null }).value).toBe("");
    const picked = categoryChoiceReducer(suggested, { type: "pick", categoryId: "z" });
    expect(categoryChoiceReducer(picked, { type: "suggest", categoryId: null }).value).toBe("z");
  });

  it("reset forgets the choice (type switch)", () => {
    const s = categoryChoiceReducer(INITIAL_CATEGORY_CHOICE, { type: "pick", categoryId: "z" });
    expect(categoryChoiceReducer(s, { type: "reset" })).toEqual(INITIAL_CATEGORY_CHOICE);
  });
});

describe("nextCategoryOnTap", () => {
  it("clears when tapping the selected tile, selects otherwise", () => {
    expect(nextCategoryOnTap("a", "a")).toBe("");
    expect(nextCategoryOnTap("a", "b")).toBe("b");
    expect(nextCategoryOnTap("", "b")).toBe("b");
  });
});
