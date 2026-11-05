"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, requireAdmin, requireUser } from "@/lib/auth";
import { isCategoryValid, resolveCategoryDelete, validateCategory } from "@/lib/category-admin";
import { get, nowIso, run } from "@/lib/db";
import { formString } from "@/lib/validation";

function readInput(formData: FormData) {
  return {
    nameAr: formString(formData, "name_ar", 80),
    slug: formString(formData, "slug", 80).toLowerCase(),
    nameEn: formString(formData, "name_en", 80),
    description: formString(formData, "description", 300),
    icon: formString(formData, "icon", 40),
    sortOrder: formString(formData, "sort_order", 10),
    active: formData.get("active") === "on",
  };
}

function revalidateStorefront(): void {
  revalidatePath("/");
  revalidatePath("/products");
  revalidatePath("/admin/categories");
}

export async function createCategoryAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const input = readInput(formData);
  const parsed = validateCategory(input);
  if (!isCategoryValid(parsed)) {
    redirect("/admin/categories/new?error=invalid");
  }

  if (get("SELECT id FROM categories WHERE slug = ?", parsed.value.slug)) {
    redirect("/admin/categories/new?error=slug-taken");
  }

  const id = crypto.randomUUID();
  const now = nowIso();
  run(
    `INSERT INTO categories
      (id, slug, name_ar, name_en, description, icon, sort_order, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    parsed.value.slug,
    parsed.value.nameAr,
    parsed.value.nameEn,
    parsed.value.description,
    parsed.value.icon,
    parsed.value.sortOrder,
    parsed.value.active,
    now,
    now,
  );

  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "category.create",
    entity: "category",
    entityId: id,
    details: { slug: parsed.value.slug, active: parsed.value.active },
  });
  revalidateStorefront();
  redirect(`/admin/categories/${id}?saved=created`);
}

export async function updateCategoryAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = formString(formData, "id", 64);
  const category = get<{ id: string }>("SELECT id FROM categories WHERE id = ?", id);
  if (!category) redirect("/admin/categories");

  const input = readInput(formData);
  const parsed = validateCategory(input);
  const fail = (code: string): never =>
    redirect(`/admin/categories/${id}?error=${code}`);
  if (!isCategoryValid(parsed)) {
    redirect(`/admin/categories/${id}?error=invalid`);
  }

  const duplicate = get<{ id: string }>(
    "SELECT id FROM categories WHERE slug = ? AND id <> ?",
    parsed.value.slug,
    id,
  );
  if (duplicate) fail("slug-taken");

  run(
    `UPDATE categories
     SET slug = ?, name_ar = ?, name_en = ?, description = ?, icon = ?,
         sort_order = ?, active = ?, updated_at = ?
     WHERE id = ?`,
    parsed.value.slug,
    parsed.value.nameAr,
    parsed.value.nameEn,
    parsed.value.description,
    parsed.value.icon,
    parsed.value.sortOrder,
    parsed.value.active,
    nowIso(),
    id,
  );

  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "category.update",
    entity: "category",
    entityId: id,
    details: { slug: parsed.value.slug, active: parsed.value.active },
  });
  revalidateStorefront();
  redirect(`/admin/categories/${id}?saved=1`);
}

export async function deleteCategoryAction(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const id = formString(formData, "id", 64);
  const category = get<{ id: string; name_ar: string }>(
    "SELECT id, name_ar FROM categories WHERE id = ?",
    id,
  );
  if (!category) redirect("/admin/categories");

  const used = get<{ c: number }>(
    "SELECT COUNT(*) AS c FROM products WHERE category_id = ?",
    id,
  );
  const decision = resolveCategoryDelete({
    exists: Boolean(category),
    productCount: used?.c ?? 0,
  });
  // Never orphan products: the owner should re-assign them first.
  if (!decision.ok && decision.reason === "in-use") {
    redirect(`/admin/categories/${id}?error=in-use`);
  }

  run("DELETE FROM categories WHERE id = ?", id);
  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "category.delete",
    entity: "category",
    entityId: id,
    details: { name: category.name_ar },
  });
  revalidateStorefront();
  redirect("/admin/categories?deleted=1");
}
