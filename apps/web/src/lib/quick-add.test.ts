import { describe, expect, it } from "vitest";
import { contextLine, payFullBalance, saveButtonLabel, shortcutKeys } from "./quick-add";

describe("saveButtonLabel", () => {
  it("names the amount and the account for an expense", () => {
    expect(
      saveButtonLabel({ type: "expense", amount: 1250, currency: "MYR", accountName: "DBS Everyday" })
    ).toMatch(/^Save RM\s?12\.50 · DBS Everyday$/);
  });

  it("marks income with a plus", () => {
    expect(saveButtonLabel({ type: "income", amount: 10000, currency: "MYR", accountName: "DBS" })).toMatch(
      /^Save \+RM\s?100\.00 · DBS$/
    );
  });

  it("falls back to the verb before an amount is typed", () => {
    expect(saveButtonLabel({ type: "expense", amount: 0, currency: "MYR", accountName: "DBS" })).toBe(
      "Save expense · DBS"
    );
  });

  it("says Transfer without an account: From and To are on screen", () => {
    expect(saveButtonLabel({ type: "transfer", amount: 50000, currency: "MYR", accountName: "DBS" })).toMatch(
      /^Transfer RM\s?500\.00$/
    );
  });

  it("does not show the amount when balances are hidden", () => {
    expect(
      saveButtonLabel({ type: "expense", amount: 1250, currency: "MYR", accountName: "DBS", masked: true })
    ).not.toContain("12.50");
  });

  it("shows progress while saving", () => {
    expect(saveButtonLabel({ type: "transfer", amount: 1, currency: "MYR", submitting: true })).toBe("Transferring…");
  });
});

describe("contextLine", () => {
  it("shows category and date, since the button has the account", () => {
    expect(contextLine({ type: "expense", categoryName: "Dining", dateLabel: "Today" })).toBe("Dining · Today");
  });

  it("says when nothing is categorised", () => {
    expect(contextLine({ type: "expense", dateLabel: "Yesterday" })).toBe("No category · Yesterday");
  });

  it("shows the route for a transfer", () => {
    expect(contextLine({ type: "transfer", fromName: "DBS", toName: "Amex", dateLabel: "Today" })).toBe(
      "DBS → Amex · Today"
    );
  });
});

describe("shortcutKeys", () => {
  it("uses glyphs on a Mac", () => {
    expect(shortcutKeys("MacIntel").mod).toBe("⌘");
  });

  it("uses words on Windows and Linux", () => {
    expect(shortcutKeys("Win32")).toEqual({ mod: "Ctrl", shift: "Shift", enter: "Enter" });
    expect(shortcutKeys("Linux x86_64").mod).toBe("Ctrl");
  });
});

describe("payFullBalance", () => {
  it("fills the amount with what is owed when currencies match", () => {
    expect(payFullBalance({ cardBalance: 184230, cardCurrency: "MYR", fromCurrency: "MYR" })).toEqual({
      amount: 184230,
    });
  });

  it("offers nothing when the card owes nothing", () => {
    expect(payFullBalance({ cardBalance: 0, cardCurrency: "MYR", fromCurrency: "MYR" })).toBeNull();
    expect(payFullBalance({ cardBalance: -500, cardCurrency: "MYR", fromCurrency: "MYR" })).toBeNull();
  });

  it("pays a card in another currency: the card receives its balance, the sent amount follows the rate", () => {
    // USD wallet paying a MYR card at 1 USD = 4.5 MYR.
    expect(payFullBalance({ cardBalance: 45000, cardCurrency: "MYR", fromCurrency: "USD", rate: 4.5 })).toEqual({
      amount: 10000,
      received: 45000,
    });
  });

  it("leaves the sent amount for the user when no rate is known", () => {
    expect(payFullBalance({ cardBalance: 45000, cardCurrency: "MYR", fromCurrency: "USD" })).toEqual({
      amount: 0,
      received: 45000,
    });
  });
});
