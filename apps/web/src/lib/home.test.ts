import { describe, expect, it } from "vitest";
import {
  balanceSheet,
  budgetStatus,
  cumulative,
  dayLabel,
  groupByDay,
  needsOnboarding,
  onboardingSteps,
  monthFlow,
  pickHomeAccounts,
  pickHomeBudgets,
} from "./home";

describe("balanceSheet", () => {
  it("adds fixed deposits to cash and splits the asset bar", () => {
    const b = balanceSheet({
      cash_balance: 3000,
      fixed_deposit_balance: 1000,
      investment_value: 4000,
      debt_balance: 500,
    });
    expect(b.cash).toBe(4000);
    expect(b.debt).toBe(500);
    expect(b.cashPct).toBe(50);
  });

  it("handles no assets", () => {
    expect(
      balanceSheet({ cash_balance: 0, investment_value: 0, debt_balance: 9 })
        .cashPct
    ).toBe(0);
  });
});

describe("onboardingSteps", () => {
  const base = {
    accounts: [] as { id: string }[],
    transactions: [] as { type: "income" | "opening_balance" }[],
    budgetCount: 0,
    connectedAppCount: 0,
  };

  it("starts with nothing done", () => {
    const steps = onboardingSteps(base);
    expect(steps.map((s) => s.done)).toEqual([false, false, false, false]);
    expect(needsOnboarding(steps)).toBe(true);
  });

  it("does not count an opening balance as a transaction", () => {
    const steps = onboardingSteps({
      ...base,
      accounts: [{ id: "a" }],
      transactions: [{ type: "opening_balance" }],
    });
    expect(steps.map((s) => s.done)).toEqual([true, false, false, false]);
    expect(needsOnboarding(steps)).toBe(true);
  });

  it("leaves onboarding once an account has real activity", () => {
    const steps = onboardingSteps({
      ...base,
      accounts: [{ id: "a" }],
      transactions: [{ type: "income" }],
    });
    expect(needsOnboarding(steps)).toBe(false);
  });
});

describe("day grouping", () => {
  const now = new Date(2026, 10, 9, 12);
  it("labels today, yesterday and older days", () => {
    expect(dayLabel("2026-11-09T00:00:00Z", now)).toBe("Today");
    expect(dayLabel("2026-11-08T00:00:00Z", now)).toBe("Yesterday");
    expect(dayLabel("2026-10-27T00:00:00Z", now)).toBe("Tue 27 Oct");
  });

  it("groups consecutive rows of one day", () => {
    const g = groupByDay(
      [
        { date: "2026-11-09T00:00:00Z" },
        { date: "2026-11-09T00:00:00Z" },
        { date: "2026-11-08T00:00:00Z" },
      ],
      now
    );
    expect(g.map((x) => x.items.length)).toEqual([2, 1]);
  });
});

describe("budgetStatus", () => {
  it("maps percentages", () => {
    expect(budgetStatus(40)).toBe("ok");
    expect(budgetStatus(75)).toBe("close");
    expect(budgetStatus(100)).toBe("close");
    expect(budgetStatus(100.5)).toBe("over");
  });
});

describe("pickHomeBudgets", () => {
  const budget = (
    id: string,
    period: "monthly" | "yearly",
    extra: Partial<{ is_pinned: boolean; is_active: boolean }> = {}
  ) => ({ id, period, is_active: true, is_pinned: false, ...extra });
  const used = (budget_id: string, percentage: number) => ({
    budget_id,
    percentage,
    budgeted: 100,
    spent: percentage,
    remaining: 100 - percentage,
    currency: "MYR",
    fx_missing: false,
  });
  const ids = (r: { shown: { budget: { id: string } }[] }) =>
    r.shown.map((s) => s.budget.id);

  it("shows the most used monthly budgets, not yearly ones", () => {
    const r = pickHomeBudgets(
      [
        budget("y1", "yearly"),
        budget("m1", "monthly"),
        budget("m2", "monthly"),
      ],
      [used("y1", 98), used("m1", 10), used("m2", 40)]
    );
    expect(ids(r)).toEqual(["m2", "m1"]);
    expect(r.hidden).toBe(1);
  });

  it("shows yearly budgets when there are no monthly ones", () => {
    const r = pickHomeBudgets(
      [
        budget("y1", "yearly"),
        budget("y2", "yearly"),
        budget("off", "monthly", { is_active: false }),
      ],
      [used("y1", 10), used("y2", 20)]
    );
    expect(ids(r)).toEqual(["y2", "y1"]);
    expect(r.hidden).toBe(0);
  });

  it("limits the default pick to three", () => {
    const r = pickHomeBudgets(
      ["a", "b", "c", "d", "e"].map((id) => budget(id, "monthly")),
      []
    );
    expect(ids(r)).toEqual(["a", "b", "c"]);
    expect(r.hidden).toBe(2);
  });

  it("shows exactly the pinned budgets, monthly first", () => {
    const r = pickHomeBudgets(
      [
        budget("y", "yearly", { is_pinned: true }),
        budget("m", "monthly", { is_pinned: true }),
        budget("hot", "monthly"),
      ],
      [used("y", 90), used("m", 5), used("hot", 150)]
    );
    expect(ids(r)).toEqual(["m", "y"]);
    expect(r.hidden).toBe(1);
  });

  it("caps pinned budgets at five", () => {
    const r = pickHomeBudgets(
      ["a", "b", "c", "d", "e", "f"].map((id) =>
        budget(id, "monthly", { is_pinned: true })
      ),
      []
    );
    expect(ids(r)).toEqual(["a", "b", "c", "d", "e"]);
    expect(r.hidden).toBe(1);
  });

  it("ignores a pinned budget that is paused", () => {
    const r = pickHomeBudgets(
      [
        budget("paused", "monthly", { is_pinned: true, is_active: false }),
        budget("m", "monthly"),
      ],
      []
    );
    expect(ids(r)).toEqual(["m"]);
  });
});

describe("cumulative", () => {
  it("running total", () => {
    expect(
      cumulative([
        { date: "a", total: 1 },
        { date: "b", total: 2 },
      ]).map((d) => d.total)
    ).toEqual([1, 3]);
  });
});

describe("monthFlow", () => {
  it("reports the amount and share saved", () => {
    expect(monthFlow(780000, 376689)).toEqual({
      net: 403311,
      overspent: false,
      savedPercent: 52,
    });
  });

  it("reports an overspend as an amount with no percentage", () => {
    // RM 168.15 in, RM 2,556.63 out: "-1420%" said nothing useful.
    expect(monthFlow(16815, 255663)).toEqual({
      net: -238848,
      overspent: true,
      savedPercent: null,
    });
  });

  it("has no percentage without income", () => {
    expect(monthFlow(0, 0)).toEqual({ net: 0, overspent: false, savedPercent: null });
    expect(monthFlow(0, 500).savedPercent).toBeNull();
  });
});

describe("pickHomeAccounts", () => {
  const acct = (
    name: string,
    balance: number,
    extra: Partial<{
      is_pinned: boolean;
      is_active: boolean;
      currency: string;
      balance_base: number;
    }> = {}
  ) => ({
    name,
    balance,
    currency: "MYR",
    is_active: true,
    is_pinned: false,
    ...extra,
  });
  const names = (r: { shown: { name: string }[] }) => r.shown.map((a) => a.name);

  it("shows every pinned account up to the cap, largest first", () => {
    const list = [1, 2, 3, 4, 5, 6].map((n) =>
      acct(`p${n}`, n * 100, { is_pinned: true })
    );
    const r = pickHomeAccounts([...list, acct("unpinned", 99999)], "MYR");
    expect(names(r)).toEqual(["p6", "p5", "p4", "p3", "p2", "p1"]);
    expect(r.hidden).toBe(0);
    expect(r.pinned).toBe(true);
  });

  it("past the cap shows one fewer row and counts the rest", () => {
    const list = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) =>
      acct(`p${n}`, n * 100, { is_pinned: true })
    );
    const r = pickHomeAccounts(list, "MYR");
    expect(names(r)).toEqual(["p9", "p8", "p7", "p6", "p5"]);
    expect(r.hidden).toBe(4);
  });

  it("tops up fewer than four pinned with the largest unpinned accounts", () => {
    const r = pickHomeAccounts(
      [
        acct("pin", 10, { is_pinned: true }),
        acct("small", 1),
        acct("big", 500),
        acct("mid", 50),
        acct("tiny", 0),
        acct("off", 9999, { is_active: false }),
      ],
      "MYR"
    );
    expect(names(r)).toEqual(["pin"]);
    expect(r.others.map((a) => a.name)).toEqual(["big", "mid", "small"]);
    expect(r.total).toBe(5);
  });

  it("does not top up four or more pinned, or the unpinned fallback", () => {
    const four = [1, 2, 3, 4].map((n) => acct(`p${n}`, n, { is_pinned: true }));
    expect(pickHomeAccounts([...four, acct("x", 99)], "MYR").others).toEqual([]);
    expect(pickHomeAccounts([acct("a", 1), acct("b", 2)], "MYR").others).toEqual([]);
  });

  it("falls back to every active account when nothing is pinned", () => {
    const r = pickHomeAccounts(
      [acct("a", 100), acct("b", 300), acct("gone", 900, { is_active: false })],
      "MYR"
    );
    expect(names(r)).toEqual(["b", "a"]);
    expect(r.pinned).toBe(false);
  });

  it("ignores inactive pinned accounts", () => {
    const r = pickHomeAccounts(
      [acct("old", 900, { is_pinned: true, is_active: false }), acct("a", 1)],
      "MYR"
    );
    expect(names(r)).toEqual(["a"]);
    expect(r.pinned).toBe(false);
  });

  it("ranks by base balance and sorts accounts without a rate last", () => {
    const r = pickHomeAccounts(
      [
        acct("usd", 100, { currency: "USD", balance_base: 450 }),
        acct("norate", 99999, { currency: "SGD" }),
        acct("debt", -300),
      ],
      "MYR"
    );
    expect(names(r)).toEqual(["usd", "debt", "norate"]);
  });

  it("returns nothing when there are no active accounts", () => {
    const r = pickHomeAccounts([acct("x", 1, { is_active: false })], "MYR");
    expect(r.shown).toEqual([]);
    expect(r.hidden).toBe(0);
  });
});
