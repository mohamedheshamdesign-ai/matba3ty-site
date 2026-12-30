// Single source for the home FAQ: the visible list on the home page and
// the FAQPage structured data are built from the same array, so schema
// can never claim a question/answer the customer does not see (and the
// approved card/flyer wording stays identical in both).
export interface HomeFaqItem {
  question: string;
  answer: string;
  /** Written by the site, not by the owner. */
  auto?: true;
}

import type { AnchorBase } from "./approved-prices";
import { PAY_DEFAULT } from "./trust";

export type AnchorPair = { cards: AnchorBase | null; flyers: AnchorBase | null };

/** "for a hundred", or the exact quantity when the base is not 100. */
export const forQuantity = (quantity: number) =>
  quantity === 100 ? "للمية" : `لعدد ${quantity} قطعة`;

// The time itself is written on the product (turnaround.ts).
const TIME_ANSWER = "لو وقت التنفيذ مكتوب على المنتج، فهو بيتحسب من اعتماد التصميم. ولو مش مكتوب، بنأكده معاك على واتساب قبل ما نبدأ، ومعاه ميعاد التوصيل لمحافظتك.";

/** Name, price and quantity in words for each anchor with a price, approved ones apart:
 * only a price that is approved as the customer sees it may be called so. */
export function anchorPrices(anchors?: AnchorPair | null) {
  const known = ([["الكروت", anchors?.cards], ["الفلاير", anchors?.flyers]] as const)
    .flatMap(([name, base]) => base ? [{ name, price: `${base.price} جنيه ${forQuantity(base.quantity)}`, approved: !!base.approved }] : []);
  const words = (approved: boolean) => known.filter((item) => item.approved === approved).map((item, index) => `${item.name}${index ? "" : " الأساسي"} ${item.price}`);
  return { approved: words(true), open: words(false) };
}
export function priceAnswer(anchors?: AnchorPair | null) {
  const { approved, open } = anchorPrices(anchors);
  return [
    approved.length === 1 ? `سعر ${approved[0]}، وده سعر معتمد.` : approved.length ? `سعر ${approved.join(" و")}، ودي أسعار معتمدة.` : "",
    open.length ? `سعر ${open.join(" و")}، وبنأكده معاك على واتساب قبل التنفيذ.` : "",
    approved.length || open.length ? "أي كميات أكبر أو إضافات أو منتجات تانية سعرها بيتأكد معاك على واتساب قبل التنفيذ."
      : "السعر الأساسي بيظهر على صفحة كل منتج، والسعر النهائي بيتأكد معاك على واتساب قبل التنفيذ.",
  ].filter(Boolean).join(" ");
}

const SITE_TAKES_NOTHING = "الموقع نفسه مش بياخد أي فلوس.";
export const DEFAULT_HOME_FAQ: HomeFaqItem[] = [
  {
    question: "إزاي أطلب؟",
    answer: "اختار المنتج واختياراتك، شوف السعر، ودوس «أكد على واتساب». هتوصلك رسالة جاهزة بتفاصيل طلبك، ونأكد معاك السعر النهائي والتنفيذ هناك قبل ما نبدأ.",
  },
  {
    question: "أدفع إزاي؟",
    answer: `${PAY_DEFAULT} ${SITE_TAKES_NOTHING}`,
  },
  {
    question: "السعر اللي شايفه نهائي؟",
    answer: priceAnswer(),
  },
  {
    question: "معنديش تصميم جاهز، أعمل إيه؟",
    answer: "مش هيعطّلك. اختار «محتاج مساعدة في التصميم» وانت بتطلب، أو اطلب خدمة تصميم من قسم خدمات التصميم، وهنراجع الملف معاك قبل الطباعة.",
  },
  {
    question: "التنفيذ والتوصيل بياخدوا قد إيه؟",
    answer: TIME_ANSWER,
  },
];

/** Exactly what the home page renders: owner FAQ when present, else the
 * default list, capped at the six shown. */
export function visibleHomeFaq(
  ownerFaq?: readonly HomeFaqItem[] | null,
  anchors?: AnchorPair | null,
  /** The owner's own words about paying, when they are written. */
  paymentNote?: string,
): HomeFaqItem[] {
  const own = DEFAULT_HOME_FAQ.map((item) =>
        item.question === "السعر اللي شايفه نهائي؟"
          ? { ...item, answer: priceAnswer(anchors) }
          : item.question === "أدفع إزاي؟" && paymentNote
            ? { ...item, answer: `${paymentNote.replace(/[.\s]+$/, "")}. ${SITE_TAKES_NOTHING}` }
            : item,
      );
  // A question the owner left as it was keeps today's answer, not the one
  // with last month's price.
  const faq = ownerFaq?.length
    ? ownerFaq.map((item) => (item.auto && own.find((entry) => entry.question === item.question)) || item)
    : own;
  return faq
    .filter((item) => item.question?.trim() && item.answer?.trim())
    .slice(0, 6)
    .map((item) => ({ question: item.question, answer: item.answer }));
}

export function homeFaqSchema(
  ownerFaq?: readonly HomeFaqItem[] | null,
  anchors?: AnchorPair | null,
  paymentNote?: string,
) {
  return {
    "@type": "FAQPage",
    mainEntity: visibleHomeFaq(ownerFaq, anchors, paymentNote).map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}
