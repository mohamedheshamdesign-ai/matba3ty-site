"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, requireUser } from "@/lib/auth";
import { get, nowIso, run } from "@/lib/db";
import { getProductById } from "@/lib/catalog";
import { resolveProductPricing } from "@/lib/product-pricing";
import { formString } from "@/lib/validation";

export async function updateProductAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = formString(formData, "id", 64);
  const product = getProductById(id);
  if (!product) redirect("/admin/products");

  const name = formString(formData, "name_ar", 160);
  const slug = formString(formData, "slug", 120).toLowerCase();
  const categoryId = formString(formData, "category_id", 64);
  const pricingRuleId = formString(formData, "pricing_rule_id", 64);
  const pricingMode = formString(formData, "pricing_mode", 20);
  const unitLabel = formString(formData, "unit_label", 40) || "قطعة";
  const shortDescription = formString(formData, "short_description", 300);
  const description = formString(formData, "description", 4000);
  const optionsJson = formString(formData, "options_json", 20000);
  const sortOrder = Number(formString(formData, "sort_order", 10) || 0);
  const active = formData.get("active") === "on" ? 1 : 0;
  const featured = formData.get("featured") === "on" ? 1 : 0;

  const fail: (code: string) => never = (code) =>
    redirect(`/admin/products/${product.id}?error=${code}`);

  if (name.length < 2) fail("name");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) fail("slug");
  if (pricingMode !== "direct" && pricingMode !== "quote") fail("mode");
  if (!Number.isFinite(sortOrder) || sortOrder < 0) fail("sort");

  // Only admins may change how a product is priced. Linking a published rule
  // or switching to "direct" exposes real prices to customers, which is the
  // same commercial decision as publishing the rule itself.
  const pricing = resolveProductPricing({
    role: user.role,
    submittedMode: pricingMode,
    submittedRuleId: pricingRuleId || null,
    current: product,
  });
  if (!pricing.ok) fail("forbidden");
  const effectivePricingMode = pricing.mode;
  const effectivePricingRuleId = pricing.ruleId;

  try {
    const parsed = JSON.parse(optionsJson || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) fail("options");
  } catch {
    fail("options");
  }

  const duplicate = get<{ id: string }>(
    "SELECT id FROM products WHERE slug = ? AND id <> ?",
    slug,
    product.id,
  );
  if (duplicate) fail("slug-taken");

  if (categoryId) {
    const category = get<{ id: string }>("SELECT id FROM categories WHERE id = ?", categoryId);
    if (!category) fail("category");
  }
  if (pricingRuleId) {
    const rule = get<{ id: string }>("SELECT id FROM pricing_rules WHERE id = ?", pricingRuleId);
    if (!rule) fail("rule");
  }

  run(
    `UPDATE products
     SET name_ar = ?, slug = ?, category_id = ?, short_description = ?, description = ?,
         unit_label = ?, pricing_mode = ?, pricing_rule_id = ?, options_json = ?,
         active = ?, featured = ?, sort_order = ?, updated_at = ?
     WHERE id = ?`,
    name,
    slug,
    categoryId || null,
    shortDescription || null,
    description || null,
    unitLabel,
    effectivePricingMode,
    effectivePricingRuleId,
    optionsJson,
    active,
    featured,
    Math.trunc(sortOrder),
    nowIso(),
    product.id,
  );

  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "product.update",
    entity: "product",
    entityId: product.id,
    details: {
      slug,
      active,
      pricingMode: effectivePricingMode,
      pricingRuleId: effectivePricingRuleId,
    },
  });
  revalidatePath("/admin/products");
  revalidatePath(`/admin/products/${product.id}`);
  revalidatePath("/products");
  revalidatePath(`/products/${slug}`);
  redirect(`/admin/products/${product.id}?saved=1`);
}

export async function createProductAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const name = formString(formData, "name_ar", 160);
  const slug = formString(formData, "slug", 120).toLowerCase();
  const categoryId = formString(formData, "category_id", 64);
  const pricingRuleId = formString(formData, "pricing_rule_id", 64);
  const pricingMode = formString(formData, "pricing_mode", 20);
  const unitLabel = formString(formData, "unit_label", 40) || "قطعة";
  const shortDescription = formString(formData, "short_description", 300);
  const description = formString(formData, "description", 4000);
  const optionsJson = formString(formData, "options_json", 20000) || "{}";
  const sortOrder = Number(formString(formData, "sort_order", 10) || 0);
  const active = formData.get("active") === "on" ? 1 : 0;
  const featured = formData.get("featured") === "on" ? 1 : 0;

  const fail: (code: string) => never = (code) =>
    redirect(`/admin/products/new?error=${code}`);
  if (name.length < 2) fail("name");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) fail("slug");
  if (pricingMode !== "direct" && pricingMode !== "quote") fail("mode");
  if (!Number.isFinite(sortOrder) || sortOrder < 0) fail("sort");

  // Staff cannot create a directly-priced product; that stays an admin action.
  const createdPricing = resolveProductPricing({
    role: user.role,
    submittedMode: pricingMode,
    submittedRuleId: pricingRuleId || null,
  });
  if (!createdPricing.ok) fail("forbidden");

  try {
    const parsed = JSON.parse(optionsJson);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) fail("options");
  } catch {
    fail("options");
  }

  if (get("SELECT id FROM products WHERE slug = ?", slug)) fail("slug-taken");
  if (categoryId && !get("SELECT id FROM categories WHERE id = ?", categoryId)) {
    fail("category");
  }
  if (pricingRuleId && !get("SELECT id FROM pricing_rules WHERE id = ?", pricingRuleId)) {
    fail("rule");
  }

  const id = crypto.randomUUID();
  const now = nowIso();
  run(
    `INSERT INTO products
      (id, slug, category_id, name_ar, short_description, description, unit_label,
       pricing_mode, pricing_rule_id, options_json, active, featured, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    slug,
    categoryId || null,
    name,
    shortDescription || null,
    description || null,
    unitLabel,
    createdPricing.mode,
    createdPricing.ruleId,
    optionsJson,
    active,
    featured,
    Math.trunc(sortOrder),
    now,
    now,
  );

  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "product.create",
    entity: "product",
    entityId: id,
    details: { slug, active, pricingMode },
  });
  revalidatePath("/admin/products");
  revalidatePath("/products");
  redirect(`/admin/products/${id}?saved=created`);
}
