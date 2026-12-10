import { describe, expect, it, vi } from "vitest";
import {
  getQuickAddMemory,
  localDay,
  openingPreset,
  rememberQuickAdd,
  resetQuickAddMemory,
  subscribeQuickAddMemory,
  type QuickAddMemory,
} from "./quick-add-memory";

const mem: QuickAddMemory = {
  type: "income",
  accountId: "a1",
  fromAccountId: "a1",
  date: "2026-12-08",
  savedOn: "2026-12-10",
};

describe("openingPreset", () => {
  it("defaults to an expense today on the default account with no memory", () => {
    expect(
      openingPreset(null, { via: "plus", defaultAccountId: "d", today: "2026-12-10" }),
    ).toMatchObject({ type: "expense", date: "2026-12-10", accountId: "d" });
  });

  it("add another keeps type, accounts and date", () => {
    const p = openingPreset(mem, { via: "addAnother", defaultAccountId: "d", today: "2026-12-10" });
    expect(p).toEqual({ type: "income", accountId: "a1", fromAccountId: "a1", date: "2026-12-08" });
  });

  it("plus keeps type and date but drops the accounts", () => {
    const p = openingPreset(mem, { via: "plus", defaultAccountId: "d", today: "2026-12-10" });
    expect(p.type).toBe("income");
    expect(p.date).toBe("2026-12-08");
    expect(p.accountId).toBeUndefined();
    expect(p.fromAccountId).toBeUndefined();
  });

  it("does not reuse a date remembered on an earlier day", () => {
    const p = openingPreset(mem, { via: "addAnother", today: "2026-12-11" });
    expect(p.date).toBe("2026-12-11");
    expect(p.type).toBe("income");
  });
});

describe("store", () => {
  it("notifies subscribers and exposes the latest memory", () => {
    resetQuickAddMemory();
    const cb = vi.fn();
    const off = subscribeQuickAddMemory(cb);
    rememberQuickAdd(mem);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(getQuickAddMemory()).toEqual(mem);
    off();
    rememberQuickAdd({ ...mem, type: "expense" });
    expect(cb).toHaveBeenCalledTimes(1);
  });
});

describe("localDay", () => {
  it("formats the local calendar day with padding", () => {
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});
