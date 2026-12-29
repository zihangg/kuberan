"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Money } from "@/components/ui/money";
import { FxNotice } from "@/components/ui/fx-notice";
import { HomeCard, CategoryTile } from "@/components/dashboard/home-bits";
import { useBudgets, useBudgetsProgress } from "@/hooks/use-budgets";
import { budgetStatus, pickHomeBudgets } from "@/lib/home";
import { BudgetProgressBar } from "@/components/budgets/budget-visuals";

/**
 * The user's pinned budgets, else the most used monthly ones
 * (`pickHomeBudgets`). The card sits in a row beside the spend and cash-flow
 * cards, so the list is capped and the rest go behind a "+N more" link.
 */
export function BudgetsCard() {
  const {
    data: budgetsData,
    isLoading: budgetsLoading,
    error: budgetsError,
  } = useBudgets({ is_active: true, page_size: 100 });
  const {
    data: progressList,
    isLoading: progressLoading,
    error: progressError,
  } = useBudgetsProgress();

  const isLoading = budgetsLoading || progressLoading;

  const { shown: rows, hidden } = useMemo(
    () => pickHomeBudgets(budgetsData?.data ?? [], progressList ?? []),
    [budgetsData, progressList]
  );

  const anyFxMissing = rows.some((r) => r.progress?.fx_missing ?? false);

  if (isLoading) {
    return (
      <HomeCard title="Budgets" href="/budgets" linkLabel="All">
        <div className="space-y-2.5">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      </HomeCard>
    );
  }

  if (budgetsError || progressError) {
    return (
      <HomeCard title="Budgets" href="/budgets" linkLabel="All">
        <p className="py-6 text-center text-sm text-destructive">
          Could not load budgets.
        </p>
      </HomeCard>
    );
  }

  if (rows.length === 0) {
    return (
      <HomeCard title="Budgets">
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center">
          <p className="text-sm text-muted-foreground">
            No active budgets yet.
          </p>
          <Button asChild size="sm" className="mt-3">
            <Link href="/budgets">
              <Plus className="size-4" />
              Create budget
            </Link>
          </Button>
        </div>
      </HomeCard>
    );
  }

  return (
    <HomeCard title="Budgets" href="/budgets" linkLabel="All">
      <div className="space-y-1">
        {rows.map(({ budget, progress }) => {
          const percentage = progress?.percentage ?? 0;
          const spent = progress?.spent ?? 0;
          const status = budgetStatus(percentage);
          return (
            <Link
              key={budget.id}
              href="/budgets"
              className="-mx-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <CategoryTile category={budget.category} size="sm" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="flex min-w-0 flex-1 items-baseline gap-1.5 leading-none">
                    <span className="truncate text-sm font-medium leading-tight">
                      {budget.name}
                    </span>
                    {budget.period === "yearly" && (
                      <span className="shrink-0 text-xs leading-none text-muted-foreground">
                        Yearly
                      </span>
                    )}
                  </span>
                  {status === "over" ? (
                    <Badge tone="neg">
                      Over{" "}
                      <Money
                        amount={spent - budget.amount}
                        currency={budget.currency}
                        sign="never"
                      />
                    </Badge>
                  ) : (
                    <span className="flex shrink-0 items-center gap-1.5 text-xs leading-none text-muted-foreground">
                      {status === "close" && <Badge tone="warn">Close</Badge>}
                      <span className="tabular-nums">
                        <Money
                          amount={spent}
                          currency={budget.currency}
                          compact
                        />
                        {" / "}
                        <Money
                          amount={budget.amount}
                          currency={budget.currency}
                          compact
                        />
                      </span>
                    </span>
                  )}
                </div>
                <BudgetProgressBar percentage={percentage} size="sm" />
              </div>
            </Link>
          );
        })}
      </div>
      {hidden > 0 && (
        <Link
          href="/budgets"
          className="self-start rounded-sm text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          +{hidden} more {hidden === 1 ? "budget" : "budgets"}
        </Link>
      )}
      <FxNotice fxMissing={anyFxMissing} variant="inline" />
    </HomeCard>
  );
}
