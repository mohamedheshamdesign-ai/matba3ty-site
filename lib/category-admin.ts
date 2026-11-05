/**
 * Validation for the category admin screens.
 *
 * Categories are shown to customers in navigation, so a bad slug or an
 * unsupported icon would break the storefront. Kept as a pure function so it
 * can be unit-tested without a server action.
 */
export const CATEGORY_ICONS = [
  "CreditCard",
  "FileText",
  "Tag",
  "Stethoscope",
  "Package",
  "ShoppingBag",
  "Maximize",
  "Gift",
  "PenTool",
  "BookOpen",
] as const;

export type CategoryIconName = (typeof CATEGORY_ICONS)[number];

export type CategoryInput = {
  nameAr: string;
  slug: string;
  nameEn: string;
  description: string;
  icon: string;
  sortOrder: string;
  active: boolean;
};

export type CategoryValue = {
  nameAr: string;
  slug: string;
  nameEn: string | null;
  description: string | null;
  icon: CategoryIconName | null;
  sortOrder: number;
  active: number;
};

export type CategorySuccess = { ok: true; value: CategoryValue };
export type CategoryFailure = { ok: false; errors: Record<string, string> };

export type CategoryValidation = CategorySuccess | CategoryFailure;

/**
 * Explicit type guard. `redirect()` is declared `never`, but relying on that
 * for narrowing inside async server actions is brittle, so callers use this.
 */
export function isCategoryValid(
  result: CategoryValidation,
): result is CategorySuccess {
  return result.ok;
}

export type CategoryDeleteDecision =
  | { ok: true }
  | { ok: false; reason: "not-found" | "in-use" };

/**
 * Categories are never silently orphaned: a category that still has products
 * cannot be deleted, even if those products are unpublished. Kept pure so the
 * rule is unit-tested independently of the server action.
 */
export function resolveCategoryDelete(input: {
  exists: boolean;
  productCount: number;
}): CategoryDeleteDecision {
  if (!input.exists) return { ok: false, reason: "not-found" };
  if (input.productCount > 0) return { ok: false, reason: "in-use" };
  return { ok: true };
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function validateCategory(input: CategoryInput): CategoryValidation {
  const errors: Record<string, string> = {};

  const nameAr = input.nameAr.trim();
  if (nameAr.length < 2 || nameAr.length > 80) {
    errors.nameAr = "الاسم بالعربية مطلوب (من 2 إلى 80 حرفاً).";
  }

  const slug = input.slug.trim().toLowerCase();
  if (!SLUG_PATTERN.test(slug) || slug.length > 80) {
    errors.slug = "الرابط يجب أن يكون حروفاً إنجليزية صغيرة وأرقاماً وشرطات فقط.";
  }

  const nameEn = input.nameEn.trim();
  if (nameEn.length > 80) {
    errors.nameEn = "الاسم بالإنجليزية أطول من المسموح (80 حرفاً).";
  }

  const description = input.description.trim();
  if (description.length > 300) {
    errors.description = "الوصف أطول من المسموح (300 حرف).";
  }

  const icon = input.icon.trim();
  if (icon && !CATEGORY_ICONS.includes(icon as CategoryIconName)) {
    errors.icon = "الأيقونة المختارة غير مدعومة.";
  }

  const sortOrder = Number(input.sortOrder || 0);
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 100_000) {
    errors.sortOrder = "ترتيب العرض يجب أن يكون رقماً صحيحاً غير سالب.";
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      nameAr,
      slug,
      nameEn: nameEn || null,
      description: description || null,
      icon: icon ? (icon as CategoryIconName) : null,
      sortOrder,
      active: input.active ? 1 : 0,
    },
  };
}
