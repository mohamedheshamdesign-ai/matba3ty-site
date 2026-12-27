// Single source for the home FAQ: the visible list on the home page and
// the FAQPage structured data are built from the same array, so schema
// can never claim a question/answer the customer does not see (and the
// approved card/flyer wording stays identical in both).
export interface HomeFaqItem {
  question: string;
  answer: string;
}

import type { AnchorBase } from "./approved-prices";

export type AnchorPair = { cards: AnchorBase | null; flyers: AnchorBase | null };

const priceAnswer = (anchors?: AnchorPair | null) =>
  anchors?.cards && anchors?.flyers
    ? `سعر الكروت الأساسي ${anchors.cards.price} جنيه للمية والفلاير ${anchors.flyers.price} جنيه للمية دي أسعار معتمدة. أي كميات أكبر أو إضافات أو منتجات تانية سعرها مبدئي وبيتأكد معاك على واتساب قبل التنفيذ، ووقت التنفيذ بيتأكد حسب الشغل ما عدا الكروت 24–48 ساعة.`
    : "السعر الأساسي للكروت والفلاير معتمد وبيظهر على صفحة كل منتج. أي كميات أكبر أو إضافات أو منتجات تانية سعرها مبدئي وبيتأكد معاك على واتساب قبل التنفيذ، ووقت التنفيذ بيتأكد حسب الشغل ما عدا الكروت 24–48 ساعة.";

export const DEFAULT_HOME_FAQ: HomeFaqItem[] = [
  {
    question: "إزاي أطلب؟",
    answer: "اختار المنتج واختياراتك، شوف السعر، ودوس «أكد على واتساب». هتوصلك رسالة جاهزة بتفاصيل طلبك، ونأكد معاك السعر النهائي والتنفيذ هناك قبل ما نبدأ.",
  },
  {
    question: "أدفع إزاي؟",
    answer: "مفيش دفع أونلاين ولا دفع عند الاستلام على الموقع. طريقة الدفع وشروطها بتتفق عليها مع خدمة العملاء على واتساب قبل التنفيذ.",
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
    answer: "الكروت تنفيذها 24–48 ساعة من اعتماد التصميم. باقي المنتجات وقت تنفيذها المبدئي مكتوب عليها وبيتأكد على واتساب حسب الشغل، والتوصيل وموعد التسليم بيتأكدوا حسب المحافظة والطلب.",
  },
];

/** Exactly what the home page renders: owner FAQ when present, else the
 * default list, capped at the six shown. */
export function visibleHomeFaq(
  ownerFaq?: readonly HomeFaqItem[] | null,
  anchors?: AnchorPair | null,
): HomeFaqItem[] {
  const faq = ownerFaq?.length
    ? ownerFaq
    : DEFAULT_HOME_FAQ.map((item) =>
        item.question === "السعر اللي شايفه نهائي؟"
          ? { ...item, answer: priceAnswer(anchors) }
          : item,
      );
  return faq
    .filter((item) => item.question?.trim() && item.answer?.trim())
    .slice(0, 6)
    .map((item) => ({ question: item.question, answer: item.answer }));
}

export function homeFaqSchema(
  ownerFaq?: readonly HomeFaqItem[] | null,
  anchors?: AnchorPair | null,
) {
  return {
    "@type": "FAQPage",
    mainEntity: visibleHomeFaq(ownerFaq, anchors).map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}
