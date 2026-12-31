import { expect, type APIRequestContext, type BrowserContext, type Locator, type Page } from "@playwright/test";

type Group = { id: string; defaultValueId: string; values: { id: string }[] };

/** One pick per customer choice, as the shop sends it. */
export async function picks(request: APIRequestContext, productId: string, wanted: Record<string, string> = {}) {
  const catalog = await (await request.get("/api/v1/catalog")).json();
  const product = [...catalog.products, ...(catalog.inquiries ?? [])]
    .find((item: { id: string }) => item.id === productId);
  return (product.customerChoices as Group[]).map((group) => ({
    groupId: group.id, valueId: wanted[group.id] ?? group.defaultValueId,
  }));
}

/** Saves measuring settings the way the dashboard does. Without a change it
 * puts back a shop that measures nothing, as every other test expects. */
export async function setTracking(employee: BrowserContext, change: Record<string, unknown> = {}) {
  const now = await (await employee.request.get("/api/v1/admin/tracking")).json();
  const saved = await employee.request.patch("/api/v1/admin/tracking", {
    headers: { Origin: new URL((await employee.request.get("/api/v1/catalog")).url()).origin }, data: { settings: change, version: now.version },
  });
  expect(saved.status()).toBe(200);
}
/** Numbers in the right shape that belong to nobody. */
export const fakePlatforms = {
  meta: { enabled: true, ids: ["1234567890123456"] },
  ga4: { enabled: true, ids: ["G-FAKE12345"] },
  tiktok: { enabled: true, ids: ["FAKEFAKEFAKEFAKE1234"] },
};

/** Waits until the page answers to typing. Text typed before that is thrown
 * away when the page wakes up. */
export async function awake(field: Locator) {
  await expect.poll(() => field.evaluate((node) => Object.keys(node).some((key) => key.startsWith("__reactProps")))).toBe(true);
}

/** Shows the dashboard side list, which a phone keeps behind a button. */
export async function openMenu(page: Page) {
  await expect(page.locator(".admin-main")).toBeVisible();
  const menu = page.locator(".admin-menu-button");
  if (await menu.isVisible() && await menu.getAttribute("aria-expanded") === "false") await menu.click();
}

const places: Record<string, string[]> = {
  "الطلبات": ["leads", "orders", "quotations", "production", "pos"],
  "العملاء": ["customers"],
  "المنتجات": ["products", "prices", "choiceGroups", "categories", "starters"],
  "العروض": ["offers"],
  "شكل المتجر": ["storefront", "work", "reviews"],
  "الفلوس": ["money", "stock", "reports"],
};

/** Opens a dashboard section on a phone or a desktop: its place in the side
 * list first, then its tab (or its row on the settings page). */
export async function openSection(page: Page, id: string) {
  await openMenu(page);
  const place = Object.keys(places).find((name) => places[name].includes(id)) ?? "الإعدادات";
  await page.locator("#admin-navigation a[data-section]").filter({ hasText: place }).click();
  const tab = page.locator(`#main a[data-section="${id}"]`).first();
  if (await page.locator("#main").getAttribute("data-tab") !== id && await tab.isVisible()) await tab.click();
}

/** Opens one quotation from the list and returns its page. */
export async function openQuote(page: Page, number: string) {
  await openSection(page, "quotations");
  const record = page.locator("article.brief").filter({ hasText: number });
  if (!(await record.isVisible())) await page.getByRole("link", { name: new RegExp(`عرض ${number}`) }).first().click();
  await expect(record).toBeVisible();
  return record;
}

/** Answers the dashboard's own question; by default with the button that does it. */
export async function answer(page: Page, yes = true) {
  const box = page.getByRole("alertdialog");
  await expect(box).toBeVisible();
  await box.getByRole("button").nth(yes ? 0 : 1).click();
  await expect(box).toHaveCount(0);
}

/** Uses the 3-dot menu of one table row. */
export async function rowAction(page: Page, row: string | RegExp, action: string) {
  await page.getByRole("button", { name: row }).first().click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

export const openOrder = (page: Page, number: string) =>
  rowAction(page, `إجراءات الطلب ${number}`, "فتح التفاصيل والتعديل");

/** The production page opens on the board; the filters live in the list. */
export async function openWorkList(page: Page) {
  await openSection(page, "production");
  await page.getByRole("button", { name: "قايمة", exact: true }).click();
}
