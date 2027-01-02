"use client";
import { useId } from "react";
import {
  deltaOf,
  deriveLineFields,
  normalizeSelections,
  resolvedChoices,
  type ChoiceLine,
  type CustomerChoiceGroup,
  type CustomerChoiceValue,
  type SelectedChoice,
} from "../options";
import { type BesideChoice, isSizeGroup, readPrintSize, sizeReader } from "@/lib/size-guide";
import { ChoiceArt } from "./choice-art";
import { SizeGuide } from "./size-guide";

// Customer-choice picker: plain-language groups of radio cards, each with a
// small drawing where one helps. Selected = outline + check, never colour alone. Choice semantics
// (blank delta = unpriced, "0" = included) live in ../options and are
// unchanged; this file is presentation only.
function deltaText(value: CustomerChoiceValue): string {
  const delta = deltaOf(value);
  // Unpriced choices carry no per-value price claim either; the honest
  // unpriced state is shown once at product level, not on every value.
  if (delta === null) return "";
  // A zero delta is not a price claim while the product itself is still
  // unpriced, so it shows no label at all.
  if (delta === 0) return "";
  const amount = Math.abs(delta).toLocaleString("ar-EG-u-nu-latn", {
    maximumFractionDigits: 2,
  });
  return `${delta > 0 ? "+" : "−"}${amount}`;
}

export function CustomerChoices({
  groups,
  selected,
  onChange,
  disabled = false,
  hideQuantityGroup = false,
  pricedGroupIds = [],
  productSlug,
  sizeBeside,
}: {
  groups: CustomerChoiceGroup[];
  selected: SelectedChoice[] | undefined;
  onChange: (selected: SelectedChoice[]) => void;
  disabled?: boolean;
  /** Quantity gets its own price table on the product page. */
  hideQuantityGroup?: boolean;
  /** Groups whose price already sits in the combination table: their
   * stored addition is not added again, so it is not advertised either. */
  pricedGroupIds?: string[];
  /** On a product page: size pictures show the right product (box or bag),
   * and the chosen size is drawn to scale. */
  productSlug?: string;
  /** What the owner wants beside the sizes in the drawing. */
  sizeBeside?: BesideChoice;
}) {
  const uid = useId();
  const picks = normalizeSelections(groups, selected);
  const visible = hideQuantityGroup
    ? groups.filter((group) => !group.values.some((value) => value.quantity))
    : groups;
  if (!visible.length) return null;
  return (
    <div className="customer-choices stack">
      {visible.map((group) => {
        const current = picks.find((pick) => pick.groupId === group.groupId)!.valueId;
        const chosen = group.values.find((value) => value.id === current);
        // Only a size written as the choice itself. «مثال: 15×20 سم» is not one.
        const size = !productSlug ? null : isSizeGroup(group.name)
          ? sizeReader(group.values.map((value) => value.label), productSlug)(chosen?.label) : readPrintSize(chosen?.label);
        return (
          <fieldset className="choice-group" key={group.groupId} disabled={disabled}>
            <legend>{group.name}</legend>
            {group.description && <p className="choice-description">{group.description}</p>}
            <div className="choice-options" data-count={group.values.length} data-long={group.values.some((value) => value.label.length > 14) || undefined}>
              {group.values.map((value) => (
                <label
                  key={value.id}
                  className={`choice-option${value.id === current ? " selected" : ""}`}
                >
                  <input
                    type="radio"
                    name={`${uid}-${group.groupId}`}
                    value={value.id}
                    checked={value.id === current}
                    onChange={() =>
                      onChange(
                        picks.map((pick) =>
                          pick.groupId === group.groupId
                            ? { ...pick, valueId: value.id }
                            : pick,
                        ),
                      )
                    }
                  />
                  {/* Many weights of one paper look the same, so a long list is words only. */}
                  {(value.image || !(group.groupId === "print-paper" && group.values.length > 4)) && <ChoiceArt groupId={group.groupId} value={value} productSlug={productSlug} />}
                  <span className="choice-label">{value.label}</span>
                  {value.hint && <small className="choice-hint">{value.hint}</small>}
                  {!pricedGroupIds.includes(group.groupId) && deltaText(value) && (
                    <small className="choice-delta">
                      <bdi dir="ltr">{deltaText(value)}</bdi> جنيه
                    </small>
                  )}
                </label>
              ))}
            </div>
            {size && <SizeGuide size={size} compare={sizeBeside} />}
            {!pricedGroupIds.includes(group.groupId) && group.values.some(deltaText) && (
              <p className="choice-delta-note">الفرق المكتوب تقريبي، وبيتحسب على إجمالي الطلب كله.</p>
            )}
          </fieldset>
        );
      })}
    </div>
  );
}

export const DESIGN_STATES = [
  { id: "ready", label: "عندي تصميم جاهز", message: "عندي تصميم جاهز" },
  { id: "help", label: "محتاج مساعدة في التصميم", message: "محتاج مساعدة في التصميم" },
  { id: "preparing", label: "لسه بجهّز التصميم", message: "لسه بجهّز التصميم" },
] as const;
export type DesignStateId = (typeof DESIGN_STATES)[number]["id"];

/** One design question before ordering; the answer rides in the WhatsApp
 * message and the recorded lead instead of blocking the order. */
export function DesignQuestion({
  value,
  onChange,
}: {
  /** Nothing is picked until the customer says: never assumed. */
  value: DesignStateId | undefined;
  onChange: (value: DesignStateId) => void;
}) {
  const uid = useId();
  return (
    <fieldset className="choice-group design-question">
      <legend>التصميم جاهز؟</legend>
      <div className="choice-options" data-count={DESIGN_STATES.length}>
        {DESIGN_STATES.map((state) => (
          <label key={state.id} className={`choice-option${value === state.id ? " selected" : ""}`}>
            <input
              type="radio"
              name={`${uid}-design`}
              value={state.id}
              checked={value === state.id}
              onChange={() => onChange(state.id)}
            />
            <span className="choice-label">{state.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type LineProduct = {
  listed?: boolean;
  packs?: { id: string; name: string }[];
  colors?: string[];
  customerChoices?: unknown;
};

/** Pack / ink selectors for a priced line (staff quick order
 * and simulator use it without customer choices). */
export function Options({
  product, line, change, includeCustomerChoices = true,
}: {
  product: LineProduct;
  line: ChoiceLine;
  change: (line: ChoiceLine) => void;
  includeCustomerChoices?: boolean;
}) {
  const groups = includeCustomerChoices ? resolvedChoices(product) : [];
  return (
    <>
      {groups.length > 0 && (
        <CustomerChoices
          groups={groups}
          selected={line.selectedChoices}
          onChange={(selectedChoices) =>
            change({ ...line, ...deriveLineFields(groups, selectedChoices), selectedChoices })}
        />
      )}
      {product.listed && product.packs && (
        <label className="field">
          اختار الباقة
          <select value={line.packId} onChange={(e) => change({ ...line, packId: e.target.value })}>
            {product.packs.map((p) => (
              <option value={p.id} key={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
      )}
      {!groups.length &&
        ([["ink", "الألوان", product.colors]] as const).map(
          ([key, label, choices]) =>
            choices?.length === 1 ? (
              <p key={key} className="field"><span>{label}</span><strong>{choices[0]}</strong></p>
            ) : choices?.length ? (
              <label key={key} className="field">
                {label}
                <select value={line[key]} onChange={(e) => change({ ...line, [key]: e.target.value })}>
                  {choices.map((x) => <option key={x}>{x}</option>)}
                </select>
              </label>
            ) : null,
        )}
    </>
  );
}
