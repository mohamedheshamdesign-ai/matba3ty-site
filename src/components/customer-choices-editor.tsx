"use client";

// Dashboard editors for the customer-choice layer: the shared library of
// plain-language choice groups (اختيارات العميل) and the per-product
// assignment/override editor used inside the product manager. The customer
// only ever sees group/value labels, hints and priced additions; paper,
// finishing, sides and quantity mappings stay here in the dashboard.
import {
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  Calculator,
  Check,
  MessageSquare,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { api, UnconfirmedResponse } from "@/lib/client";
import type { ShopConfig } from "@/lib/schema";
import { autoPriceExampleLines, autoPriceForSelection } from "@/lib/auto-pricing";
import { resolveCustomerChoices } from "@/lib/customer-choices";
import type { EditorGuard } from "./admin";
import { RowMenu, EditPage } from "./row-menu";

export type ChoiceGroup = ShopConfig["choiceGroups"][number];
export type ChoiceValue = ChoiceGroup["values"][number];
type Product = ShopConfig["products"][number];
type Assignment = Product["customerChoices"][number];
type Override = Assignment["valueOverrides"][number];

const moneyPattern = /^\d{1,8}(\.\d{1,4})?$/;

export function priceDeltaText(priceDelta: string): string {
  if (priceDelta === "") return "يُأكد على واتساب";
  if (Number(priceDelta) === 0) return "من غير إضافة";
  return `+${priceDelta} جنيه على إجمالي السطر`;
}

/** Client-side validation mirroring the schema, in plain Arabic. */
export function choiceGroupErrors(groups: ChoiceGroup[]): string[] {
  const errors: string[] = [];
  const groupIds = new Set<string>();
  for (const group of groups) {
    if (groupIds.has(group.id)) errors.push(`كود المجموعة «${group.id}» مكرر.`);
    groupIds.add(group.id);
    if (!group.name.trim()) errors.push("فيه مجموعة من غير اسم. اكتب اسم يظهر للعميل.");
    if (!group.values.length)
      errors.push(`مجموعة «${group.name || group.id}» محتاجة اختيار واحد على الأقل.`);
    if (
      group.defaultValueId &&
      !group.values.some((value) => value.id === group.defaultValueId)
    )
      errors.push(`الاختيار الافتراضي في «${group.name}» مش موجود. اختار افتراضي تاني.`);
    const valueIds = new Set<string>();
    for (const value of group.values) {
      if (valueIds.has(value.id))
        errors.push(`كود الاختيار «${value.id}» مكرر في «${group.name}».`);
      valueIds.add(value.id);
      if (!value.label.trim())
        errors.push(`فيه اختيار من غير اسم في «${group.name}».`);
      if (value.priceDelta !== "" && !moneyPattern.test(value.priceDelta))
        errors.push(
          `إضافة السعر في «${value.label || value.id}» لازم تكون فاضية (يُأكد على واتساب) أو رقم بالجنيه.`,
        );
      if (
        value.quantity !== undefined &&
        (!Number.isInteger(value.quantity) ||
          value.quantity < 1 ||
          value.quantity > 100000)
      )
        errors.push(`الكمية المرتبطة بـ«${value.label || value.id}» لازم تكون عدد صحيح من ١ إلى ١٠٠٠٠٠ أو فاضية.`);
    }
  }
  return errors;
}

function uniqueId(prefix: string, taken: Set<string>): string {
  let id = `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  while (taken.has(id)) id = `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  return id;
}

function move<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** One-line-per-group summary of what the customer sees for a product. */
export function productChoiceSummary(
  config: ShopConfig,
  product: Product,
): string[] {
  const groups = new Map(config.choiceGroups.map((group) => [group.id, group]));
  const lines: string[] = [];
  for (const assignment of product.customerChoices) {
    const group = groups.get(assignment.groupId);
    if (!group) continue;
    const overrides = new Map(
      assignment.valueOverrides.map((override) => [override.valueId, override]),
    );
    const enabled = group.values.filter(
      (value) => overrides.get(value.id)?.enabled !== false,
    );
    const wanted = [assignment.defaultValueId, group.defaultValueId].find(
      (candidate) => candidate && enabled.some((value) => value.id === candidate),
    );
    const chosen = enabled.find((value) => value.id === wanted) ?? enabled[0];
    const labels = enabled
      .map((value) => overrides.get(value.id)?.label ?? value.label)
      .join(" / ");
    lines.push(
      `${group.name}${group.active ? "" : " (موقوفة)"}: ${labels || "مفيش اختيارات مفعّلة"}` +
        (chosen
          ? ` — الافتراضي: ${overrides.get(chosen.id)?.label ?? chosen.label} (${priceDeltaText(overrides.get(chosen.id)?.priceDelta ?? chosen.priceDelta)})`
          : ""),
    );
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Per-product editor (inside the product manager's choices step)
// ---------------------------------------------------------------------------

export function ProductChoicesEditor({
  config,
  product,
  update,
  section = "all",
}: {
  config: ShopConfig;
  product: Product;
  update: (values: Partial<Product>) => void;
  /** "choices" = customer choice groups only; "pricing" = sale/pricing
   * mode + fixed table; "all" = legacy combined rendering. */
  section?: "all" | "choices" | "pricing";
}) {
  const groups = new Map(config.choiceGroups.map((group) => [group.id, group]));
  const assignedIds = new Set(product.customerChoices.map((item) => item.groupId));
  const available = config.choiceGroups.filter((group) => !assignedIds.has(group.id));

  function setAssignments(customerChoices: Assignment[]) {
    const assignedIds = new Set(customerChoices.map((item) => item.groupId));
    const priceMatrixGroupIds = product.priceMatrixGroupIds.filter((groupId) =>
      assignedIds.has(groupId),
    );
    const matrixKey = [...priceMatrixGroupIds].sort().join("|");
    update({
      customerChoices,
      priceMatrixGroupIds,
      combinationPrices: product.combinationPrices.filter(
        (entry) =>
          entry.selections.map((sel) => sel.groupId).sort().join("|") === matrixKey,
      ),
    });
  }
  function patchAssignment(index: number, values: Partial<Assignment>) {
    setAssignments(
      product.customerChoices.map((item, i) =>
        i === index ? { ...item, ...values } : item,
      ),
    );
  }
  function patchOverride(
    assignmentIndex: number,
    valueId: string,
    values: Partial<Override> | null,
  ) {
    const assignment = product.customerChoices[assignmentIndex];
    const existing = assignment.valueOverrides.find(
      (override) => override.valueId === valueId,
    );
    const merged: Override = {
      enabled: true,
      ...existing,
      ...(values ?? {}),
      valueId,
    };
    // Drop fields that mean "inherit from the library" so the stored
    // override only carries real per-product differences.
    if (!merged.label?.trim()) delete merged.label;
    if (merged.hint === undefined || merged.hint === "") delete merged.hint;
    const isPlain =
      merged.enabled &&
      merged.label === undefined &&
      merged.hint === undefined &&
      merged.priceDelta === undefined;
    patchAssignment(assignmentIndex, {
      valueOverrides: isPlain
        ? assignment.valueOverrides.filter((override) => override.valueId !== valueId)
        : existing
          ? assignment.valueOverrides.map((override) =>
              override.valueId === valueId ? merged : override,
            )
          : [...assignment.valueOverrides, merged],
    });
  }

  return (
    <div className="pm-stack cc-editor">
      {section !== "choices" && <>
      <fieldset className="pm-modes">
        <legend>العميل يشوف سعر ولا يطلب عرض سعر؟</legend>
        <label>
          <input
            type="radio"
            name="saleMode"
            value="quote"
            checked={product.saleMode === "quote"}
            onChange={() =>
              update({ saleMode: "quote", active: false, inquiries: true })
            }
          />
          <span>
            <strong><MessageSquare aria-hidden size={17} /> طلب عرض سعر</strong>
            <small>
              شغل خاص أو مقاسات مفتوحة: العميل يشوف «يبدأ من» ويبعت طلبه،
              والسعر النهائي يُأكد على واتساب.
            </small>
          </span>
        </label>
        <label>
          <input
            type="radio"
            name="saleMode"
            value="detailed"
            checked={product.saleMode === "detailed"}
            onChange={() => update({ saleMode: "detailed", inquiries: product.active ? product.inquiries : true })}
          />
          <span>
            <strong><Calculator aria-hidden size={17} /> سعر ظاهر للعميل</strong>
            <small>
              منتج قياسي: العميل يختار الاختيارات والكمية ويشوف السعر النهائي
              على طول، أوتوماتيك أو من جدول تركيبات ثابتة.
            </small>
          </span>
        </label>
      </fieldset>
      {product.saleMode === "detailed" && !product.active && (
        <small>
          المنتج ظاهر للعميل باختياراته. بعد ما تظبط التسعير فعّل «بيع فوري»
          تحت عشان يقدر يطلب.
        </small>
      )}
      </>}

      {section !== "pricing" && <>
      <div className="pm-stack">
        <h4>اختيارات العميل على المنتج ده ({product.customerChoices.length})</h4>
        <small>
          العميل يشوف الاسم والوصف القصير وإضافة السعر بس. الربط الفني بالورق
          والتشطيب بيتظبط من قسم «اختيارات العميل» في القائمة.
        </small>
        {!product.customerChoices.length && (
          <p className="notice">
            مفيش اختيارات مربوطة بالمنتج ده. العميل هيطلب من غير ما يختار نوع
            ورق أو حماية أو كمية. ضيف مجموعة من اللي تحت بضغطة واحدة.
          </p>
        )}
        {product.customerChoices.map((assignment, index) => {
          const group = groups.get(assignment.groupId);
          if (!group)
            return (
              <div className="cc-card pm-stack" key={assignment.groupId}>
                <p role="alert" className="error">
                  المجموعة «{assignment.groupId}» مش موجودة في المكتبة.
                </p>
                <button
                  type="button"
                  className="text-link"
                  onClick={() =>
                    setAssignments(
                      product.customerChoices.filter((_, i) => i !== index),
                    )
                  }
                >
                  إزالة الربط ده
                </button>
              </div>
            );
          const overrides = new Map(
            assignment.valueOverrides.map((override) => [override.valueId, override]),
          );
          const enabledValues = group.values.filter(
            (value) => overrides.get(value.id)?.enabled !== false,
          );
          return (
            <fieldset className="cc-card pm-stack" key={assignment.groupId}>
              <legend>
                {group.name}
                {!group.active && " (موقوفة من المكتبة — مش هتظهر للعميل)"}
              </legend>
              <div className="pm-row pm-between">
                <label className="field cc-default">
                  الاختيار الافتراضي على المنتج ده
                  <select
                    value={assignment.defaultValueId ?? ""}
                    onChange={(event) =>
                      patchAssignment(index, {
                        defaultValueId: event.target.value || undefined,
                      })
                    }
                  >
                    <option value="">
                      افتراضي المكتبة
                      {group.defaultValueId
                        ? ` (${group.values.find((value) => value.id === group.defaultValueId)?.label ?? group.defaultValueId})`
                        : ""}
                    </option>
                    {enabledValues.map((value) => (
                      <option key={value.id} value={value.id}>
                        {overrides.get(value.id)?.label ?? value.label}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="pm-row">
                  <button
                    type="button"
                    aria-label={`تقديم ${group.name}`}
                    disabled={index === 0}
                    onClick={() =>
                      setAssignments(move(product.customerChoices, index, -1))
                    }
                  >
                    <ArrowUp aria-hidden size={17} />
                  </button>
                  <button
                    type="button"
                    aria-label={`تأخير ${group.name}`}
                    disabled={index === product.customerChoices.length - 1}
                    onClick={() =>
                      setAssignments(move(product.customerChoices, index, 1))
                    }
                  >
                    <ArrowDown aria-hidden size={17} />
                  </button>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() =>
                      setAssignments(
                        product.customerChoices.filter((_, i) => i !== index),
                      )
                    }
                  >
                    <X aria-hidden size={17} /> إزالة من المنتج
                  </button>
                </div>
              </div>
              {!enabledValues.length && (
                <p role="alert" className="error">
                  كل اختيارات «{group.name}» موقوفة على المنتج ده، فالمجموعة مش
                  هتظهر للعميل. فعّل اختيار واحد على الأقل أو شيل المجموعة.
                </p>
              )}
              <ul className="cc-values">
                {group.values.map((value) => {
                  const override = overrides.get(value.id);
                  const enabled = override?.enabled !== false;
                  const ownPrice = override?.priceDelta !== undefined;
                  return (
                    <li key={value.id} className="cc-value pm-stack">
                      <label className="cc-check">
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(event) =>
                            patchOverride(index, value.id, {
                              enabled: event.target.checked,
                            })
                          }
                        />
                        <strong>{override?.label ?? value.label}</strong>
                        <small>{priceDeltaText(override?.priceDelta ?? value.priceDelta)}</small>
                      </label>
                      {enabled && (
                        <div className="pm-pair">
                          <label className="field">
                            اسم خاص بالمنتج ده (اختياري)
                            <input
                              maxLength={120}
                              value={override?.label ?? ""}
                              placeholder={value.label}
                              onChange={(event) =>
                                patchOverride(index, value.id, {
                                  label: event.target.value,
                                })
                              }
                            />
                          </label>
                          <label className="field">
                            وصف قصير خاص بالمنتج ده (اختياري)
                            <input
                              maxLength={200}
                              value={override?.hint ?? ""}
                              placeholder={value.hint || "من غير وصف"}
                              onChange={(event) =>
                                patchOverride(index, value.id, {
                                  hint: event.target.value,
                                })
                              }
                            />
                          </label>
                        </div>
                      )}
                      {enabled && (
                        <div className="pm-row">
                          <label className="cc-check">
                            <input
                              type="checkbox"
                              checked={ownPrice}
                              onChange={(event) =>
                                patchOverride(index, value.id, {
                                  priceDelta: event.target.checked
                                    ? value.priceDelta
                                    : undefined,
                                })
                              }
                            />
                            إضافة سعر خاصة بالمنتج ده
                          </label>
                          {ownPrice && (
                            <label className="field cc-price">
                              الإضافة بالجنيه على إجمالي السطر
                              <input
                                dir="ltr"
                                inputMode="decimal"
                                value={override?.priceDelta ?? ""}
                                placeholder="يُأكد على واتساب"
                                onChange={(event) =>
                                  patchOverride(index, value.id, {
                                    priceDelta: event.target.value,
                                  })
                                }
                              />
                              <small>سيبها فاضية لو السعر يُأكد على واتساب، واكتب 0 لو من غير إضافة.</small>
                            </label>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          );
        })}
      </div>

      {!!available.length && (
        <div className="pm-stack">
          <h4>ضيف مجموعة اختيارات</h4>
          <div className="pm-row">
            {available.map((group) => (
              <button
                key={group.id}
                type="button"
                className="button secondary"
                onClick={() =>
                  setAssignments([
                    ...product.customerChoices,
                    { groupId: group.id, valueOverrides: [] },
                  ])
                }
              >
                <Plus aria-hidden size={17} /> {group.name}
                {!group.active && " (موقوفة)"}
              </button>
            ))}
          </div>
        </div>
      )}
      {!config.choiceGroups.length && (
        <p className="notice">
          مكتبة اختيارات العميل فاضية. اعمل مجموعات من قسم «اختيارات العميل» في
          القائمة الأول، وبعدين اربطها بالمنتجات من هنا.
        </p>
      )}

      </>}
      {section !== "choices" && <>
      <PricingModeEditor config={config} product={product} update={update} />
      {product.saleMode === "detailed" && product.pricingMode === "fixed" && !!product.customerChoices.length && (
        <CombinationPriceEditor config={config} product={product} update={update} />
      )}
      </>}

      {section !== "pricing" && !!product.customerChoices.length && (
        <div className="cc-summary pm-stack" aria-label="ملخص اختيارات العميل">
          <h4>العميل هيشوف</h4>
          <ul>
            {productChoiceSummary(config, product).map((line, index) => (
              <li key={`${index}-${line}`}>{line}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}



// ---------------------------------------------------------------------------
// Pricing mode: (أ) تسعير أوتوماتيك — Print Calc engine with a live worked
// example, or (ب) سعر خاص/تركيبات ثابتة — the fixed combination table.
// Quote products get a "يبدأ من" starting price instead.
// ---------------------------------------------------------------------------

export function PricingModeEditor({
  config,
  product,
  update,
}: {
  config: ShopConfig;
  product: Product;
  update: (values: Partial<Product>) => void;
}) {
  const auto = product.autoPricing;
  const groups = resolveCustomerChoices(config, product);
  // Live example picks: one real value per attached choice group, starting
  // from the defaults the customer opens on.
  const [picks, setPicks] = useState<Record<string, string>>({});
  const picked = groups.map((group) => ({
    group,
    value:
      group.values.find((value) => value.id === picks[group.id]) ??
      group.values.find((value) => value.id === group.defaultValueId) ??
      group.values[0],
  }));
  const example = autoPriceForSelection(config, product, picked);
  const patchAuto = (values: Partial<Product["autoPricing"]>) =>
    update({ autoPricing: { ...auto, ...values }, seededPrice: false });
  const numberField = (
    label: string,
    value: number,
    onChange: (value: number) => void,
    hint?: string,
  ) => (
    <label className="field">
      {label}
      <input dir="ltr" inputMode="decimal" value={value}
        onChange={(event) => onChange(Number(event.target.value) || 0)} />
      {hint && <small>{hint}</small>}
    </label>
  );
  const moneyField = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    hint?: string,
  ) => (
    <label className="field">
      {label}
      <input dir="ltr" inputMode="decimal" value={value}
        onChange={(event) => onChange(event.target.value)} />
      {hint && <small>{hint}</small>}
    </label>
  );
  const egpText = (value: number) =>
    `${value.toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 })} جنيه`;

  if (product.saleMode === "quote") {
    return (
      <div className="cc-card pm-stack" aria-label="سعر يبدأ من">
        <h4>سعر «يبدأ من» اللي العميل يشوفه{product.seededPrice && " — أسعار مبدئية للمراجعة"}</h4>
        <small>
          العميل يشوف السعر ده كبداية، والسعر النهائي يُأكد على واتساب حسب
          المواصفات. سيبه فاضي لو مش عايز تعرض أي سعر.
        </small>
        <div className="pm-pair">
          {moneyField("يبدأ من (جنيه)", product.startingPrice, (value) =>
            update({ startingPrice: value, seededPrice: false }))}
          <label className="field">
            الوحدة (زي: للمتر / للقطعة)
            <input value={product.startingPriceUnit} maxLength={60}
              onChange={(event) => update({ startingPriceUnit: event.target.value, seededPrice: false })} />
          </label>
        </div>
      </div>
    );
  }

  return (
    <div className="pm-stack">
      <fieldset className="pm-modes">
        <legend>السعر يتحسب إزاي؟{product.seededPrice && " — الأسعار الحالية مبدئية للمراجعة"}</legend>
        <label>
          <input type="radio" name="pricingMode" value="auto"
            checked={product.pricingMode === "auto"}
            onChange={() => update({ pricingMode: "auto" })} />
          <span>
            <strong>أوتوماتيك — السيستم يحسب</strong>
            <small>
              العميل يختار الورق والحماية والكمية، والسيستم يحسب التكلفة
              والسعر لوحده. إنت تظبط الربح بس.
            </small>
          </span>
        </label>
        <label>
          <input type="radio" name="pricingMode" value="fixed"
            checked={product.pricingMode === "fixed"}
            onChange={() => update({ pricingMode: "fixed" })} />
          <span>
            <strong>سعر ثابت — أكتبه بنفسي</strong>
            <small>
              تكتب سعر كل تركيبة بنفسك في جدول بسيط تحت، وهو ده اللي العميل
              يشوفه بالظبط.
            </small>
          </span>
        </label>
      </fieldset>
      <small>التبديل بين الطريقتين مش بيضيّع أي إعدادات — كل طريقة محفوظة زي ما هي.</small>

      {product.pricingMode === "auto" && (
        <div className="cc-card pm-stack auto-pricing-editor" aria-label="التسعير الأوتوماتيك">
          <div className="pm-stack">
            <h4>ظبط 3 حاجات بس</h4>
            <small>
              الورق والحماية والوش والكمية اللي العميل يختارها بتتحول لوحدها
              لتكلفة. دي المفاتيح اللي تهمك كل يوم، والباقي تحت «متقدم».
            </small>
          </div>
          <div className="auto-levers">
            {numberField("نسبة الربح ٪", auto.markupPct,
              (v) => patchAuto({ markupPct: v }), "بتتزود على التكلفة كلها.")}
            {moneyField("أقل سعر للشغلانة (جنيه)", auto.minPrice,
              (v) => patchAuto({ minPrice: v }), "السعر عمره ما ينزل عن الرقم ده.")}
            <label className="field">
              تقريب السعر
              <select value={auto.roundingStep}
                onChange={(event) => patchAuto({ roundingStep: Number(event.target.value) as Product["autoPricing"]["roundingStep"] })}>
                {[1, 5, 10, 25, 50, 100].map((step) => (
                  <option key={step} value={step}>لأقرب {step} جنيه</option>
                ))}
              </select>
              <small>السعر النهائي بيتقرب للرقم ده.</small>
            </label>
          </div>
          <label className="cc-check">
            <input type="checkbox" checked={auto.sharedSheet}
              onChange={(event) => patchAuto({ sharedSheet: event.target.checked })} />
            شغل مجمّع على فرخ مشترك — أرخص للكميات الصغيرة (زي الكروت والفلايرات)
          </label>

          <section className="auto-example" aria-label="مثال حي بسعر العميل">
            <h4>جرّب بنفسك — ده السعر اللي العميل هيشوفه</h4>
            {groups.length ? (
              <div className="auto-example-choices">
                {picked.map(({ group, value }) => (
                  <label className="field" key={group.id}>
                    {group.name}
                    <select value={value.id}
                      onChange={(event) =>
                        setPicks((current) => ({ ...current, [group.id]: event.target.value }))}>
                      {group.values.map((option) => (
                        <option key={option.id} value={option.id}>{option.label}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            ) : (
              <small>
                المنتج ده لسه من غير اختيارات عميل، فالمثال على كمية{" "}
                {example.quantity} قطعة. اربط اختيارات من خطوة «اختيارات العميل»
                عشان تجرب الورق والحماية هنا.
              </small>
            )}
            {example.total !== null ? (
              <>
                <div className="auto-example-price" aria-live="polite">
                  <span>
                    سعر العميل لـ{example.quantity} قطعة
                    {example.quantity > 1 && (
                      <> · {egpText(Math.round((example.total / example.quantity) * 100) / 100)} للقطعة</>
                    )}
                  </span>
                  <strong>{egpText(example.total)}</strong>
                </div>
                <small>
                  التكلفة {egpText(example.result.cost)} + ربحك{" "}
                  {egpText(Math.max(0, Math.round((example.total - example.result.cost) * 100) / 100))}
                  {example.delta > 0 && <> (منهم {egpText(example.delta)} إضافة اختيار لسه مش متسعّر في بياناته)</>}.
                  غيّر أي اختيار أو نسبة الربح والسعر هيتحرك قدامك على طول.
                </small>
                <details>
                  <summary>إزاي اتحسب؟</summary>
                  <ol>
                    {autoPriceExampleLines(auto, {
                      quantity: example.quantity,
                      sides: example.sides,
                      paperName: config.papers.find(
                        (item) => item.id === (picked.map(({ value }) => value.paperId).find(Boolean) || auto.paperId),
                      )?.name,
                    }, example.result).map((line, index) => (
                      <li key={index}>{line}</li>
                    ))}
                  </ol>
                </details>
              </>
            ) : (
              <p role="alert" className="error">
                التركيبة دي لسه من غير سعر
                {example.result.missing.length ? `: ${example.result.missing.join(" ")}` : " — فيه اختيار إضافته فاضية ولسه مش مربوط ببيانات متسعّرة."}
                {" "}العميل هيشوف «يُأكد على واتساب» بدل رقم غلط.
              </p>
            )}
          </section>

          <details className="auto-advanced">
            <summary>متقدم — تكاليف ومقاسات داخلية (مش محتاجها كل يوم)</summary>
            <div className="pm-stack">
              <small>
                دي التكاليف اللي السيستم بيحسب منها. الورق والتشطيب المتسعّرين
                في بياناتهم بيتحسبوا منها على طول، والأرقام اللي هنا بديل بس
                لحد ما تسعّرهم هناك.
              </small>
              <div className="pm-pair">
                {numberField("عرض المنتج (مم)", auto.itemW, (v) => patchAuto({ itemW: v }))}
                {numberField("طول المنتج (مم)", auto.itemH, (v) => patchAuto({ itemH: v }))}
                {numberField("عرض الفرخ (مم)", auto.sheetW, (v) => patchAuto({ sheetW: v }))}
                {numberField("طول الفرخ (مم)", auto.sheetH, (v) => patchAuto({ sheetH: v }))}
              </div>
              <label className="field">
                الورق الأساسي من بيانات الورق
                <select value={auto.paperId} onChange={(event) => patchAuto({ paperId: event.target.value })}>
                  <option value="">من غير ربط — استخدم سعر الفرخ تحت</option>
                  {config.papers.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}{Number(item.pricePerUnit) > 0 ? ` — ${item.pricePerUnit} جنيه` : " — لسه ما اتسعّرش"}
                    </option>
                  ))}
                </select>
                <small>اختيار العميل لنوع الورق بيغلب الورق الأساسي ده.</small>
              </label>
              <div className="pm-pair">
                {moneyField("سعر فرخ الورق (جنيه)", auto.paperSheetPrice, (v) => patchAuto({ paperSheetPrice: v }))}
                {moneyField("سعر نقرة الطباعة للفرخ للوش (جنيه)", auto.clickCost, (v) => patchAuto({ clickCost: v }))}
                {moneyField("تجهيز الطباعة (جنيه)", auto.setupCost, (v) => patchAuto({ setupCost: v }))}
                {moneyField("تشطيب لكل فرخ (جنيه)", auto.finishingPerSheet, (v) => patchAuto({ finishingPerSheet: v }),
                  "بديل بس لو التشطيب المربوط لسه ما اتسعّرش في بياناته.")}
                {numberField("أفرخ تجهيز (هالك ثابت)", auto.setupSheets, (v) => patchAuto({ setupSheets: Math.max(0, Math.floor(v)) }))}
                {numberField("هالك تشغيل ٪", auto.runWastePct, (v) => patchAuto({ runWastePct: v }))}
                {numberField("هالك تشطيب ٪", auto.finishingWastePct, (v) => patchAuto({ finishingWastePct: v }))}
                {numberField("مصاريف عامة ٪", auto.overheadPct, (v) => patchAuto({ overheadPct: v }))}
              </div>
              <label className="field">
                تشطيب أساسي مربوط من بيانات التشطيب
                <select multiple value={auto.finishingIds}
                  onChange={(event) => patchAuto({
                    finishingIds: [...event.target.selectedOptions].map((option) => option.value),
                  })}>
                  {config.finishing.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}{Number(item.price) > 0 ? ` — ${item.price} جنيه` : " — لسه ما اتسعّرش"}
                    </option>
                  ))}
                </select>
                <small>اختار بCtrl. اختيار العميل للحماية بيتزود على الأساسي ده.</small>
              </label>
              <label className="cc-check">
                <input type="checkbox" checked={auto.taxEnabled}
                  onChange={(event) => patchAuto({ taxEnabled: event.target.checked })} />
                ضريبة قيمة مضافة 14٪ (مقفولة افتراضيًا)
              </label>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}


// ---------------------------------------------------------------------------
// Combination price matrix (detailed-price products)
// ---------------------------------------------------------------------------

type CombinationEntry = Product["combinationPrices"][number];

function combinationKey(selections: { groupId: string; valueId: string }[]): string {
  return selections.map((sel) => `${sel.groupId}:${sel.valueId}`).sort().join("|");
}

/** Price per option combination, e.g. وش واحد/وش وضهر x 100/200/500/1000.
 * The owner picks which assigned groups form the matrix; prices start empty
 * and an empty combination never shows an invented total. */
export function CombinationPriceEditor({
  config,
  product,
  update,
}: {
  config: ShopConfig;
  product: Product;
  update: (values: Partial<Product>) => void;
}) {
  const [bulk, setBulk] = useState("");
  const groups = new Map(config.choiceGroups.map((group) => [group.id, group]));
  const assigned = product.customerChoices
    .map((assignment) => {
      const group = groups.get(assignment.groupId);
      if (!group) return null;
      const overrides = new Map(
        assignment.valueOverrides.map((override) => [override.valueId, override]),
      );
      const values = group.values
        .filter((value) => overrides.get(value.id)?.enabled !== false)
        .map((value) => ({
          id: value.id,
          label: overrides.get(value.id)?.label ?? value.label,
        }));
      return values.length ? { id: group.id, name: group.name, values } : null;
    })
    .filter((item): item is NonNullable<typeof item> => !!item);
  const dimensions = product.priceMatrixGroupIds.filter((groupId) =>
    assigned.some((group) => group.id === groupId),
  );
  const dimensionGroups = dimensions
    .map((groupId) => assigned.find((group) => group.id === groupId)!)
    .filter(Boolean);
  const combos: { selections: { groupId: string; valueId: string }[]; label: string }[] = [];
  if (dimensionGroups.length) {
    let rows: { selections: { groupId: string; valueId: string }[]; labels: string[] }[] = [
      { selections: [], labels: [] },
    ];
    for (const group of dimensionGroups) {
      rows = rows.flatMap((row) =>
        group.values.map((value) => ({
          selections: [...row.selections, { groupId: group.id, valueId: value.id }],
          labels: [...row.labels, `${group.name}: ${value.label}`],
        })),
      );
      if (rows.length > 128) break;
    }
    for (const row of rows.slice(0, 128))
      combos.push({ selections: row.selections, label: row.labels.join(" · ") });
  }
  const tooMany =
    dimensionGroups.reduce((total, group) => total * group.values.length, 1) > 128;
  const existing = new Map(
    product.combinationPrices.map((entry) => [combinationKey(entry.selections), entry]),
  );
  const filled = combos.filter(
    (combo) => Number(existing.get(combinationKey(combo.selections))?.price) > 0,
  ).length;

  function writeEntries(next: Map<string, CombinationEntry>, dims = dimensions) {
    update({
      priceMatrixGroupIds: dims,
      combinationPrices: combos.map((combo) => {
        const entry = next.get(combinationKey(combo.selections));
        return {
          selections: combo.selections,
          price: entry?.price ?? "",
          cost: entry?.cost ?? "",
          seeded: entry?.seeded ?? false,
        };
      }),
    });
  }
  function setEntry(combo: (typeof combos)[number], field: "price" | "cost", value: string) {
    const next = new Map(existing);
    const key = combinationKey(combo.selections);
    const entry = next.get(key) ?? { selections: combo.selections, price: "", cost: "", seeded: false };
    // Editing a seeded launch price marks it reviewed.
    next.set(key, { ...entry, selections: combo.selections, [field]: value, seeded: false });
    writeEntries(next);
  }
  function toggleDimension(groupId: string, checked: boolean) {
    const dims = checked
      ? [...dimensions, groupId]
      : dimensions.filter((item) => item !== groupId);
    // Changing dimensions rebuilds the table; old prices only carry over
    // when the combination key is unchanged.
    const dimGroups = dims
      .map((id) => assigned.find((group) => group.id === id))
      .filter((group): group is NonNullable<typeof group> => !!group);
    let rows: { selections: { groupId: string; valueId: string }[] }[] = [{ selections: [] }];
    for (const group of dimGroups)
      rows = rows.flatMap((row) =>
        group.values.map((value) => ({
          selections: [...row.selections, { groupId: group.id, valueId: value.id }],
        })),
      );
    update({
      priceMatrixGroupIds: dims,
      combinationPrices: rows.slice(0, 500).map((row) => {
        const entry = existing.get(combinationKey(row.selections));
        return {
          selections: row.selections,
          price: entry?.price ?? "",
          cost: entry?.cost ?? "",
          seeded: entry?.seeded ?? false,
        };
      }),
    });
  }

  return (
    <div className="cc-card pm-stack" aria-label="أسعار التركيبات">
      <h4>سعر كل تركيبة ({filled}/{combos.length} متسعّرة){product.seededPrice && " — أسعار مبدئية للمراجعة"}</h4>
      <small>
        اختار المجموعات اللي بتكوّن التركيبة المسعّرة، زي «وش / وش وضهر» و
        «الكمية»، واكتب سعر كل تركيبة بالجنيه. الخانة الفاضية معناها التركيبة
        لسه مش متسعّرة ومش هيظهر لها سعر. إضافات باقي الاختيارات (زي نوع
        الورق والحماية) بتتزود على سعر التركيبة لو مسعّرة فوق.
      </small>
      <div className="pm-row">
        {assigned.map((group) => (
          <label key={group.id} className="cc-check">
            <input
              type="checkbox"
              checked={dimensions.includes(group.id)}
              onChange={(event) => toggleDimension(group.id, event.target.checked)}
            />
            {group.name}
          </label>
        ))}
      </div>
      {!dimensions.length && (
        <p className="notice">اختار مجموعة واحدة على الأقل عشان يظهر جدول أسعار التركيبات.</p>
      )}
      {tooMany && (
        <p role="alert" className="error">
          التركيبات أكتر من 128. قلّل مجموعات الجدول أو اختياراتها عشان الجدول يفضل سهل.
        </p>
      )}
      {!!combos.length && !tooMany && (
        <>
          <div className="pm-row">
            <label className="field cc-price">
              املأ الخانات الفاضية بسعر واحد (جنيه)
              <input
                dir="ltr"
                inputMode="decimal"
                value={bulk}
                onChange={(event) => setBulk(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="button secondary"
              disabled={!bulk.trim()}
              onClick={() => {
                const next = new Map(existing);
                for (const combo of combos) {
                  const key = combinationKey(combo.selections);
                  const entry = next.get(key);
                  if (!entry?.price)
                    next.set(key, {
                      selections: combo.selections,
                      price: bulk.trim(),
                      cost: entry?.cost ?? "",
                      seeded: false,
                    });
                }
                writeEntries(next);
              }}
            >
              املأ الفاضي
            </button>
          </div>
          <ul className="cc-values">
            {combos.map((combo) => {
              const entry = existing.get(combinationKey(combo.selections));
              return (
                <li key={combinationKey(combo.selections)} className="cc-value pm-stack">
                  <strong>{combo.label}</strong>
                  <div className="pm-pair">
                    <label className="field">
                      السعر بالجنيه
                      <input
                        dir="ltr"
                        inputMode="decimal"
                        placeholder="لسه مش متسعّرة"
                        value={entry?.price ?? ""}
                        onChange={(event) => setEntry(combo, "price", event.target.value)}
                      />
                    </label>
                    <label className="field">
                      التكلفة بالجنيه (اختياري)
                      <input
                        dir="ltr"
                        inputMode="decimal"
                        placeholder="اختياري"
                        value={entry?.cost ?? ""}
                        onChange={(event) => setEntry(combo, "cost", event.target.value)}
                      />
                    </label>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared library editor (its own dashboard tab)
// ---------------------------------------------------------------------------

export function ChoiceLibraryEditor({
  config,
  version,
  editorGuard,
  refresh,
}: {
  config: ShopConfig;
  version: string;
  editorGuard: Ref<EditorGuard>;
  refresh: () => Promise<void>;
}) {
  const [initial, setInitial] = useState<ChoiceGroup[]>(() =>
    structuredClone(config.choiceGroups),
  );
  const [groups, setGroups] = useState<ChoiceGroup[]>(() =>
    structuredClone(config.choiceGroups),
  );
  const [baseVersion, setBaseVersion] = useState(version);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  const confirmed = useRef(false);
  const notice = useRef<HTMLDivElement>(null);

  const dirty = useMemo(
    () => JSON.stringify(groups) !== JSON.stringify(initial),
    [groups, initial],
  );
  const stale = baseVersion !== version;

  // A refresh that brings a newer config version replaces the local copy
  // only when there is nothing unsaved to lose (render-time state adjustment,
  // per React docs, instead of an effect).
  const [seenVersion, setSeenVersion] = useState(version);
  if (version !== seenVersion) {
    setSeenVersion(version);
    if (!dirty) {
      setInitial(structuredClone(config.choiceGroups));
      setGroups(structuredClone(config.choiceGroups));
      setBaseVersion(version);
    }
  }

  useEffect(() => {
    if (feedback) notice.current?.focus();
  }, [feedback]);

  const changed = useCallback(
    () => !confirmed.current && dirty,
    [dirty],
  );
  useImperativeHandle(
    editorGuard,
    (): EditorGuard => ({ section: "choiceGroups", version: baseVersion, changed }),
    [baseVersion, changed],
  );

  const assignedProducts = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const product of config.products)
      for (const assignment of product.customerChoices) {
        const list = map.get(assignment.groupId) ?? [];
        list.push(product);
        map.set(assignment.groupId, list);
      }
    return map;
  }, [config.products]);

  const deletedAssigned = initial.filter(
    (group) =>
      !groups.some((item) => item.id === group.id) &&
      (assignedProducts.get(group.id)?.length ?? 0) > 0,
  );
  const errors = choiceGroupErrors(groups);

  const paperGroups = useMemo(() => {
    const map = new Map<string, ShopConfig["papers"]>();
    for (const paper of config.papers) {
      const key = paper.group?.trim() || "ورق تاني";
      map.set(key, [...(map.get(key) ?? []), paper]);
    }
    return [...map.entries()];
  }, [config.papers]);

  function patchGroup(index: number, values: Partial<ChoiceGroup>) {
    confirmed.current = false;
    setGroups((current) =>
      current.map((group, i) => (i === index ? { ...group, ...values } : group)),
    );
  }
  function addGroup() {
    const id = uniqueId("choice", new Set(groups.map((group) => group.id)));
    const valueId = uniqueId("value", new Set());
    const draft: ChoiceGroup = {
      id,
      name: "اختيار جديد",
      description: "",
      active: true,
      defaultValueId: valueId,
      values: [
        {
          id: valueId,
          label: "اختيار 1",
          hint: "",
          priceDelta: "",
          paperId: "",
          finishingIds: [],
        },
      ],
    };
    setEditing({ draft, isNew: true, snapshot: JSON.stringify(draft) });
  }



  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{
    draft: ChoiceGroup;
    isNew: boolean;
    snapshot: string;
  } | null>(null);

  const visibleGroups = groups
    .map((group, index) => ({ group, index }))
    .filter(({ group }) => {
      const needle = query.trim().toLowerCase();
      if (!needle) return true;
      return [group.name, group.id, ...group.values.map((value) => value.label)]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });

  async function save(nextGroups: ChoiceGroup[] = groups): Promise<boolean> {
    if (busy || stale) return false;
    const saveErrors = choiceGroupErrors(nextGroups);
    if (saveErrors.length) {
      setFeedback({ error: true, text: saveErrors[0] });
      return false;
    }
    const deletedNext = initial.filter(
      (group) =>
        !nextGroups.some((item) => item.id === group.id) &&
        (assignedProducts.get(group.id)?.length ?? 0) > 0,
    );
    if (
      deletedNext.length &&
      !window.confirm(
        `هتحذف ${deletedNext.length} مجموعة مربوطة بمنتجات (${deletedNext
          .map(
            (group) =>
              `«${group.name}» من ${assignedProducts.get(group.id)?.length ?? 0} منتج`,
          )
          .join("، ")}). الحفظ هيشيل ربطها من المنتجات دي نهائيًا. أكمل الحفظ؟`,
      )
    )
      return false;
    setBusy(true);
    setFeedback(undefined);
    try {
      await api(
        "admin",
        { section: "choiceGroups", value: nextGroups, version: baseVersion },
        "PATCH",
      );
    } catch (error) {
      setBusy(false);
      setFeedback({
        error: true,
        text:
          error instanceof UnconfirmedResponse
            ? "الاتصال اتقطع ومش متأكدين إن التغيير اتحفظ. حدّث البيانات وراجع المكتبة قبل إعادة المحاولة."
            : error instanceof Error
              ? error.message
              : "تعذّر حفظ اختيارات العميل.",
      });
      return false;
    }
    confirmed.current = true;
    setGroups(structuredClone(nextGroups));
    setInitial(structuredClone(nextGroups));
    try {
      await refresh();
      setFeedback({
        text: "اتحفظت اختيارات العميل. المنتجات المربوطة هتظهر للعميل بالاختيارات دي على طول.",
      });
    } catch {
      setFeedback({
        error: true,
        text: "تم الحفظ. تعذّر تحديث البيانات، فحدّث الصفحة قبل أي تعديل جديد من غير ما تحفظ تاني.",
      });
    } finally {
      setBusy(false);
    }
    return true;
  }

  function confirmDeactivate(group: ChoiceGroup): boolean {
    const attached = assignedProducts.get(group.id)?.length ?? 0;
    return window.confirm(
      `إيقاف مجموعة «${group.name}»؟` +
        (attached
          ? ` المجموعة مربوطة بـ${attached} منتج، وهتختفي منهم كلهم لحد ما تفعّلها تاني. الربط نفسه مش هيتمسح.`
          : " هتختفي من العميل لحد ما تفعّلها تاني."),
    );
  }

  function toggleGroupActive(index: number) {
    const group = groups[index];
    if (group.active && !confirmDeactivate(group)) return;
    patchGroup(index, { active: !group.active });
  }

  function openEdit(group: ChoiceGroup) {
    const draft = structuredClone(group);
    setEditing({ draft, isNew: false, snapshot: JSON.stringify(draft) });
  }

  function patchDraft(values: Partial<ChoiceGroup>) {
    setEditing((current) =>
      current ? { ...current, draft: { ...current.draft, ...values } } : current,
    );
  }
  function patchDraftValue(valueIndex: number, values: Partial<ChoiceValue>) {
    setEditing((current) =>
      current
        ? {
            ...current,
            draft: {
              ...current.draft,
              values: current.draft.values.map((value, i) =>
                i === valueIndex ? { ...value, ...values } : value,
              ),
            },
          }
        : current,
    );
  }
  function deleteDraftValue(valueIndex: number) {
    if (!editing) return;
    const { draft } = editing;
    const value = draft.values[valueIndex];
    if (draft.values.length <= 1) return;
    const assigned = assignedProducts.get(draft.id)?.length ?? 0;
    if (
      !window.confirm(
        `حذف اختيار «${value.label}» من «${draft.name}»؟` +
          (assigned
            ? ` المجموعة مربوطة بـ${assigned} منتج، وأي تخصيص للاختيار ده على المنتجات هيتشال عند الحفظ.`
            : ""),
      )
    )
      return;
    const values = draft.values.filter((_, i) => i !== valueIndex);
    patchDraft({
      values,
      defaultValueId:
        draft.defaultValueId === value.id ? values[0].id : draft.defaultValueId,
    });
  }

  async function commitDraft(): Promise<boolean> {
    if (!editing) return false;
    const nextGroups = editing.isNew
      ? [...groups, editing.draft]
      : groups.map((group) =>
          group.id === editing.draft.id ? editing.draft : group,
        );
    const saved = await save(nextGroups);
    if (saved) setEditing(null);
    return saved;
  }

  const draft = editing?.draft;
  const draftAttached = draft
    ? (assignedProducts.get(draft.id) ?? [])
    : [];

  return (
    <section className="product-manager cc-library" dir="rtl" aria-label="اختيارات العميل">
      <div className="pm-stack">
        <div className="pm-row pm-between">
          <h2>اختيارات العميل <bdi>({groups.length})</bdi></h2>
          <button type="button" className="button" onClick={addGroup} disabled={busy}>
            <Plus aria-hidden size={18} /> مجموعة جديدة
          </button>
        </div>
        <p>
          الاختيارات البسيطة اللي العميل بيختار منها على صفحة المنتج، وربطها
          الفني من ورا الكواليس. دوس «تعديل» على أي مجموعة عشان تفتحها في
          صفحة تعديل كاملة، واربط المجموعات بالمنتجات من تعديل كل منتج.
        </p>
        {feedback && (
          <div
            className={feedback.error ? "error pm-row" : "notice pm-row"}
            tabIndex={-1}
            role={feedback.error ? "alert" : "status"}
            ref={notice}
          >
            {feedback.text}
          </div>
        )}
        {stale && (
          <p role="alert" className="error">
            بيانات المتجر اتغيّرت من جهاز تاني. تعديلاتك لسه هنا، بس الحفظ
            موقوف لحد ما تحدّث البيانات وتراجع المكتبة من جديد.
          </p>
        )}
        {!!deletedAssigned.length && (
          <p role="alert" className="error">
            حذفت مجموعات مربوطة بمنتجات:{" "}
            {deletedAssigned
              .map(
                (group) =>
                  `«${group.name}» (${assignedProducts.get(group.id)?.length ?? 0} منتج)`,
              )
              .join("، ")}
            . عند الحفظ هيتشال ربطها من المنتجات دي نهائيًا.
          </p>
        )}
        {!!errors.length && dirty && (
          <div className="error" role="alert">
            <strong>قبل الحفظ، راجع:</strong>
            <ul>
              {errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          </div>
        )}
        <label className="field">
          بحث في مجموعات الاختيارات
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="اسم المجموعة أو اختيار جواها"
          />
        </label>
        {!groups.length && (
          <p className="notice">
            المكتبة فاضية. العميل مش هيشوف أي اختيارات على المنتجات. اعمل
            مجموعة جديدة أو سيبها فاضية لو ده قصدك — الحفظ هيحترم اختيارك ومش
            هيرجع يضيف حاجة من نفسه.
          </p>
        )}
        {!!groups.length && !visibleGroups.length && (
          <p className="notice" role="status">
            مفيش مجموعات مطابقة لبحثك.
          </p>
        )}
        {!editing && (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>المجموعة</th><th>مربوطة بـ</th><th>الاختيارات</th><th>الحالة</th><th>إجراءات</th></tr></thead>
            <tbody>
              {visibleGroups.map(({ group, index }) => {
                const linked = assignedProducts.get(group.id) ?? [];
                const attached = linked.length;
                // Duplicate names («الكمية», «المقاس»…) are told apart by
                // scope: the products each group is actually linked to.
                const duplicateName = groups.filter(
                  (item) => item.name.trim() && item.name.trim() === group.name.trim(),
                ).length > 1;
                const scope = attached
                  ? `مربوطة بـ${linked.slice(0, 3).map((product) => product.name).join("، ")}${attached > 3 ? ` و${attached - 3} منتج تاني` : ""}`
                  : "مش مربوطة بمنتج لسه";
                return (
                  <tr key={group.id} data-choice-group-id={group.id}>
                    <td><strong><bdi>{group.name || "مجموعة من غير اسم"}</bdi></strong>
                      {duplicateName && <> <span className="pm-status">اسم مكرر</span></>}
                      <br /><small>{scope}</small></td>
                    <td>{attached} منتج</td>
                    <td>{group.values.length} اختيار<br /><small>{group.values.map((value) => value.label).join(" / ")}</small></td>
                    <td>
                      <select className="cell-select" aria-label={`حالة مجموعة ${group.name} — ${scope}`}
                        value={group.active ? "active" : "off"} disabled={busy}
                        onChange={() => toggleGroupActive(index)}>
                        <option value="active">مفعّلة للعميل</option>
                        <option value="off">موقوفة</option>
                      </select>
                    </td>
                    <td>
                      <RowMenu label={`إجراءات مجموعة ${group.name} — ${scope}`} items={[
                        { label: "تعديل كامل", disabled: busy, onSelect: () => openEdit(group) },
                        { label: "تقديم في الترتيب", disabled: index === 0 || busy, onSelect: () => { confirmed.current = false; setGroups(move(groups, index, -1)); } },
                        { label: "تأخير في الترتيب", disabled: index === groups.length - 1 || busy, onSelect: () => { confirmed.current = false; setGroups(move(groups, index, 1)); } },
                        { label: "نسخ المجموعة", disabled: busy, onSelect: () => {
                          const copy = structuredClone(group);
                          copy.id = uniqueId("choice", new Set(groups.map((item) => item.id)));
                          copy.name = `${group.name} (نسخة)`;
                          confirmed.current = false;
                          setGroups([...groups, copy]);
                        } },
                        { label: group.active ? "إيقاف المجموعة" : "تفعيل المجموعة", disabled: busy, onSelect: () => toggleGroupActive(index) },
                        { label: "حذف المجموعة", danger: true, disabled: busy, onSelect: () => {
                          if (!window.confirm(`حذف مجموعة «${group.name}»؟${attached ? ` مربوطة بـ${attached} منتج وهيتشال ربطها عند الحفظ.` : ""}`)) return;
                          confirmed.current = false;
                          setGroups(groups.filter((item) => item.id !== group.id));
                        } },
                      ]} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
        <div className="pm-row pm-between cc-savebar">
          <span role="status">
            {busy
              ? "جاري الحفظ…"
              : dirty
                ? "فيه تعديلات لسه ما اتحفظتش (ترتيب أو إيقاف مجموعات)."
                : "كل التعديلات محفوظة."}
          </span>
          <div className="pm-row">
            <button
              type="button"
              className="button secondary"
              disabled={!dirty || busy}
              onClick={() => {
                if (window.confirm("إلغاء كل التعديلات اللي ما اتحفظتش؟")) {
                  confirmed.current = false;
                  if (stale) {
                    setInitial(structuredClone(config.choiceGroups));
                    setGroups(structuredClone(config.choiceGroups));
                    setBaseVersion(version);
                  } else {
                    setGroups(structuredClone(initial));
                  }
                  setFeedback(undefined);
                }
              }}
            >
              <RotateCcw aria-hidden size={17} /> إلغاء التعديلات
            </button>
            <button
              type="button"
              className="button"
              disabled={!dirty || busy || stale || !!errors.length}
              onClick={() => void save()}
            >
              <Check aria-hidden size={18} /> حفظ اختيارات العميل
            </button>
          </div>
        </div>
      </div>

      {editing && draft && (
        <EditPage
          title={`تعديل مجموعة: ${draft.name || "اختيار جديد"}`}
          backLabel="رجوع لجدول المجموعات"
          onBack={() => {
            if (JSON.stringify(draft) === editing.snapshot ||
                window.confirm("الرجوع من غير حفظ تعديلات المجموعة؟"))
              setEditing(null);
          }}
        >
          <div className="pm-stack cc-group-editor">
            <div className="pm-editor-head">
              <h2>{editing.isNew ? "مجموعة جديدة" : `تعديل: ${draft.name || "مجموعة من غير اسم"}`}</h2>
              <p>
                مربوطة بـ{draftAttached.length} منتج
                {!!draftAttached.length &&
                  `: ${draftAttached.slice(0, 3).map((product) => product.name).join("، ")}${draftAttached.length > 3 ? ` و${draftAttached.length - 3} منتج تاني` : ""}`}
                {" · "}الكود <bdi dir="ltr">{draft.id}</bdi>
              </p>
            </div>
            <p className="notice">
              إضافة السعر: سيبها فاضية لو السعر يُأكد على واتساب، واكتب 0 لو
              الاختيار من غير إضافة، أو اكتب رقم بالجنيه بيتزود مرة واحدة على
              إجمالي سطر الطلب.
            </p>
            <div className="pm-pair">
              <label className="field">
                اسم المجموعة كما يظهر للعميل
                <input
                  maxLength={120}
                  value={draft.name}
                  onChange={(event) => patchDraft({ name: event.target.value })}
                />
              </label>
              <label className="field">
                الاختيار الافتراضي
                <select
                  value={draft.defaultValueId}
                  onChange={(event) =>
                    patchDraft({ defaultValueId: event.target.value })
                  }
                >
                  <option value="">أول اختيار مفعّل</option>
                  {draft.values.map((value) => (
                    <option key={value.id} value={value.id}>
                      {value.label || value.id}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="field">
              وصف قصير تحت الاسم (اختياري)
              <input
                maxLength={300}
                value={draft.description}
                onChange={(event) =>
                  patchDraft({ description: event.target.value })
                }
              />
            </label>
            <label className="cc-check">
              <input
                type="checkbox"
                checked={draft.active}
                onChange={(event) => {
                  if (!event.target.checked && draft.active && !confirmDeactivate(draft))
                    return;
                  patchDraft({ active: event.target.checked });
                }}
              />
              <strong>مفعّلة للعميل</strong>
              <small>إيقافها بيخفيها من كل المنتجات المربوطة بيها من غير ما يمسح الربط.</small>
            </label>

            <ul className="cc-values">
              {draft.values.map((value, valueIndex) => (
                <li key={value.id} className="cc-value pm-stack">
                  <div className="pm-row pm-between">
                    <strong>
                      {value.label || "اختيار من غير اسم"}
                      {draft.defaultValueId === value.id && " · الافتراضي"}
                    </strong>
                    <div className="pm-row">
                      <button
                        type="button"
                        aria-label={`تقديم ${value.label}`}
                        disabled={valueIndex === 0}
                        onClick={() =>
                          patchDraft({ values: move(draft.values, valueIndex, -1) })
                        }
                      >
                        <ArrowUp aria-hidden size={16} />
                      </button>
                      <button
                        type="button"
                        aria-label={`تأخير ${value.label}`}
                        disabled={valueIndex === draft.values.length - 1}
                        onClick={() =>
                          patchDraft({ values: move(draft.values, valueIndex, 1) })
                        }
                      >
                        <ArrowDown aria-hidden size={16} />
                      </button>
                      <button
                        type="button"
                        className="text-link cc-danger"
                        disabled={draft.values.length <= 1}
                        title={
                          draft.values.length <= 1
                            ? "المجموعة محتاجة اختيار واحد على الأقل"
                            : undefined
                        }
                        onClick={() => deleteDraftValue(valueIndex)}
                      >
                        <Trash2 aria-hidden size={16} /> حذف
                      </button>
                    </div>
                  </div>
                  <div className="pm-pair">
                    <label className="field">
                      اسم الاختيار كما يظهر للعميل
                      <input
                        maxLength={120}
                        value={value.label}
                        onChange={(event) =>
                          patchDraftValue(valueIndex, { label: event.target.value })
                        }
                      />
                    </label>
                    <label className="field">
                      وصف قصير (إحساس أو استخدام)
                      <input
                        maxLength={200}
                        value={value.hint}
                        placeholder="زي: اختيار مقترح"
                        onChange={(event) =>
                          patchDraftValue(valueIndex, { hint: event.target.value })
                        }
                      />
                    </label>
                  </div>
                  <div className="pm-pair">
                    <label className="field">
                      إضافة السعر بالجنيه على إجمالي السطر
                      <input
                        dir="ltr"
                        inputMode="decimal"
                        value={value.priceDelta}
                        placeholder="يُأكد على واتساب"
                        onChange={(event) =>
                          patchDraftValue(valueIndex, {
                            priceDelta: event.target.value,
                          })
                        }
                      />
                      <small>
                        فاضية = يُأكد على واتساب · 0 = من غير إضافة · رقم =
                        إضافة بالجنيه. الحالي: {priceDeltaText(value.priceDelta)}
                      </small>
                    </label>
                    <label className="field">
                      الورق المرتبط فنيًا
                      <select
                        value={value.paperId ?? ""}
                        onChange={(event) =>
                          patchDraftValue(valueIndex, {
                            paperId: event.target.value,
                          })
                        }
                      >
                        <option value="">من غير ربط ورق</option>
                        {paperGroups.map(([label, papers]) => (
                          <optgroup key={label} label={label}>
                            {papers.map((paper) => (
                              <option key={paper.id} value={paper.id}>
                                {paper.name}
                                {paper.gsm ? ` · ${paper.gsm} جرام` : ""}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                      <small>العميل مش بيشوف الربط ده؛ بيظهر لفريقك في الطلب.</small>
                    </label>
                  </div>
                  <div className="pm-pair">
                    <label className="field">
                      الأوجه المرتبطة
                      <select
                        value={value.sides ?? ""}
                        onChange={(event) =>
                          patchDraftValue(valueIndex, {
                            sides: event.target.value
                              ? (Number(event.target.value) as 1 | 2)
                              : undefined,
                          })
                        }
                      >
                        <option value="">من غير تحديد أوجه</option>
                        <option value="1">وش واحد</option>
                        <option value="2">وش وضهر</option>
                      </select>
                    </label>
                    <label className="field">
                      الكمية المرتبطة
                      <input
                        dir="ltr"
                        type="number"
                        min={1}
                        max={100000}
                        value={
                          value.quantity !== undefined &&
                          Number.isFinite(value.quantity)
                            ? value.quantity
                            : ""
                        }
                        placeholder="من غير كمية"
                        onChange={(event) =>
                          patchDraftValue(valueIndex, {
                            quantity: event.target.value
                              ? event.target.valueAsNumber
                              : undefined,
                          })
                        }
                      />
                    </label>
                  </div>
                  <details>
                    <summary>
                      التشطيبات المرتبطة فنيًا ({value.finishingIds.length})
                    </summary>
                    <div className="pm-checks">
                      {config.finishing.map((item) => (
                        <label key={item.id} className="cc-check">
                          <input
                            type="checkbox"
                            checked={value.finishingIds.includes(item.id)}
                            onChange={(event) =>
                              patchDraftValue(valueIndex, {
                                finishingIds: event.target.checked
                                  ? [...value.finishingIds, item.id]
                                  : value.finishingIds.filter(
                                      (id) => id !== item.id,
                                    ),
                              })
                            }
                          />
                          {item.name}
                        </label>
                      ))}
                      {!config.finishing.length && (
                        <small>مفيش عمليات تشطيب في البيانات الفنية لسه.</small>
                      )}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="button secondary cc-add-value"
              onClick={() => {
                const id = uniqueId(
                  "value",
                  new Set(draft.values.map((value) => value.id)),
                );
                patchDraft({
                  values: [
                    ...draft.values,
                    {
                      id,
                      label: `اختيار ${draft.values.length + 1}`,
                      hint: "",
                      priceDelta: "",
                      paperId: "",
                      finishingIds: [],
                    },
                  ],
                });
              }}
            >
              <Plus aria-hidden size={17} /> اختيار جديد في «{draft.name}»
            </button>
            <div className="pm-footer">
              <span role="status">
                {busy ? "جاري الحفظ…" : "الحفظ بيحفظ المجموعة دي في المكتبة على طول."}
              </span>
              <button
                type="button"
                className="button"
                data-action="save-choice-group"
                disabled={busy || stale}
                onClick={() => void commitDraft()}
              >
                <Check aria-hidden size={18} /> حفظ المجموعة
              </button>
            </div>
          </div>
        </EditPage>
      )}
    </section>
  );
}
