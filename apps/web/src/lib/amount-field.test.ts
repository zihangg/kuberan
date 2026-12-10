import { afterEach, describe, expect, it, vi } from "vitest";
import { afterTapEnds, amountDisplay, tapPending } from "./amount-field";

describe("amountDisplay", () => {
  it("shows zero as an empty field so typing starts a fresh amount", () => {
    expect(amountDisplay(0)).toBe("");
  });

  it("shows other amounts with two decimals", () => {
    expect(amountDisplay(1250)).toBe("12.50");
    expect(amountDisplay(5)).toBe("0.05");
  });
});

describe("afterTapEnds", () => {
  afterEach(() => vi.useRealTimers());

  it("runs at once when no pointer is down (keyboard Tab)", () => {
    const fn = vi.fn();
    afterTapEnds(new EventTarget(), false, fn);
    expect(fn).toHaveBeenCalledOnce();
  });

  it("waits for the tap's click before running, so the layout holds still", () => {
    vi.useFakeTimers();
    const doc = new EventTarget();
    const fn = vi.fn();
    afterTapEnds(doc, true, fn);
    vi.advanceTimersByTime(100);
    expect(fn).not.toHaveBeenCalled();
    doc.dispatchEvent(new Event("click"));
    vi.advanceTimersByTime(0);
    expect(fn).toHaveBeenCalledOnce();
    doc.dispatchEvent(new Event("click"));
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledOnce();
  });

  it("still runs when the tap turns into a scroll and never clicks", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    afterTapEnds(new EventTarget(), true, fn, 800);
    vi.advanceTimersByTime(801);
    expect(fn).toHaveBeenCalledOnce();
  });

  it("does nothing once cancelled (the field got focus back)", () => {
    vi.useFakeTimers();
    const doc = new EventTarget();
    const fn = vi.fn();
    const cancel = afterTapEnds(doc, true, fn);
    cancel();
    doc.dispatchEvent(new Event("click"));
    vi.advanceTimersByTime(2000);
    expect(fn).not.toHaveBeenCalled();
  });
});

describe("tapPending", () => {
  it("is false with no tap in flight (keyboard Tab)", () => {
    expect(tapPending(null, 5000)).toBe(false);
  });

  it("is true between a touch's pointerup and its click, when focus moves", () => {
    expect(tapPending(1000, 1120)).toBe(true);
  });

  it("gives up on a press that never clicked (a scroll or long press)", () => {
    expect(tapPending(1000, 2500)).toBe(false);
  });
});
