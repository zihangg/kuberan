import { useSyncExternalStore } from "react";

export type QuickAddType = "expense" | "income" | "transfer";

/** What the last successful save used. Dates are YYYY-MM-DD. */
export interface QuickAddMemory {
  type: QuickAddType;
  accountId?: string;
  fromAccountId?: string;
  toAccountId?: string;
  /** The transaction date of the last save. */
  date: string;
  /** The local day the save happened (not the transaction date). */
  savedOn: string;
}

export interface OpeningPreset {
  type: QuickAddType;
  accountId?: string;
  fromAccountId?: string;
  date: string;
}

/** Local-day YYYY-MM-DD for a Date. */
export function localDay(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/**
 * What the dialog opens with. "addAnother" keeps type, account(s) and date;
 * "plus" keeps type and date but leaves the accounts undefined so the dialog
 * falls back to the default account. A remembered date is only reused when
 * the save happened today.
 */
export function openingPreset(
  memory: QuickAddMemory | null,
  opts: {
    via: "plus" | "addAnother";
    defaultAccountId?: string;
    today: string;
  },
): OpeningPreset {
  if (!memory) {
    return {
      type: "expense",
      accountId: opts.defaultAccountId,
      fromAccountId: opts.defaultAccountId,
      date: opts.today,
    };
  }
  const date = memory.savedOn === opts.today ? memory.date : opts.today;
  if (opts.via === "addAnother") {
    return {
      type: memory.type,
      accountId: memory.accountId,
      fromAccountId: memory.fromAccountId,
      date,
    };
  }
  return { type: memory.type, accountId: undefined, fromAccountId: undefined, date };
}

let current: QuickAddMemory | null = null;
const listeners = new Set<() => void>();

/** Remember what a save used (call after a successful save). */
export function rememberQuickAdd(m: QuickAddMemory): void {
  current = m;
  listeners.forEach((l) => l());
}

export function getQuickAddMemory(): QuickAddMemory | null {
  return current;
}

export function subscribeQuickAddMemory(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Test helper. */
export function resetQuickAddMemory(): void {
  current = null;
  listeners.forEach((l) => l());
}

export function useQuickAddMemory(): QuickAddMemory | null {
  return useSyncExternalStore(subscribeQuickAddMemory, getQuickAddMemory, () => null);
}
