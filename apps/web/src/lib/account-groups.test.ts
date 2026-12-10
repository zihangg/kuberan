import { describe, expect, it } from "vitest";
import type { Account } from "@/types/models";
import { accountMeta, groupAccounts } from "./account-groups";

function acct(over: Partial<Account> & { id: string }): Account {
  return {
    user_id: "u",
    name: over.id,
    type: "cash",
    description: "",
    balance: 0,
    currency: "MYR",
    is_active: true,
    is_pinned: false,
    ...over,
  } as Account;
}

describe("groupAccounts", () => {
  const base = { baseCurrency: "MYR" };

  it("puts cash in Cash & bank, cards in Cards, foreign currency in Other currencies", () => {
    const groups = groupAccounts(
      [
        acct({ id: "a", name: "Maybank" }),
        acct({ id: "b", name: "Visa", type: "credit_card" }),
        acct({ id: "c", name: "Wise USD", currency: "USD" }),
        acct({ id: "d", name: "Amex USD", type: "credit_card", currency: "USD" }),
      ],
      base
    );
    expect(groups.map((g) => [g.key, g.label, g.accounts.map((a) => a.id)])).toEqual([
      ["cash", "Cash & bank", ["a"]],
      ["cards", "Cards", ["b"]],
      ["other", "Other currencies", ["d", "c"]],
    ]);
  });

  it("drops inactive, investment, fixed deposit and excluded accounts, and empty groups", () => {
    const groups = groupAccounts(
      [
        acct({ id: "off", is_active: false }),
        acct({ id: "inv", type: "investment" }),
        acct({ id: "fd", type: "fixed_deposit" }),
        acct({ id: "skip" }),
        acct({ id: "debt", type: "debt" }),
      ],
      { ...base, exclude: ["skip"] }
    );
    expect(groups).toHaveLength(1);
    expect(groups[0]?.accounts.map((a) => a.id)).toEqual(["debt"]);
  });

  it("sorts by name within a group", () => {
    const [g] = groupAccounts(
      [acct({ id: "1", name: "Zeta" }), acct({ id: "2", name: "Alpha" })],
      base
    );
    expect(g?.accounts.map((a) => a.name)).toEqual(["Alpha", "Zeta"]);
  });
});

describe("accountMeta", () => {
  const card = acct({ id: "c", type: "credit_card", due_day: 24 });

  it("marks the default account", () => {
    expect(accountMeta(card, { defaultAccountId: "c", today: "2026-12-10" })).toBe("MYR · default");
  });

  it("shows the upcoming due date this month", () => {
    expect(accountMeta(card, { defaultAccountId: null, today: "2026-12-10" })).toBe("MYR · due 24 Dec");
    expect(accountMeta(card, { defaultAccountId: null, today: "2026-12-24" })).toBe("MYR · due 24 Dec");
  });

  it("rolls to next month once the due day has passed, across the year end", () => {
    expect(accountMeta(card, { defaultAccountId: null, today: "2026-12-25" })).toBe("MYR · due 24 Jan");
  });

  it("clamps a day that does not exist in the month", () => {
    const c = acct({ id: "c", type: "debt", due_day: 31 });
    expect(accountMeta(c, { defaultAccountId: null, today: "2026-02-10" })).toBe("MYR · due 28 Feb");
  });

  it("is just the currency for cash or a card without a due day", () => {
    expect(accountMeta(acct({ id: "x", currency: "USD" }), { defaultAccountId: null, today: "2026-12-10" })).toBe("USD");
    expect(accountMeta(acct({ id: "y", type: "credit_card" }), { defaultAccountId: null, today: "2026-12-10" })).toBe("MYR");
  });
});
