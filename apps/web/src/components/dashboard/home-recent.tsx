"use client";

import { useEffect, useMemo, useRef } from "react";
import { Plus } from "lucide-react";
import { YourShareText } from "@/components/receivables/shared-expense-indicators";
import { TransactionAmount } from "@/components/transactions/transaction-amount";
import { HomeCard, CategoryTile } from "@/components/dashboard/home-bits";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import { Skeleton } from "@/components/ui/skeleton";
import { transactionVisual } from "@/lib/domain-visuals";
import { groupByDay } from "@/lib/home";
import { cn } from "@/lib/utils";
import type { Account, Transaction } from "@/types/models";

interface HomeRecentProps {
  transactions: readonly Transaction[];
  accounts: readonly Account[];
  baseCurrency: string;
  isLoading: boolean;
  error: unknown;
  onSelect: (transaction: Transaction) => void;
  /** Shown when the whole history fits and space is left under it. */
  onAdd?: () => void;
}

/** Rows a phone shows; wide screens show as many as fit the row's height. */
const MOBILE_ROWS = 6;

function RecentRow({
  transaction,
  accountName,
  currency,
  onSelect,
}: {
  transaction: Transaction;
  accountName?: string;
  currency: string;
  onSelect: (transaction: Transaction) => void;
}) {
  const v = transactionVisual(transaction.type);
  const subtitle = [transaction.category?.name ?? v.label, accountName]
    .filter(Boolean)
    .join(" · ");
  // Spending reads in the body colour; only money in is coloured, and the
  // sign carries the direction as well.
  const signed =
    v.sign === "-" ? -transaction.amount : transaction.amount;

  return (
    <button
      type="button"
      onClick={() => onSelect(transaction)}
      className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <CategoryTile category={transaction.category} type={transaction.type} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">
          {transaction.description || v.label}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {subtitle}
        </span>
      </span>
      <span className="shrink-0 text-right text-sm font-medium">
        {transaction.type === "transfer" ? (
          <TransactionAmount
            transaction={transaction}
            className={v.text}
          />
        ) : (
          <Money
            amount={signed}
            currency={currency}
            sign={v.sign === "+" ? "always" : v.sign === "-" ? "auto" : "never"}
            className={cn("block", v.text)}
          />
        )}
        <YourShareText transaction={transaction} />
      </span>
    </button>
  );
}

/**
 * Lays rows out in a column that wraps: on wide screens the list is as tall as
 * the card the row gives it, and whole rows that do not fit wrap into a
 * clipped second column. Wrapped rows are made inert so Tab skips them.
 */
function useInertOverflow() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const limit = el.clientWidth / 2;
      for (const child of Array.from(el.children)) {
        if (child instanceof HTMLElement) child.inert = child.offsetLeft > limit;
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return ref;
}

/**
 * The newest transactions, grouped by day; a row opens the transaction. The
 * card stretches to the Accounts card beside it and shows as many whole rows
 * as fit (at least about four).
 */
export function HomeRecent({
  transactions,
  accounts,
  baseCurrency,
  isLoading,
  error,
  onSelect,
  onAdd,
}: HomeRecentProps) {
  const groups = useMemo(() => groupByDay(transactions), [transactions]);
  const names = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );
  const listRef = useInertOverflow();

  const row = (tx: Transaction) => (
    <RecentRow
      transaction={tx}
      accountName={names.get(tx.account_id)?.name}
      currency={names.get(tx.account_id)?.currency ?? baseCurrency}
      onSelect={onSelect}
    />
  );

  // One flex item per row; a day header travels with its first row so it is
  // never left alone at the bottom of the card.
  let index = 0;
  const items = groups.flatMap((g) =>
    g.items.map((tx, i) => {
      const mobileHidden = index++ >= MOBILE_ROWS;
      return (
        <div
          key={tx.id}
          className={cn("w-full shrink-0", mobileHidden && "max-lg:hidden")}
        >
          {i === 0 && (
            <h3 className="py-1 font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
              {g.label}
            </h3>
          )}
          {row(tx)}
        </div>
      );
    })
  );

  return (
    <HomeCard title="Recent" href="/transactions" linkLabel="All transactions">
      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : error ? (
        <p className="py-6 text-center text-sm text-destructive">
          Could not load recent transactions.
        </p>
      ) : groups.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          No transactions yet. Add one with the New button.
        </p>
      ) : (
        <div className="relative flex-1 lg:min-h-[15rem]">
          <div
            ref={listRef}
            className="lg:absolute lg:inset-y-0 lg:-inset-x-2 lg:flex lg:flex-col lg:flex-wrap lg:content-start lg:justify-between lg:gap-x-8 lg:overflow-clip lg:px-2"
          >
            {items}
            {onAdd && (
              <div className="w-full shrink-0 pt-2 max-lg:hidden lg:min-h-16 lg:flex-1">
                <div className="flex h-full items-center justify-center rounded-lg border border-dashed p-3">
                  <Button variant="ghost" size="sm" onClick={onAdd}>
                    <Plus className="size-4" />
                    Add a transaction
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </HomeCard>
  );
}
