import { revalidatePath } from "next/cache";
/** Instant cache invalidation after owner edits (Phase 4). */
export function revalidateShop() {
  for (const p of ["/", "/products", "/en", "/sitemap.xml"]) revalidatePath(p);
  revalidatePath("/products/[slug]", "page");
  revalidatePath("/categories/[slug]", "page");
}
