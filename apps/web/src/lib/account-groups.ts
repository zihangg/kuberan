import { takesPlainActivity } from "@/lib/default-account";
import type { Account } from "@/types/models";

export type AccountGroupKey = "cash" | "cards" | "other";

export interface AccountGroup {
  key: AccountGroupKey;
  label: "Cash & bank" | "Cards" | "Other currencies";
  accounts: Account[];
}

const GROUPS: { key: AccountGroupKey; label: AccountGroup["label"] }[] = [
  { key: "cash", label: "Cash & bank" },
  { key: "cards", label: "Cards" },
  { key: "other", label: "Other currencies" },
];

function groupKeyOf(account: Account, baseCurrency: string): AccountGroupKey {
  if (account.currency !== baseCurrency) return "other";
  return account.type === "credit_card" ? "cards" : "cash";
}

/**
 * Splits pickable accounts into Cash & bank, Cards and Other currencies.
 * Inactive accounts, ones that cannot take plain activity (investments, fixed
 * deposits) and `exclude`d ids are dropped; empty groups are omitted.
 */
export function groupAccounts(
  accounts: Account[],
  { baseCurrency, exclude = [] }: { baseCurrency: string; exclude?: string[] }
): AccountGroup[] {
  const buckets: Record<AccountGroupKey, Account[]> = {
    cash: [],
    cards: [],
    other: [],
  };
  for (const a of accounts) {
    if (!a.is_active || !takesPlainActivity(a) || exclude.includes(a.id)) {
      continue;
    }
    buckets[groupKeyOf(a, baseCurrency)].push(a);
  }
  return GROUPS.map((g) => ({
    ...g,
    accounts: buckets[g.key].sort((x, y) => x.name.localeCompare(y.name)),
  })).filter((g) => g.accounts.length > 0);
}

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/**
 * The next date a payment falls due on or after `today` (YYYY-MM-DD, local),
 * for a day-of-month. Days past the end of a short month clamp to its last day.
 */
function nextDue(dueDay: number, today: string): { day: number; month: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(today);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const clamp = (y: number, mo: number) =>
    Math.min(dueDay, new Date(y, mo, 0).getDate()); // day 0 of next month = last day of mo
  const thisMonth = clamp(year, month);
  if (thisMonth >= day) return { day: thisMonth, month };
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  return { day: clamp(nextYear, nextMonth), month: nextMonth };
}

/**
 * The muted line under an account name: "MYR · default", "MYR · due 24 Dec"
 * (cards and debts with a due day), or just the currency. The default marker
 * wins over the due date.
 */
export function accountMeta(
  account: Account,
  { defaultAccountId, today }: { defaultAccountId: string | null; today: string }
): string {
  const parts: string[] = [account.currency];
  if (account.id === defaultAccountId) {
    parts.push("default");
  } else if (
    (account.type === "credit_card" || account.type === "debt") &&
    account.due_day &&
    account.due_day >= 1 &&
    account.due_day <= 31
  ) {
    const due = nextDue(account.due_day, today);
    if (due) parts.push(`due ${due.day} ${MONTHS[due.month - 1] ?? ""}`);
  }
  return parts.join(" · ");
}
