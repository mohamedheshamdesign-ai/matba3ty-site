import { revalidatePath } from "next/cache";

/** Show a dashboard save on the store at once instead of after a minute.
 * Pages with a parameter are named by their folder, route group included. */
export function revalidateShop() {
  for (const path of ["/", "/products", "/en", "/sitemap.xml"]) revalidatePath(path);
  for (const page of [
    "/(ar)/products/[slug]",
    "/(ar)/categories/[id]",
    "/(en)/en/products/[slug]",
  ]) revalidatePath(page, "page");
}
