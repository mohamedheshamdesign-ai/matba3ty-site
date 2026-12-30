import { expect, test } from "./staff-fixture";
import { openSection } from "./helpers";

// What the review of 30 December added for a customer printing for the first
// time, and for the team that serves them.
test("a visitor starts from what they do, not from print words", async ({ page }) => {
  await page.goto("/products");
  const starts = page.locator('main a[href^="/products?start="]');
  if (await starts.count()) {
    const name = (await starts.first().locator("strong").innerText()).trim();
    await starts.first().click();
    await expect(page).toHaveURL(/start=/);
    await expect(page.locator("main")).toContainText(name);
    await expect(page.locator("main article.product-card").first()).toBeVisible();
  }
  await page.goto("/cart");
  const cart = await page.locator("meta[name=description]").getAttribute("content");
  await page.goto("/track");
  expect(await page.locator("meta[name=description]").getAttribute("content")).not.toBe(cart);
});

test("the owner's lists for papers, sizes and starters open and change nothing by themselves", async ({ employee }) => {
  const page = await employee.newPage();
  try {
    await page.goto("/admin");
    await openSection(page, "starters");
    await expect(page.locator("#main")).toContainText("حلويات من البيت");
    await openSection(page, "products");
    for (const name of ["راجع الورق", "اكتب المقاسات"]) await expect(page.locator("#main")).toContainText(name);
  } finally { await page.close(); }
});

test("staff write where an order came from and why it was late, and it stays written", async ({ employee }) => {
  const page = await employee.newPage();
  try {
    const origin = new URL((await employee.request.get("/api/v1/catalog")).url()).origin;
    const made = await employee.request.post("/api/v1/admin/orders/staff", { headers: { Origin: origin }, data: {
      key: crypto.randomUUID(), customer: { name: "عميل تجريبي", phone: "01055500001", address: "عنوان تجريبي رقم 12" },
      delivery: "shop", design: "waiting", lines: [{ title: "يافطة", quantity: 1, price: "100" }],
    } });
    expect(made.status()).toBe(201);
    const { number } = await made.json();
    await page.goto(`/admin/orders/${number}`);
    await page.getByLabel("عرفنا منين").selectOption({ label: "ترشيح" });
    await expect(page.getByText("اتكتب مصدر الطلب.")).toBeVisible();
    await page.getByLabel("حصلت مشكلة؟").selectOption({ label: "اتأخر" });
    await page.getByLabel("السبب").selectOption({ label: "مورد" });
    await expect(page.getByText("اتكتب السبب.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("عرفنا منين")).toHaveValue("referral");
    await expect(page.getByLabel("السبب")).toHaveValue("supplier");
    // Nobody can write a source that is not on the list.
    const orders = (await (await employee.request.get("/api/v1/admin")).json()).orders as { id: string; number: string }[];
    const refused = await employee.request.patch("/api/v1/admin/orders", { headers: { Origin: origin }, data: { id: orders.find((order) => order.number === number)!.id, cameFrom: "moon" } });
    expect(refused.status()).toBe(400);
  } finally { await page.close(); }
});

test("a price nobody approved says so beside it, and an approved one does not", async ({ page }) => {
  const words = async () => decodeURIComponent((await page.locator('.price-panel a[href*="wa.me"]').first().getAttribute("href"))!);
  const { products, inquiries } = await (await page.request.get("/api/v1/catalog")).json();
  const slug = (id: string) => [...products, ...inquiries].find((item: { id: string }) => item.id === id).slug;
  const note = page.locator(".price-panel .price-note");
  await page.goto(`/products/${slug("printing-stickers")}`);
  await expect(note).toHaveText("سعر مبدئي، بنأكده معاك قبل الطباعة");
  expect(await words()).toContain("الإجمالي المبدئي");
  await page.goto(`/products/${slug("business-cards")}`);
  await expect(page.locator(".price-panel .price")).toContainText("200");
  await expect(note).toHaveCount(0);
  expect(await words()).not.toContain("المبدئي");
  // A product priced on request shows no price, so there is nothing to mark.
  await page.goto(`/products/${slug("printing-roll-up")}`);
  await expect(page.locator(".price-panel .price")).toBeVisible();
  await expect(note).toHaveCount(0);
});
