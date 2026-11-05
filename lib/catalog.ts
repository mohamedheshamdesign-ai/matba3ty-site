import { all, get } from "@/lib/db";
import { escapeLike } from "@/lib/validation";

export type Category = {
  id: string;
  slug: string;
  name_ar: string;
  name_en: string | null;
  description: string | null;
  icon: string | null;
  sort_order: number;
  active: number;
};

export type Product = {
  id: string;
  slug: string;
  category_id: string | null;
  name_ar: string;
  name_en: string | null;
  short_description: string | null;
  description: string | null;
  image_url: string | null;
  unit_label: string;
  pricing_mode: "direct" | "quote";
  pricing_rule_id: string | null;
  options_json: string;
  active: number;
  featured: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type ProductWithCategory = Product & {
  category_name: string | null;
  category_slug: string | null;
  category_icon: string | null;
};

export function listCategories(activeOnly = true): Category[] {
  return all<Category>(
    `SELECT * FROM categories ${activeOnly ? "WHERE active = 1" : ""}
     ORDER BY sort_order ASC, name_ar ASC`,
  );
}

export function getCategoryBySlug(slug: string): Category | undefined {
  return get<Category>("SELECT * FROM categories WHERE slug = ?", slug);
}

export function getCategoryById(id: string): Category | undefined {
  return get<Category>("SELECT * FROM categories WHERE id = ?", id);
}

export type CategoryWithCounts = Category & {
  product_count: number;
  active_product_count: number;
};

/**
 * Categories plus how many products they hold. The storefront only advertises
 * categories that actually have at least one published product, so visitors
 * never land on an empty shelf straight from the home page.
 */
export function listCategoriesWithCounts(
  activeOnly = false,
): CategoryWithCounts[] {
  return all<CategoryWithCounts>(
    `SELECT c.*,
       (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS product_count,
       (SELECT COUNT(*) FROM products p
         WHERE p.category_id = c.id AND p.active = 1) AS active_product_count
     FROM categories c
     ${activeOnly ? "WHERE c.active = 1" : ""}
     ORDER BY c.sort_order ASC, c.name_ar ASC`,
  );
}

export function listProducts(options: {
  query?: string;
  categorySlug?: string;
  featured?: boolean;
  includeInactive?: boolean;
  limit?: number;
} = {}): ProductWithCategory[] {
  const where: string[] = [];
  const params: (string | number)[] = [];

  if (!options.includeInactive) where.push("p.active = 1");
  if (options.featured) where.push("p.featured = 1");
  if (options.categorySlug) {
    where.push("c.slug = ?");
    params.push(options.categorySlug);
  }
  if (options.query) {
    where.push(
      "(p.name_ar LIKE ? ESCAPE '\\' OR p.name_en LIKE ? ESCAPE '\\' OR p.short_description LIKE ? ESCAPE '\\')",
    );
    const like = `%${escapeLike(options.query)}%`;
    params.push(like, like, like);
  }

  const limit = Math.min(Math.max(options.limit ?? 60, 1), 200);
  return all<ProductWithCategory>(
    `SELECT p.*, c.name_ar AS category_name, c.slug AS category_slug, c.icon AS category_icon
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY p.featured DESC, p.sort_order ASC, p.created_at DESC
     LIMIT ${limit}`,
    ...params,
  );
}

export function getProductWithCategory(
  slug: string,
  includeInactive = false,
): ProductWithCategory | undefined {
  return get<ProductWithCategory>(
    `SELECT p.*, c.name_ar AS category_name, c.slug AS category_slug, c.icon AS category_icon
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.slug = ? ${includeInactive ? "" : "AND p.active = 1"}`,
    slug,
  );
}

export function getProductById(id: string): ProductWithCategory | undefined {
  return get<ProductWithCategory>(
    `SELECT p.*, c.name_ar AS category_name, c.slug AS category_slug, c.icon AS category_icon
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.id = ?`,
    id,
  );
}

export function isProductDirectReady(product: Product): boolean {
  if (product.pricing_mode !== "direct" || !product.pricing_rule_id) return false;
  const row = get<{ id: string }>(
    "SELECT id FROM pricing_rules WHERE id = ? AND status = 'published'",
    product.pricing_rule_id,
  );
  return Boolean(row);
}

export function listRelatedProducts(
  productId: string,
  categoryId: string | null,
  limit = 4,
): ProductWithCategory[] {
  if (categoryId) {
    return all<ProductWithCategory>(
      `SELECT p.*, c.name_ar AS category_name, c.slug AS category_slug, c.icon AS category_icon
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.active = 1 AND p.id <> ? AND p.category_id = ?
       ORDER BY p.sort_order ASC LIMIT ?`,
      productId,
      categoryId,
      limit,
    );
  }
  return listProducts({ limit }).filter((product) => product.id !== productId);
}
