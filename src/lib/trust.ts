// What the shop says about paying, delivery and mistakes. The owner's own
// words win. Until they are written, the page says only how things are agreed
// and promises nothing.
import { turnaroundFor } from "./turnaround";

export interface TrustSettings {
  paymentNote: string;
  deliveryNote: string;
  reprintNote: string;
}

export const PAY_DEFAULT = "بنتفق معاك على طريقة الدفع على واتساب، قبل ما نبدأ الطباعة.";
export const DELIVER_DEFAULT = "التوصيل حسب محافظتك. بنأكد معاك التكلفة والميعاد على واتساب.";
export const REPRINT_DEFAULT = "لو لقيت عيب في الطباعة، صوّره وابعته على واتساب ونراجعه معاك.";

export function trustAnswers(settings: TrustSettings, zones = 0) {
  return {
    pay: settings.paymentNote || PAY_DEFAULT,
    deliver: settings.deliveryNote || (zones > 0
      ? "لو سعر المنتج وشحن محافظتك متحددين، التكلفة بتظهر لما تختار محافظتك. غير كده بنأكدها معاك على واتساب، ومعاها الميعاد." : DELIVER_DEFAULT),
    reprint: settings.reprintNote || REPRINT_DEFAULT,
  };
}

/** The printing time beside a price: only one the owner wrote or approved.
 * The first estimates by category stay on the cards and never come here. */
export function approvedTime(
  product: Parameters<typeof turnaroundFor>[0],
  category?: { turnaroundText?: string },
): string | undefined {
  const { text, preliminary } = turnaroundFor(product, category);
  return preliminary ? undefined : text;
}
