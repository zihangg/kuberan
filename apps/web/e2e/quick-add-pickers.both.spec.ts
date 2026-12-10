import { test, expect, uid } from "./lib/fixtures";
import {
  categoryTile,
  expectTouchScrolls,
  expectWheelScrolls,
  openAddTransaction,
  quickAddDialog,
  saveButton,
} from "./lib/ui";
import type { Api, Json } from "./lib/api";

/**
 * The pickers of the quick-add dialog open on top of it, outside its DOM. The
 * dialog's scroll lock once swallowed their wheel (desktop) and touch (phone)
 * scrolling, so these tests make each list overflow and scroll it for real.
 */

async function mkCategory(api: Api, name: string, parentId?: string): Promise<Json> {
  const r = await api.post("/api/v1/categories", {
    name,
    type: "expense",
    ...(parentId ? { parent_id: parentId } : {}),
  });
  return r.category as Json;
}

/** Enough expense categories that any category list overflows. */
async function mkFiller(api: Api, n = 14): Promise<Json[]> {
  const out: Json[] = [];
  for (let i = 0; i < n; i++) out.push(await mkCategory(api, uid("Fill")));
  return out;
}

async function cleanup(api: Api, cats: Json[]) {
  // Children first; a parent with children cannot go.
  for (const c of [...cats].reverse()) {
    await api.del(`/api/v1/categories/${c.id}`).catch(() => undefined);
  }
}

test.describe("quick add pickers", () => {
  test("the mouse wheel scrolls the category search and Paid from lists", async ({
    app,
    api,
    mkCash,
  }, info) => {
    test.skip(info.project.name !== "desktop", "mouse wheel: desktop only");
    const made = await mkFiller(api);
    try {
      for (let i = 0; i < 8; i++) await mkCash(uid("Wheel"), "MYR", 0);
      await app.setViewportSize({ width: 1440, height: 560 });
      await app.goto("/transactions");
      const dlg = await openAddTransaction(app);

      await dlg.getByRole("button", { name: "All categories" }).click();
      await expectWheelScrolls(app, app.locator("[cmdk-list]"));
      // Escape closes the list only, not the dialog under it.
      await app.keyboard.press("Escape");
      await expect(app.locator("[cmdk-list]")).toBeHidden();
      await expect(dlg).toBeVisible();

      // Arrow keys move between the quick tiles; Tab enters the group once.
      const tiles = dlg.getByRole("radiogroup", { name: "Category" }).getByRole("radio");
      await tiles.first().focus();
      await app.keyboard.press("ArrowRight");
      await expect(tiles.nth(1)).toBeFocused();
      await app.keyboard.press("ArrowDown");
      await expect(tiles.nth(5)).toBeFocused();

      await dlg.locator("#tx-account").click();
      const accounts = app
        .getByRole("dialog", { name: "Paid from" })
        .locator(".overflow-y-auto");
      await expectWheelScrolls(app, accounts);
    } finally {
      await cleanup(api, made);
    }
  });

  test("the desktop search ranks like the phone and names a child's parent", async ({
    app,
    api,
  }, info) => {
    test.skip(info.project.name !== "desktop", "popover: desktop only");
    const parent = await mkCategory(api, uid("Health"));
    const child = await mkCategory(api, uid("Dentist"), parent.id);
    const made = [parent, child];
    try {
      await app.goto("/transactions");
      const dlg = await openAddTransaction(app);
      await dlg.getByRole("button", { name: "All categories" }).click();
      const search = app.getByPlaceholder("Find a category");
      await expect(search).toBeFocused();
      // The search never matches a category's hidden id.
      await search.fill(String(child.id).slice(-6));
      await expect(app.getByText("No category matches")).toBeVisible();
      await search.fill(String(child.name).slice(0, 7));
      const options = app.getByRole("option");
      await expect(options.first()).toContainText(String(child.name));
      await expect(options.first()).toContainText(`in ${parent.name}`);
      await app.keyboard.press("Enter");
      await expect(
        dlg.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: child.name })
      ).toHaveAttribute("aria-checked", "true");
    } finally {
      await cleanup(api, made);
    }
  });

  test("find a category in the full list on a phone", async ({
    app,
    api,
    mkCash,
  }, info) => {
    test.skip(info.project.name !== "mobile", "bottom sheet: phones only");
    const made = await mkFiller(api);
    const parent = await mkCategory(api, uid("Home"));
    const child = await mkCategory(api, uid("Plumber"), parent.id);
    made.push(parent, child);
    try {
      const acc = await mkCash(uid("Sheet"), "MYR", 10_000);
      const desc = uid("leak");
      await app.goto("/");
      await app.getByRole("button", { name: "Add transaction" }).click();
      const dlg = quickAddDialog(app);
      await dlg.locator("#tx-amount").fill("80");
      await dlg.locator("#tx-description").fill(desc);

      await dlg.getByRole("button", { name: "All categories" }).click();
      const sheet = app.getByRole("dialog", { name: "Category" });
      const search = sheet.getByRole("searchbox", { name: "Search categories" });
      // Browsing first: the keyboard must not cover the list on open.
      await expect(sheet).toBeFocused();
      await expect(search).not.toBeFocused();
      const list = sheet.getByRole("radiogroup", { name: "Categories" });
      await expectTouchScrolls(app, list);
      // A child sits under its parent while browsing.
      await expect(list.getByRole("radio", { name: child.name })).toBeVisible();

      await search.fill(String(child.name).slice(0, 7).toLowerCase());
      const hit = list.getByRole("radio", { name: new RegExp(`${child.name}.*in ${parent.name}`) });
      await expect(hit).toBeVisible();
      await hit.click();
      await expect(sheet).toBeHidden();
      await expect(categoryTile(dlg, child.name)).toHaveAttribute("aria-checked", "true");

      // Reopened, the search is cleared and the choice is marked.
      await dlg.getByRole("button", { name: "All categories" }).click();
      await expect(search).toHaveValue("");
      await expect(list.getByRole("radio", { name: child.name })).toHaveAttribute(
        "aria-checked",
        "true"
      );
      await search.fill("zzzz-no-such");
      await expect(sheet.getByRole("status")).toContainText("No category matches");
      await sheet.getByRole("button", { name: "Clear search" }).last().click();
      await expect(search).toHaveValue("");
      await expect(search).toBeFocused();
      await sheet.getByRole("button", { name: "Close" }).click();
      await expect(dlg).toBeVisible();

      await dlg.locator("#tx-account").click();
      await app.getByRole("radio", { name: new RegExp(`^${acc.name}`) }).click();
      await saveButton(dlg).click();
      await expect(dlg).toBeHidden();
      const tx = (await api.transactions({ q: desc }))[0];
      expect(tx.category_id).toBe(child.id);
    } finally {
      await cleanup(api, made);
    }
  });
});
