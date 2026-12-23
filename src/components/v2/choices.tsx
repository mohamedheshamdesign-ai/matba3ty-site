"use client";
import { useId } from "react";
import {
  deltaOf,
  normalizeSelections,
  type CustomerChoiceGroup,
  type CustomerChoiceValue,
  type SelectedChoice,
} from "../options";

// V2 customer-choice picker: numbered plain-language groups, large radio
// cards, selected = navy + check (never colour alone). Choice semantics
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
  return `${delta > 0 ? "+" : "−"}${amount} جنيه تقريبًا على إجمالي الطلب`;
}

export function CustomerChoices({
  groups,
  selected,
  onChange,
  disabled = false,
  numbered = false,
  hideQuantityGroup = false,
}: {
  groups: CustomerChoiceGroup[];
  selected: SelectedChoice[] | undefined;
  onChange: (selected: SelectedChoice[]) => void;
  disabled?: boolean;
  /** Number the groups (product configurator) so the customer sees steps. */
  numbered?: boolean;
  /** Quantity gets its own price table on the product page. */
  hideQuantityGroup?: boolean;
}) {
  const uid = useId();
  const picks = normalizeSelections(groups, selected);
  const visible = hideQuantityGroup
    ? groups.filter((group) => !group.values.some((value) => value.quantity))
    : groups;
  if (!visible.length) return null;
  return (
    <div className="customer-choices stack">
      {visible.map((group, index) => {
        const current = picks.find((pick) => pick.groupId === group.groupId)!.valueId;
        return (
          <fieldset className="choice-group" key={group.groupId} disabled={disabled}>
            <legend>
              {numbered && <span className="choice-step" aria-hidden="true">{index + 1}</span>}
              {group.name}
            </legend>
            {group.description && <p className="choice-description">{group.description}</p>}
            <div className="choice-options">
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
                  <span className="choice-label">{value.label}</span>
                  {value.hint && <small className="choice-hint">{value.hint}</small>}
                  {deltaText(value) && (
                    <small className="choice-delta">
                      <bdi dir="ltr">{deltaText(value).split(" جنيه")[0]}</bdi> جنيه تقريبًا على إجمالي الطلب
                    </small>
                  )}
                </label>
              ))}
            </div>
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
  step,
}: {
  value: DesignStateId;
  onChange: (value: DesignStateId) => void;
  step?: number;
}) {
  const uid = useId();
  return (
    <fieldset className="choice-group design-question">
      <legend>
        {step !== undefined && <span className="choice-step" aria-hidden="true">{step}</span>}
        التصميم جاهز؟
      </legend>
      <div className="choice-options">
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

import {
  deriveLineFields, resolvedChoices,
  type ChoiceLine,
} from "../options";

type LineProduct = {
  listed?: boolean;
  packs?: { id: string; name: string }[];
  colors?: string[];
  turnaround?: string[];
  customerChoices?: unknown;
};

/** Pack / ink / turnaround selectors for a priced line (staff quick order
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
        ([["ink", "الألوان", product.colors], ["turnaround", "مدة التجهيز", product.turnaround]] as const).map(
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
