"use client";

import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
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

function AccountRow({
  account,
  baseCurrency,
  sparkline,
}: {
  account: Account;
  baseCurrency: string;
  sparkline?: readonly number[];
}) {
  const v = accountVisual(account.type);
  const Icon = v.icon;
  const sub =
    account.currency !== baseCurrency ? `${v.label} · ${account.currency}` : v.label;
  return (
    <Link
      href={`/accounts/${account.id}`}
      className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <Tile tone={ACCOUNT_TONE[account.type] ?? "accent"}>
        <Icon />
      </Tile>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{account.name}</span>
        <span className="block truncate text-xs text-muted-foreground">{sub}</span>
      </span>
      {(sparkline?.length ?? 0) > 1 && (
        <PriceSparkline
          values={sparkline ?? []}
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
}

/**
 * Pinned accounts (topped up to four with the largest others), else the
 * largest active ones. The card stretches to the row; its footer sits at the
 * bottom and links to every account.
 */
export function HomeAccounts({ accounts }: { accounts: readonly Account[] }) {
  const baseCurrency = useBaseCurrency();
  const { data: sparklines } = useAccountSparklines(30);
  const { shown, others, hidden, pinned, total } = pickHomeAccounts(
    accounts,
    baseCurrency
  );

  if (shown.length === 0) {
    return (
      <HomeCard title="Accounts">
        <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center">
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

  const row = (account: Account) => (
    <AccountRow
      key={account.id}
      account={account}
      baseCurrency={baseCurrency}
      sparkline={sparklines?.get(account.id)}
    />
  );

  return (
    <HomeCard title="Accounts" href="/accounts" linkLabel="Manage">
      <div className="space-y-0.5">{shown.map(row)}</div>
      {others.length > 0 && (
        <section aria-label="Other accounts">
          <h3 className="py-1 font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
            Other accounts
          </h3>
          <div className="space-y-0.5">{others.map(row)}</div>
        </section>
      )}
      <Link
        href="/accounts"
        className="mt-auto -mb-1 flex items-center justify-between gap-2 rounded-sm border-t pt-3 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span>
          {hidden > 0
            ? `+${hidden} more ${pinned ? "pinned" : hidden === 1 ? "account" : "accounts"}`
            : `${total} ${total === 1 ? "account" : "accounts"}`}
        </span>
        <span className="flex items-center gap-0.5">
          View all
          <ChevronRight className="size-3.5" />
        </span>
      </Link>
    </HomeCard>
  );
}
