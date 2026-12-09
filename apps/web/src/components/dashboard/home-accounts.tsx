"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { PriceSparkline } from "@/components/investments/price-sparkline";
import { HomeCard } from "@/components/dashboard/home-bits";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import { Tile } from "@/components/ui/tile";
import { useAccountSparklines } from "@/hooks/use-accounts";
import { useBaseCurrency } from "@/hooks/use-profile";
import { accountVisual } from "@/lib/domain-visuals";
import { pickHomeAccounts } from "@/lib/home";
import type { Account } from "@/types/models";

const ACCOUNT_TONE = {
  cash: "accent",
  investment: "investment",
  credit_card: "warn",
  debt: "neg",
  fixed_deposit: "info",
} as const;

/**
 * Pinned accounts, else the largest by base-currency balance, capped to match
 * the Recent card; the rest sit behind a "+N more" link to Accounts.
 */
export function HomeAccounts({ accounts }: { accounts: readonly Account[] }) {
  const baseCurrency = useBaseCurrency();
  const { data: sparklines } = useAccountSparklines(30);
  const { shown, hidden, pinned } = pickHomeAccounts(accounts, baseCurrency);

  if (shown.length === 0) {
    return (
      <HomeCard title="Accounts" className="h-auto">
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center">
          <p className="text-sm text-muted-foreground">No active accounts.</p>
          <Button asChild size="sm" className="mt-3">
            <Link href="/accounts">
              <Plus className="size-4" />
              Add account
            </Link>
          </Button>
        </div>
      </HomeCard>
    );
  }

  return (
    <HomeCard
      title="Accounts"
      href="/accounts"
      linkLabel="Manage"
      className="h-auto"
    >
      <div className="space-y-0.5">
        {shown.map((account) => {
          const v = accountVisual(account.type);
          const Icon = v.icon;
          const sub =
            account.currency !== baseCurrency
              ? `${v.label} · ${account.currency}`
              : v.label;
          return (
            <Link
              key={account.id}
              href={`/accounts/${account.id}`}
              className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <Tile tone={ACCOUNT_TONE[account.type] ?? "accent"}>
                <Icon />
              </Tile>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {account.name}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {sub}
                </span>
              </span>
              {(sparklines?.get(account.id)?.length ?? 0) > 1 && (
                <PriceSparkline
                  values={sparklines?.get(account.id) ?? []}
                  tone="neutral"
                  width={56}
                  height={22}
                />
              )}
              <span className="min-w-28 shrink-0 text-right text-sm font-medium">
                <Money
                  amount={account.balance}
                  currency={account.currency}
                  baseAmount={account.balance_base}
                  baseCurrency={baseCurrency}
                  fxRate={account.fx_rate}
                  fxStale={account.fx_stale}
                  fxMissing={account.fx_missing}
                  layout="stacked"
                />
              </span>
            </Link>
          );
        })}
      </div>
      {hidden > 0 && (
        <Link
          href="/accounts"
          className="self-start rounded-sm text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          +{hidden} more {pinned ? "pinned" : hidden === 1 ? "account" : "accounts"}
        </Link>
      )}
    </HomeCard>
  );
}
