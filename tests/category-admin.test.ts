import test from "node:test";
import assert from "node:assert/strict";
import {
  CATEGORY_ICONS,
  isCategoryValid,
  resolveCategoryDelete,
  validateCategory,
} from "../lib/category-admin";

const base = {
  nameAr: "بطاقات عمل",
  slug: "business-cards",
  nameEn: "Business cards",
  description: "بطاقات عمل بهوية علامتك.",
  icon: "CreditCard",
  sortOrder: "10",
  active: true,
};

test("a well-formed category is accepted and normalized", () => {
  const result = validateCategory(base);
  assert.equal(isCategoryValid(result), true);
  if (!isCategoryValid(result)) return;
  assert.deepEqual(result.value, {
    nameAr: "بطاقات عمل",
    slug: "business-cards",
    nameEn: "Business cards",
    description: "بطاقات عمل بهوية علامتك.",
    icon: "CreditCard",
    sortOrder: 10,
    active: 1,
  });
});

test("empty optional fields become null and slug is lowercased", () => {
  const result = validateCategory({
    ...base,
    slug: "Business-Cards",
    nameEn: "",
    description: "",
    icon: "",
  });
  assert.equal(isCategoryValid(result), true);
  if (!isCategoryValid(result)) return;
  assert.equal(result.value.slug, "business-cards");
  assert.equal(result.value.nameEn, null);
  assert.equal(result.value.description, null);
  assert.equal(result.value.icon, null);
});

test("invalid categories are rejected field by field", () => {
  const cases: { patch: Partial<typeof base>; field: string }[] = [
    { patch: { nameAr: " " }, field: "nameAr" },
    { patch: { nameAr: "أ".repeat(81) }, field: "nameAr" },
    { patch: { slug: "Business Cards" }, field: "slug" },
    { patch: { slug: "bad--slug" }, field: "slug" },
    { patch: { slug: "" }, field: "slug" },
    { patch: { nameEn: "x".repeat(81) }, field: "nameEn" },
    { patch: { description: "x".repeat(301) }, field: "description" },
    { patch: { icon: "NotARealIcon" }, field: "icon" },
    { patch: { sortOrder: "-1" }, field: "sortOrder" },
    { patch: { sortOrder: "1.5" }, field: "sortOrder" },
    { patch: { sortOrder: "100001" }, field: "sortOrder" },
  ];

  for (const { patch, field } of cases) {
    const result = validateCategory({ ...base, ...patch });
    assert.equal(isCategoryValid(result), false, `expected ${field} to fail`);
    if (isCategoryValid(result)) continue;
    assert.ok(result.errors[field], `missing error for ${field}`);
  }
});

test("every advertised icon name validates", () => {
  for (const icon of CATEGORY_ICONS) {
    const result = validateCategory({ ...base, icon });
    assert.equal(isCategoryValid(result), true, `icon ${icon} rejected`);
  }
});

test("categories can only be deleted when empty and present", () => {
  assert.deepEqual(resolveCategoryDelete({ exists: true, productCount: 0 }), {
    ok: true,
  });
  assert.deepEqual(resolveCategoryDelete({ exists: true, productCount: 3 }), {
    ok: false,
    reason: "in-use",
  });
  assert.deepEqual(resolveCategoryDelete({ exists: false, productCount: 0 }), {
    ok: false,
    reason: "not-found",
  });
});
