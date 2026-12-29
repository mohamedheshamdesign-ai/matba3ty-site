// Real work and customer reviews. Both come only from the dashboard, both
// need the customer's permission, and nothing is ever filled in by the code.
import { isShown } from "./product-visibility";
import type { ShopConfig } from "./schema";

/** One or two pictures look like an accident, so the block waits for three. */
export const WORK_MINIMUM = 3;

type Work = ShopConfig["work"][number];
type Review = ShopConfig["reviews"][number];

/** Why a row is not on the shop yet, in the words of the dashboard. */
export const workMissing = (item: Work): string =>
  !item.photo ? "ناقص الصورة" : !item.name.trim() ? "ناقص الاسم" : !item.permission ? "محتاج موافقة العميل" : "";
export const reviewMissing = (item: Review): string =>
  !item.text.trim() ? "ناقص الرأي" : !item.name.trim() ? "ناقص الاسم" : !item.source.trim() ? "ناقص المصدر"
    : !item.permission ? "محتاج موافقة العميل" : "";

export const readyWork = (work: Work[] = []) => work.filter((item) => item.visible && !workMissing(item));

/** What customers may read. Rows still waiting never leave the server. */
export function publicWork(config: Pick<ShopConfig, "work" | "products">) {
  const ready = readyWork(config.work);
  if (ready.length < WORK_MINIMUM) return [];
  return ready.map(({ id, photo, name, note, productId }) => {
    const product = config.products.find((item) => item.id === productId);
    return { id, photo, name, note, ...(product && isShown(product) ? { slug: product.slug } : {}) };
  });
}
export function publicReviews(config: Pick<ShopConfig, "reviews">) {
  return (config.reviews ?? []).filter((item) => item.visible && !reviewMissing(item))
    .map(({ id, name, text, source }) => ({ id, name, text, source }));
}

/** The few that one page shows: jobs of its own product come first. */
export function proofFor(
  { work, reviews }: { work: ReturnType<typeof publicWork>; reviews: ReturnType<typeof publicReviews> }, slug?: string,
) {
  return {
    work: [...work].sort((a, b) => Number(b.slug === slug) - Number(a.slug === slug)).slice(0, 6),
    reviews: reviews.slice(0, 3),
  };
}
