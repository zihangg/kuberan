import { describe, expect, it } from "vitest";
import { discardPrompt, hasUnsavedChanges, type QuickAddDraft } from "./discard-prompt";

const base: QuickAddDraft = {
  amount: "",
  description: "",
  categoryId: "",
  notes: "",
  owedBackEnabled: false,
  stagedFilesCount: 0,
  toAccountId: "",
};

describe("hasUnsavedChanges", () => {
  it("is false for an untouched or whitespace-only form", () => {
    expect(hasUnsavedChanges({ ...base, description: "  " }, base)).toBe(false);
  });
  it.each([
    ["amount", { amount: "12.50" }],
    ["description", { description: "Lunch" }],
    ["category", { categoryId: "c" }],
    ["notes", { notes: "n" }],
    ["owed back", { owedBackEnabled: true }],
    ["files", { stagedFilesCount: 1 }],
    ["to account", { toAccountId: "x" }],
  ])("is true when %s changes", (_n, patch) => {
    expect(hasUnsavedChanges({ ...base, ...patch }, base)).toBe(true);
  });
  it("compares against the initial values, not empty", () => {
    const initial = { ...base, categoryId: "c" };
    expect(hasUnsavedChanges(initial, initial)).toBe(false);
  });
});

describe("discardPrompt", () => {
  it("names the amount and description", () => {
    expect(discardPrompt({ type: "expense", amountLabel: "RM 12.50", description: "Lunch" })).toEqual({
      title: "Discard this expense?",
      description: "RM 12.50 · Lunch will not be saved.",
    });
  });
  it("omits a missing description", () => {
    expect(discardPrompt({ type: "income", amountLabel: "RM 5" }).description).toBe(
      "RM 5 will not be saved.",
    );
  });
  it("falls back when there is no amount", () => {
    expect(discardPrompt({ type: "transfer", description: "x" })).toEqual({
      title: "Discard this transfer?",
      description: "What you entered will not be saved.",
    });
  });
});
