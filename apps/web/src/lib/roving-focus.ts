import type { KeyboardEvent } from "react";

/** The radios of a group that can take focus, in document order. */
function radios(group: HTMLElement): HTMLElement[] {
  return Array.from(
    group.querySelectorAll<HTMLElement>('[role="radio"]:not([disabled])')
  );
}

/**
 * The index focus moves to for a key, or null for a key that does not move
 * it. Arrows step (and wrap), Home and End jump. `columns` makes Up and Down
 * step a whole row in a grid.
 */
export function nextIndex(
  key: string,
  current: number,
  count: number,
  columns = 1
): number | null {
  if (count === 0) return null;
  const wrap = (i: number) => ((i % count) + count) % count;
  switch (key) {
    case "ArrowRight":
      return wrap(current + 1);
    case "ArrowLeft":
      return wrap(current - 1);
    case "ArrowDown":
      if (columns === 1) return wrap(current + 1);
      return current + columns < count ? current + columns : current;
    case "ArrowUp":
      if (columns === 1) return wrap(current - 1);
      return current - columns >= 0 ? current - columns : current;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/**
 * Arrow-key focus movement for a radio group whose radios are buttons with
 * one tab stop: Tab enters the group, the arrows move within it, and Enter
 * or Space picks. Focus moves without picking, so browsing never changes
 * the choice by accident.
 */
export function moveFocus(
  e: KeyboardEvent<HTMLElement>,
  group: HTMLElement | null,
  columns = 1
) {
  if (!group || e.altKey || e.ctrlKey || e.metaKey) return;
  const items = radios(group);
  const current = items.indexOf(document.activeElement as HTMLElement);
  if (current === -1) return;
  const next = nextIndex(e.key, current, items.length, columns);
  if (next === null) return;
  e.preventDefault();
  items[next]?.focus();
}
