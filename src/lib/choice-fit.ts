import type { ShopConfig } from "./schema";

/**
 * One-time clean-up of choices that cannot belong to their product (owner,
 * 2026-12-29: «يتظبط عليه الويبسايت وإعدادات المنتجات»). The imported price
 * file gave whole choice groups to products they do not suit: an X-banner in
 * 6 × 3 metres, plain paper for vinyl, office paper for a plastic ID card.
 *
 * It only takes choices away or corrects a stored line of text. No price, price
 * table, starting price or delivery time is read or changed, and a group that
 * is part of a product's price table is never touched. An assignment the
 * owner edited is left alone, and everything can be switched back on from the
 * product page in the dashboard.
 */
type Assignment = ShopConfig["products"][number]["customerChoices"][number];

/** Groups that do not describe the product at all. The size or material is
 * agreed on WhatsApp instead. */
const WRONG_GROUPS: Record<string, string[]> = {
  "x-banner": ["size-banner"],
  "pop-up-stand": ["size-banner"],
  "qr-menu-stands": ["sign-size"],
  "printing-seethrough": ["banner-material"],
  "id-cards": ["paper-type"],
};

/** Single choices that cannot apply, while the rest of the group does. */
const WRONG_VALUES: Record<string, { groupId: string; valueIds: string[] }> = {
  "printing-vinyl": { groupId: "sticker-material", valueIds: ["sticker-paper"] },
  "printing-flex": { groupId: "banner-material", valueIds: ["mesh", "fabric"] },
  "logo-tablecloths": { groupId: "size-banner", valueIds: ["size-4x2", "size-6x3"] },
  "printing-canvas": { groupId: "size-banner", valueIds: ["size-4x2", "size-6x3"] },
};

/** Cards, tags and folders are never printed on 80 g office paper. */
const CARD_PRODUCTS = [
  "thank-you", "appointment", "printing-invitations", "loyalty-cards", "postcards",
  "rack-cards", "gift-certificates", "greeting-cards", "event-invitations",
  "place-cards", "instruction-cards", "sebaa-invitations", "hang-tags", "gift-tags",
  "door-hangers", "table-tents", "bookmarks", "printing-presentation-folders",
];
for (const id of CARD_PRODUCTS)
  WRONG_VALUES[id] = { groupId: "paper-type", valueIds: ["paper-80"] };

/** Boxes borrowed the flat sizes of bags as an example. */
const BOX_PRODUCTS = [
  "printing-boxes", "pizza-boxes", "mailer-boxes", "shipping-boxes",
  "pillow-gift-boxes", "rigid-gift-boxes", "food-boxes",
];
const BAG_SIZES = ["bag-s", "bag-m", "bag-l"];

/** Group lines written for the dashboard, or untrue for the customer. */
const GROUP_TEXT: Record<string, { from: string; to: string }> = {
  "roll-up-size": {
    from: "مقاسات شائعة للرول أب، وتقدر تعدلها من لوحة التحكم.",
    to: "مقاسات شائعة للرول أب تناسب المعارض والمحلات.",
  },
  "quantity-mid": { from: "كميات متوسطة للمنتجات الترويجية والهدايا.", to: "" },
  "apparel-size": {
    from: "مقاسات الملابس الشائعة.",
    to: "محتاج أكتر من مقاس؟ اختار الأكتر واكتب الباقي في رسالة الواتساب.",
  },
};
/** «وش / وش وضهر» as a heading repeats its own choices. */
const GROUP_NAME: Record<string, { from: string; to: string }> = {
  sides: { from: "وش / وش وضهر", to: "الطباعة" },
};
/** «مبدئي» belongs beside an unapproved price, in the cart and in the WhatsApp
 * message, never in a product's own text (owner, 30 December 2026), and the first line repeats the sentence before it on many products. */
const DROPPED_LINES = [
  "اختار المواصفات والكمية وهيظهر السعر حسب اختيارك، والسعر مبدئي يُأكد على واتساب قبل التنفيذ.",
  "السعر مبدئي يُأكد على واتساب قبل التنفيذ.",
];
const FAQ_LINE = { from: "السعر مبدئي يُأكد على واتساب قبل أي تنفيذ", to: "السعر النهائي يُأكد على واتساب قبل أي تنفيذ" };
const VALUE_HINT: Record<string, { valueId: string; from: string; to: string }> = {
  "banner-material": { valueId: "flex-standard", from: "اقتصادي للاستخدام الداخلي", to: "اختيار اقتصادي" },
};

/** Added prices came with the import; a renamed, re-hinted or hidden choice
 * is the owner's own work. */
const untouched = (assignment: Assignment) =>
  assignment.valueOverrides.every((item) =>
    item.enabled !== false && item.label === undefined && item.hint === undefined);

function override(assignment: Assignment, valueId: string, change: Partial<Assignment["valueOverrides"][number]>) {
  const current = assignment.valueOverrides.find((item) => item.valueId === valueId);
  if (current) Object.assign(current, change);
  else assignment.valueOverrides.push({ valueId, enabled: true, ...change });
}

export function applyChoiceFit20261229(config: ShopConfig): ShopConfig {
  if (config.choiceFit20261229Applied) return config;
  const updated = structuredClone(config);
  const groups = new Map(updated.choiceGroups.map((group) => [group.id, group]));

  for (const [groupId, text] of Object.entries(GROUP_TEXT)) {
    const group = groups.get(groupId);
    if (group?.description === text.from) group.description = text.to;
  }
  for (const [groupId, name] of Object.entries(GROUP_NAME)) {
    const group = groups.get(groupId);
    if (group?.name === name.from) group.name = name.to;
  }
  for (const [groupId, hint] of Object.entries(VALUE_HINT)) {
    const value = groups.get(groupId)?.values.find((item) => item.id === hint.valueId);
    if (value?.hint === hint.from) value.hint = hint.to;
  }

  for (const product of updated.products) {
    const text = DROPPED_LINES.reduce((all, line) => all.replace(line, ""), product.description).replace(/ {2,}/g, " ").trim();
    if (text) product.description = text;
    for (const faq of product.details?.faqs ?? []) faq.answer = faq.answer.replace(FAQ_LINE.from, FAQ_LINE.to);

    const priced = new Set(product.priceMatrixGroupIds);
    const editable = (assignment: Assignment) => !priced.has(assignment.groupId) && untouched(assignment);

    const wrong = WRONG_GROUPS[product.id] ?? [];
    product.customerChoices = product.customerChoices.filter((assignment) =>
      !(wrong.includes(assignment.groupId) && editable(assignment)));

    const values = WRONG_VALUES[product.id];
    const assignment = values && product.customerChoices.find((item) => item.groupId === values.groupId);
    if (assignment && editable(assignment)) {
      const known = groups.get(values.groupId)?.values.map((item) => item.id) ?? [];
      const hide = values.valueIds.filter((id) => known.includes(id));
      if (hide.length && hide.length < known.length) {
        for (const id of hide) override(assignment, id, { enabled: false });
        if (assignment.defaultValueId && hide.includes(assignment.defaultValueId))
          assignment.defaultValueId = undefined;
      }
    }

    if (BOX_PRODUCTS.includes(product.id)) {
      const size = product.customerChoices.find((item) => item.groupId === "bag-size");
      if (size && editable(size))
        for (const value of groups.get("bag-size")?.values ?? [])
          if (BAG_SIZES.includes(value.id) && value.hint?.startsWith("مثال:"))
            override(size, value.id, { hint: "" });
    }
  }
  updated.choiceFit20261229Applied = true;
  return updated;
}
