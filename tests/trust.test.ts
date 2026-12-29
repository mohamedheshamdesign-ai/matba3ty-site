import { describe, expect, it } from "vitest";
import { isCartItem } from "../src/components/v2/cart";
import { bundleFor } from "../src/lib/bundles";
import { defaultCategories, sectors } from "../src/lib/categories";
import { startingPriceInfo } from "../src/lib/discovery";
import { visibleHomeFaq } from "../src/lib/home-faq";
import { listingPage } from "../src/lib/listing";
import { shownStart } from "../src/lib/price-approval";
import { publicCatalog } from "../src/lib/pricing";
import { proofFor, publicReviews, publicWork, WORK_MINIMUM } from "../src/lib/proof";
import { cleanProductionState, normalizeStoredConfig } from "../src/lib/production-initialization";
import { reviewSchema, settingsSchema, workSchema, type ShopConfig } from "../src/lib/schema";
import { approvedTime, DELIVER_DEFAULT, PAY_DEFAULT, trustAnswers } from "../src/lib/trust";

const shop = (change: (config: ShopConfig) => void = () => {}) => {
  const { config } = cleanProductionState();
  change(config);
  return config;
};
const job = (id: string, over = {}) => workSchema.parse({ id, photo: "business-cards-printing-egypt-main", name: `شغل ${id}`, permission: true, ...over });

describe("trust texts", () => {
  it("say how things are agreed until the owner writes them", () => {
    const { settings } = publicCatalog(shop());
    expect(trustAnswers(settings)).toMatchObject({ pay: PAY_DEFAULT, deliver: DELIVER_DEFAULT });
    for (const key of ["hours", "phone", "mapUrl", "registration", "replyTime", "paymentNote", "reprintNote"] as const)
      expect(settings[key]).toBe("");
    // No number: a default may never promise a day, a price or a refund.
    expect(Object.values(trustAnswers(settings)).join(" ")).not.toMatch(/\d|مجان|ضمان|استرجاع/);
  });
  it("the owner's words replace them everywhere", () => {
    const { settings } = publicCatalog(shop((config) => { config.settings.paymentNote = "نص الحساب مقدم"; }));
    expect(trustAnswers(settings, 3).pay).toBe("نص الحساب مقدم");
    const answer = (note?: string) => visibleHomeFaq(undefined, null, note).find((item) => item.question === "أدفع إزاي؟")!.answer;
    expect(answer(settings.paymentNote)).toBe("نص الحساب مقدم. الموقع نفسه مش بياخد أي فلوس.");
    expect(answer("")).toContain(PAY_DEFAULT);
    // Not every product has a price and not every governorate has a fee.
    expect(trustAnswers(settings, 3).deliver).toContain("غير كده بنأكدها معاك على واتساب");
    expect(trustAnswers(settings, 3).deliver).toContain("لما تختار محافظتك");
  });
  it("a map link is https and a phone is a phone", () => {
    const { mapUrl, phone } = settingsSchema.shape;
    expect(mapUrl.safeParse("javascript:alert(1)").success).toBe(false);
    expect(mapUrl.safeParse("http://maps.example").success).toBe(false);
    expect(mapUrl.safeParse("https://maps.app.goo.gl/x").success).toBe(true);
    expect(phone.safeParse("0100 000 0000").success).toBe(true);
    expect(phone.safeParse("كلمنا").success).toBe(false);
  });
  it("only an approved printing time stands beside a price", () => {
    expect(approvedTime({ categoryId: "cards", slug: "business-cards" })).toBe("24–48 ساعة");
    expect(approvedTime({ categoryId: "packaging", slug: "pizza-boxes" })).toBeUndefined();
    expect(approvedTime({ categoryId: "packaging", slug: "pizza-boxes" }, { turnaroundText: "أسبوع" })).toBe("أسبوع");
  });
});

describe("real work and reviews", () => {
  it("are never seeded", () => {
    const catalog = publicCatalog(shop());
    expect(catalog.work).toEqual([]);
    expect(catalog.reviews).toEqual([]);
  });
  it("work waits for three photos with permission", () => {
    const work = [job("a"), job("b"), job("c", { permission: false }), job("d", { visible: false }), job("e", { photo: "" })];
    expect(publicWork(shop((config) => { config.work = work; }))).toEqual([]);
    const shown = publicWork(shop((config) => { config.work = [...work, job("f", { productId: "business-cards" })]; }));
    expect(shown.map((item) => item.id)).toEqual(["a", "b", "f"]);
    expect(shown).toHaveLength(WORK_MINIMUM);
    expect(shown[2].slug).toBe("business-cards");
    expect(JSON.stringify(shown)).not.toContain("permission");
    expect(proofFor({ work: shown, reviews: [] }, "business-cards").work[0].id).toBe("f");
  });
  it("a review needs its words, name, source and permission", () => {
    const full = { id: "r", name: "أحمد", text: "شغل نضيف", source: "واتساب", permission: true };
    const reviews = [full, { ...full, id: "s", source: "" }, { ...full, id: "t", permission: false }, { ...full, id: "u", text: "" }]
      .map((item) => reviewSchema.parse(item));
    expect(publicReviews(shop((config) => { config.reviews = reviews; })).map((item) => item.id)).toEqual(["r"]);
  });
  it("are read back as they were saved", () => {
    const saved = shop((config) => { config.work = [job("a")]; config.reviews = [reviewSchema.parse({ id: "r", name: "عميل" })]; });
    const read = normalizeStoredConfig(JSON.parse(JSON.stringify(saved)));
    expect(read.work).toEqual(saved.work);
    expect(read.reviews).toEqual(saved.reviews);
  });
  it("survive the repair of a damaged record", () => {
    const damaged = { ...shop((config) => { config.work = [job("a")]; }), sizes: [{ id: "bad" }] };
    expect(normalizeStoredConfig(damaged).work.map((item) => item.id)).toEqual(["a"]);
  });
});

describe("ready sets", () => {
  const approve = (config: ShopConfig, ids: string[]) => {
    for (const product of config.products.filter((item) => ids.includes(item.id))) {
      product.seededPrice = false;
      product.approvedPrice = String(shownStart(config, product)!.price);
    }
  };
  const open = (change?: (config: ShopConfig) => void) => publicCatalog(shop(change), true);
  const cafe = ["printing-menus", "printing-stickers", "thank-you"];

  it("stay away until every price in them is approved", () => {
    expect(bundleFor(open(), "restaurants")).toBeUndefined();
    expect(bundleFor(open((config) => approve(config, cafe.slice(1))), "restaurants")).toBeUndefined();
  });
  it("cost exactly what their items cost, and fit the cart", () => {
    const catalog = open((config) => approve(config, cafe));
    const bundle = bundleFor(catalog, "restaurants")!;
    expect(bundle.items.map((item) => item.id)).toEqual(cafe);
    for (const item of bundle.items) {
      const product = [...catalog.products, ...catalog.inquiries].find((entry) => entry.id === item.id)!;
      expect(item.price).toBe(startingPriceInfo(product)!.price);
      expect(isCartItem({ ...item.line, key: "k", name: item.name, options: item.options, fileName: "", price: String(item.price) })).toBe(true);
    }
    expect(bundle.total).toBe(bundle.items.reduce((sum, item) => sum + item.price, 0));
    expect(listingPage(catalog, { sector: "restaurants" }).bundle?.name).toBe("باقة الكافيه");
    expect(listingPage(catalog, { sector: "exhibitions" }).bundle).toBeUndefined();
  });
  it("a sector never shares a category's name", () => {
    const names = defaultCategories.map((item) => item.name);
    for (const sector of sectors) expect(names).not.toContain(sector.name);
  });
});
