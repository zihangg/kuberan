import { formatMoney } from "@/lib/format";

export type QuickAddType = "expense" | "income" | "transfer";

/**
 * The primary button's label: it names the amount and where it goes, so the
 * account is visible without scrolling back up. Without an amount it falls
 * back to the verb alone.
 */
export function saveButtonLabel(args: {
  type: QuickAddType;
  amount: number;
  currency: string;
  accountName?: string;
  submitting?: boolean;
  masked?: boolean;
}): string {
  const { type, amount, currency, accountName, submitting, masked } = args;
  if (submitting) return type === "transfer" ? "Transferring…" : "Saving…";
  const money =
    amount > 0
      ? (type === "income" ? "+" : "") + formatMoney(amount, currency, masked)
      : "";
  if (type === "transfer") return money ? `Transfer ${money}` : "Transfer";
  const head = money ? `Save ${money}` : `Save ${type}`;
  return accountName ? `${head} · ${accountName}` : head;
}

/** The line above the save button: what is not in the button already. */
export function contextLine(args: {
  type: QuickAddType;
  categoryName?: string;
  dateLabel: string;
  fromName?: string;
  toName?: string;
}): string {
  const { type, categoryName, dateLabel, fromName, toName } = args;
  if (type === "transfer") {
    return [fromName && toName ? `${fromName} → ${toName}` : "", dateLabel]
      .filter(Boolean)
      .join(" · ");
  }
  return `${categoryName || "No category"} · ${dateLabel}`;
}

/** Keyboard hint glyphs for the platform: Mac shows ⌘ ↵, others Ctrl Enter. */
export function shortcutKeys(platform: string): { mod: string; shift: string; enter: string } {
  const mac = /mac|iphone|ipad|ipod/i.test(platform);
  return mac
    ? { mod: "⌘", shift: "⇧", enter: "↵" }
    : { mod: "Ctrl", shift: "Shift", enter: "Enter" };
}

/**
 * What paying a card in full fills in. The card balance is what is owed (a
 * credit card's balance goes up with spending). Same currency: the amount
 * sent. Different currencies: the card's currency is the received amount and
 * the sent amount comes from `rate` (from-currency -> card-currency), when
 * one is known. Nothing when nothing is owed.
 */
export function payFullBalance(args: {
  cardBalance: number;
  cardCurrency: string;
  fromCurrency: string;
  rate?: number;
}): { amount: number; received?: number } | null {
  const { cardBalance, cardCurrency, fromCurrency, rate } = args;
  if (cardBalance <= 0) return null;
  if (cardCurrency === fromCurrency) return { amount: cardBalance };
  if (!rate || rate <= 0) return { amount: 0, received: cardBalance };
  return { amount: Math.round(cardBalance / rate), received: cardBalance };
}
