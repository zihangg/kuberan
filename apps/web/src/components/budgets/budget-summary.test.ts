import { describe, expect, it } from "vitest";
import { blockLabel, totalsByCurrency } from "./budget-summary";
import type { Budget, BudgetProgress } from "@/types/models";

function budget(id: string, period: Budget["period"], currency = "MYR"): Budget {
  return {
    id,
    user_id: "u",
    category_id: "c",
    name: id,
    amount: 0,
    period,
    is_active: true,
    currency,
    created_at: "",
    updated_at: "",
  } as Budget;
}

function progress(budget_id: string, budgeted: number, spent: number, currency = "MYR"): BudgetProgress {
  return {
    budget_id,
    budgeted,
    spent,
    remaining: budgeted - spent,
    percentage: (spent / budgeted) * 100,
    currency,
    fx_missing: false,
  };
}

describe("totalsByCurrency", () => {
  it("keeps monthly and yearly budgets apart, monthly first", () => {
    const budgets = [budget("y", "yearly"), budget("m1", "monthly"), budget("m2", "monthly")];
    const totals = totalsByCurrency(budgets, [
      progress("y", 1_200_000, 900_000),
      progress("m1", 100_000, 40_000),
      progress("m2", 50_000, 10_000),
    ]);
    expect(totals).toEqual([
      { period: "monthly", currency: "MYR", budgeted: 150_000, spent: 50_000 },
      { period: "yearly", currency: "MYR", budgeted: 1_200_000, spent: 900_000 },
    ]);
  });

  it("splits by currency within a period and skips unknown budgets", () => {
    const budgets = [budget("a", "monthly"), budget("b", "monthly", "USD")];
    const totals = totalsByCurrency(budgets, [
      progress("a", 100, 10),
      progress("b", 200, 20, "USD"),
      progress("gone", 999, 999),
    ]);
    expect(totals).toEqual([
      { period: "monthly", currency: "MYR", budgeted: 100, spent: 10 },
      { period: "monthly", currency: "USD", budgeted: 200, spent: 20 },
    ]);
  });
});

describe("blockLabel", () => {
  const now = new Date(2026, 10, 29); // 29 Nov 2026
  it("keeps the plain label for monthly-only", () => {
    expect(blockLabel("monthly", false, now)).toBe("Spent against budgets");
  });
  it("names the period when both kinds exist", () => {
    expect(blockLabel("monthly", true, now)).toBe("Spent this month");
    expect(blockLabel("yearly", true, now)).toBe("Spent this year · 32 days left");
  });
});
