import { formatCentsPlain } from "@/lib/money-expr";

/**
 * What an amount field shows for a value in cents. Zero shows as an empty
 * field (the "0.00" is a placeholder), so the first keystroke is the amount
 * rather than an edit of a literal "0.00" the user has to clear first.
 */
export function amountDisplay(cents: number): string {
  return cents === 0 ? "" : formatCentsPlain(cents);
}

/**
 * Whether a tap is still on its way to its click: it started (pointerdown)
 * less than `windowMs` ago and its click has not been seen (`startedAt` is
 * cleared on click). A long press or a scroll never clicks, hence the window.
 */
export function tapPending(startedAt: number | null, now: number, windowMs = 1000): boolean {
  return startedAt !== null && now - startedAt < windowMs;
}

interface PointerSource {
  addEventListener(type: string, listener: () => void, options?: AddEventListenerOptions): void;
  removeEventListener(type: string, listener: () => void, options?: EventListenerOptions): void;
}

/**
 * Runs `fn` once the tap that is in progress has finished, or right away when
 * no pointer is down. Hiding something on blur moves the content below it
 * between pointerdown and click, so the click lands somewhere else (or
 * nowhere) and the tap is lost; waiting for the click keeps the layout still
 * until the tap has done its job.
 */
export function afterTapEnds(
  source: PointerSource,
  pointerIsDown: boolean,
  fn: () => void,
  fallbackMs = 800
): () => void {
  if (!pointerIsDown) {
    fn();
    return () => {};
  }
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    source.removeEventListener("click", onEnd, { capture: true });
    source.removeEventListener("pointercancel", onEnd, { capture: true });
    clearTimeout(timer);
    // After the click's own handlers have run.
    setTimeout(fn, 0);
  };
  const onEnd = () => run();
  source.addEventListener("click", onEnd, { capture: true });
  source.addEventListener("pointercancel", onEnd, { capture: true });
  // A tap that never turns into a click (drag, scroll) still hides it.
  const timer = setTimeout(run, fallbackMs);
  return () => {
    done = true;
    source.removeEventListener("click", onEnd, { capture: true });
    source.removeEventListener("pointercancel", onEnd, { capture: true });
    clearTimeout(timer);
  };
}
