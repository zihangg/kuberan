"use client";

import { Badge } from "@/components/ui/badge";
import { Money } from "@/components/ui/money";
import { BudgetPaceBar } from "./budget-pace-bar";
import {
  budgetStatus,
  periodDaysLeft,
  periodElapsedFraction,
} from "@/lib/budget-pace";
import type { Budget, BudgetPeriod, BudgetProgress } from "@/types/models";

export interface CurrencyTotals {
  period: BudgetPeriod;
  currency: string;
  budgeted: number;
  spent: number;
}

const PERIOD_ORDER: readonly BudgetPeriod[] = ["monthly", "yearly"];

/**
 * Totals per (period, budget currency). Monthly and yearly budgets run over
 * different windows, so they are never added together; neither are amounts
 * in different currencies. Monthly blocks come first. Progress without a
 * matching budget is skipped.
 */
export function totalsByCurrency(
  budgets: readonly Budget[],
  progress: readonly BudgetProgress[]
): CurrencyTotals[] {
  const periodOf = new Map(budgets.map((b) => [b.id, b.period]));
  const map = new Map<string, CurrencyTotals>();
  for (const p of progress) {
    const period = periodOf.get(p.budget_id);
    if (!period) continue;
    const key = `${period}:${p.currency}`;
    const t = map.get(key) ?? {
      period,
      currency: p.currency,
      budgeted: 0,
      spent: 0,
    };
    t.budgeted += p.budgeted;
    t.spent += p.spent;
    map.set(key, t);
  }
  return [...map.values()].sort(
    (a, b) => PERIOD_ORDER.indexOf(a.period) - PERIOD_ORDER.indexOf(b.period)
  );
}

function periodLabel(period: BudgetPeriod, now: Date): string {
  const left = periodDaysLeft(period, now);
  const leftText =
    left === 0 ? "last day" : `${left} ${left === 1 ? "day" : "days"} left`;
  return `${period === "monthly" ? "Monthly budgets" : "Yearly budgets"} · ${leftText}`;
}

function nameList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** "Shopping is over. Groceries and Dining are under." */
export function summarySentence(
  budgets: readonly Budget[],
  progress: readonly BudgetProgress[]
): string {
  const over: string[] = [];
  const under: string[] = [];
  for (const b of budgets) {
    const p = progress.find((x) => x.budget_id === b.id);
    if (!p) continue;
    const name = b.category?.name ?? b.name;
    (p.percentage > 100 ? over : under).push(name);
  }
  const parts: string[] = [];
  if (over.length > 0)
    parts.push(`${nameList(over)} ${over.length === 1 ? "is" : "are"} over.`);
  if (under.length > 0)
    parts.push(`${nameList(under)} ${under.length === 1 ? "is" : "are"} under.`);
  return parts.join(" ");
}

/**
 * "Am I OK this month / this year?": spent against everything budgeted, one
 * block per period and currency, each with the pace marker for its own cycle.
 * The period label only appears when both monthly and yearly budgets exist.
 */
export function BudgetSummary({
  totals,
  sentence,
  now,
}: {
  totals: CurrencyTotals[];
  sentence: string;
  now: Date;
}) {
  const mixed = new Set(totals.map((t) => t.period)).size > 1;
  return (
    <div className="bg-card space-y-4 rounded-card border p-4 md:p-5">
      {totals.map((t, i) => {
        const elapsed = periodElapsedFraction(t.period, now);
        const showPeriod =
          mixed && (i === 0 || totals[i - 1].period !== t.period);
        const pct = t.budgeted > 0 ? (t.spent / t.budgeted) * 100 : 0;
        const status = budgetStatus(pct);
        const diff = t.budgeted - t.spent;
        return (
          <div
            key={`${t.period}:${t.currency}`}
            className={
              showPeriod && i > 0 ? "space-y-3 border-t pt-4" : "space-y-3"
            }
          >
            {showPeriod && (
              <p className="text-xs font-medium">{periodLabel(t.period, now)}</p>
            )}
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-muted-foreground text-xs">
                  {t.period === "yearly"
                    ? "Spent this year against budgets"
                    : "Spent against budgets"}
                </span>
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <Money
                    amount={t.spent}
                    currency={t.currency}
                    size="lg"
                    sign="never"
                    className="font-figures"
                  />
                  <span className="text-muted-foreground text-sm">
                    of{" "}
                    <Money
                      amount={t.budgeted}
                      currency={t.currency}
                      sign="never"
                    />
                  </span>
                </div>
              </div>
              <Badge
                tone={diff < 0 ? "neg" : status === "close" ? "warn" : "pos"}
              >
                <Money
                  amount={Math.abs(diff)}
                  currency={t.currency}
                  sign="never"
                />
                {diff < 0 ? " over" : " left"}
              </Badge>
            </div>
            <BudgetPaceBar
              percentage={pct}
              elapsed={elapsed}
              status={status}
              thick
              label={`Spent ${Math.round(pct)}% of ${t.period === "yearly" ? "yearly" : "monthly"} budgets in ${t.currency}`}
            />
          </div>
        );
      })}
      {sentence && <p className="text-muted-foreground text-sm">{sentence}</p>}
    </div>
  );
}
