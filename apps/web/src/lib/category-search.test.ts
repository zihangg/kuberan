import { describe, expect, it } from "vitest";
import { categoryRows, normalizeQuery } from "./category-search";

const food = {
  id: "food",
  name: "Food",
  children: [
    { id: "dining", name: "Dining out", parent_id: "food" },
    { id: "cafe", name: "Café", parent_id: "food" },
  ],
};
const cats = [
  { id: "transport", name: "Transport" },
  food,
  { id: "groceries", name: "Groceries" },
  // The API can also list a child at the top level.
  { id: "dining", name: "Dining out", parent_id: "food" },
];
const names = (rows: { category: { name: string } }[]) =>
  rows.map((r) => r.category.name);

describe("categoryRows while browsing", () => {
  it("lists parents alphabetically with their children under them, once each", () => {
    const rows = categoryRows(cats);
    expect(names(rows)).toEqual([
      "Food",
      "Café",
      "Dining out",
      "Groceries",
      "Transport",
    ]);
    expect(rows.map((r) => r.depth)).toEqual([0, 1, 1, 0, 0]);
    expect(rows[2]?.parentName).toBe("Food");
  });

  it("lists a child whose parent is missing at the top level", () => {
    const rows = categoryRows([{ id: "x", name: "Orphan", parent_id: "gone" }]);
    expect(rows).toEqual([
      {
        category: expect.objectContaining({ id: "x" }),
        parentName: null,
        depth: 0,
      },
    ]);
  });
});

describe("categoryRows while searching", () => {
  it("ranks a name that starts with the query above one that only contains it", () => {
    const rows = categoryRows(
      [
        { id: "1", name: "Car insurance" },
        { id: "2", name: "Carpool" },
        { id: "3", name: "Scar" },
      ],
      "car",
    );
    expect(names(rows)).toEqual(["Car insurance", "Carpool", "Scar"]);
  });

  it("matches a later word, ignoring case and accents", () => {
    expect(names(categoryRows(cats, "OUT"))).toEqual(["Dining out"]);
    expect(names(categoryRows(cats, "cafe"))).toEqual(["Café"]);
  });

  it("finds children by their parent's name, after direct matches, with the parent named", () => {
    const rows = categoryRows(cats, "foo");
    expect(names(rows)).toEqual(["Food", "Café", "Dining out"]);
    expect(rows.map((r) => r.parentName)).toEqual([null, "Food", "Food"]);
    expect(rows.every((r) => r.depth === 0)).toBe(true);
  });

  it("falls back to letters in order for three or more, after every direct match", () => {
    const rows = categoryRows(
      [{ id: "h", name: "Health" }, { id: "t", name: "Hotel" }, { id: "x", name: "Tax" }],
      "hlth"
    );
    expect(names(rows)).toEqual(["Health"]);
    // Two letters are too few to guess from.
    expect(names(categoryRows([{ id: "h", name: "Health" }], "ht"))).toEqual([]);
    // A direct match outranks an in-order one.
    expect(names(categoryRows([{ id: "a", name: "Dentist" }, { id: "b", name: "Education" }], "den"))).toEqual(["Dentist"]);
  });

  it("returns nothing for a query that matches nothing, and everything for blank", () => {
    expect(categoryRows(cats, "zzz")).toEqual([]);
    expect(categoryRows(cats, "   ")).toHaveLength(5);
  });
});

describe("normalizeQuery", () => {
  it("folds case, accents and spacing", () => {
    expect(normalizeQuery("  Café   Latte ")).toBe("cafe latte");
  });
});
