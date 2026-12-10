import { expect, type Locator, type Page } from "@playwright/test";

/** Pick an option of a Radix/ShadCN Select by its trigger and the option text. */
export async function pickOption(
  page: Page,
  trigger: Locator,
  option: string | RegExp
) {
  await trigger.click();
  await page.getByRole("option", { name: option }).first().click();
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Pick an account in the quick-add AccountField: click its trigger button
 * (`#tx-account`, `#tx-from-account`, `#tx-to-account`), then the account's
 * radio in the picker (popover on desktop, bottom sheet on phones). The star
 * button ("Make <name> the default account") is a button, not a radio.
 */
export async function pickAccount(page: Page, trigger: Locator, name: string | RegExp) {
  await trigger.click();
  const matcher =
    typeof name === "string" ? new RegExp(`^${escapeRe(name)}(?![A-Za-z0-9])`) : name;
  await page.getByRole("radio", { name: matcher }).first().click();
  // The picker closes and the trigger shows the chosen account.
  await expect(trigger).toContainText(typeof name === "string" ? name : matcher);
}

/**
 * Pick a category from the full searchable list behind the "All categories" tile
 * (a popover on desktop, a bottom sheet on phones).
 */
export async function pickCategoryFromSearch(page: Page, dlg: Locator, name: string) {
  await dlg.getByRole("button", { name: "All categories" }).click();
  await page.getByPlaceholder(/Find a category|Search categories/).fill(name);
  await page.getByRole("option", { name: new RegExp(`(^|\\s)${escapeRe(name)}$`) }).first().click();
}

/** The category tile radio for a name in the quick grid. */
export function categoryTile(dlg: Locator, name: string): Locator {
  return dlg.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name });
}

/** The primary submit button of the quick-add dialog (label names amount and account). */
export function saveButton(dlg: Locator, kind: "save" | "transfer" = "save"): Locator {
  return dlg.getByRole("button", { name: kind === "save" ? /^Save [^a]/ : /^Transfer / });
}

/** Wait for the persistent "Saved ..." toast of the quick-add dialog. */
export async function expectSavedToast(page: Page, text: string | RegExp = /^Saved /) {
  await expect(page.getByRole("status").filter({ hasText: text }).first()).toBeVisible();
}

/** Format cents like the app does for en-MY money, e.g. 123450 -> "1,234.50". */
export function fmt(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toLocaleString("en-US");
  return `${sign}${whole}.${String(abs % 100).padStart(2, "0")}`;
}

/**
 * Fill a DateInput (components/ui/date-input.tsx): it is a text field that
 * reads dd/mm/yyyy, whatever the locale, and emits ISO.
 */
export async function fillDate(input: Locator, iso: string) {
  const [y, m, d] = iso.split("-");
  await input.fill(`${d}/${m}/${y}`);
  await input.blur();
}

/** Today as yyyy-mm-dd in UTC (the suite runs the browser in UTC). */
export function isoDay(daysAgo = 0): string {
  return new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
}

/** Wait for a toast containing the text (Sonner). */
export async function expectToast(page: Page, text: string | RegExp) {
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();
}

/**
 * The quick-add dialog itself. Not `getByRole("dialog")`: the account, date and
 * category pickers are popovers with role dialog that overlap it while they
 * animate out, which makes a bare role locator ambiguous (strict mode).
 */
export function quickAddDialog(page: Page): Locator {
  return page.locator('[data-slot="dialog-content"]').filter({
    has: page.locator("#tx-amount"),
  });
}

/** Open the add-transaction dialog from the page (desktop button or tab bar +). */
export async function openAddTransaction(page: Page) {
  const header = page.getByRole("button", { name: /^New\b/ });
  if (await header.isVisible().catch(() => false)) {
    await header.click();
  } else {
    await page.getByRole("button", { name: /add|new transaction/i }).first().click();
  }
  const dialog = quickAddDialog(page);
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Assert the mouse wheel over `list` scrolls it (it must overflow first). */
export async function expectWheelScrolls(page: Page, list: Locator) {
  await expect(list).toBeVisible();
  const overflow = await list.evaluate((e) => e.scrollHeight - e.clientHeight);
  expect(overflow, "the list overflows, so there is something to scroll").toBeGreaterThan(20);
  const box = await list.boundingBox();
  if (!box) throw new Error("list has no box");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 300);
  await expect.poll(() => list.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
}

/** Swipe up on `list` with real touch events and assert it scrolled. */
export async function expectTouchScrolls(page: Page, list: Locator) {
  await expect(list).toBeVisible();
  // Let the sheet finish sliding in, or the swipe lands on a moving target.
  await list.evaluate((e) =>
    Promise.all(
      (e.closest('[role="dialog"]') ?? e).getAnimations({ subtree: true }).map((a) => a.finished)
    )
  );
  const overflow = await list.evaluate((e) => e.scrollHeight - e.clientHeight);
  expect(overflow, "the list overflows, so there is something to scroll").toBeGreaterThan(20);
  const box = await list.boundingBox();
  if (!box) throw new Error("list has no box");
  const cdp = await page.context().newCDPSession(page);
  const x = box.x + box.width / 2;
  const from = box.y + box.height * 0.8;
  const to = box.y + box.height * 0.2;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: from }] });
  for (let i = 1; i <= 12; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: from + ((to - from) * i) / 12 }],
    });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  await expect.poll(() => list.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
}
