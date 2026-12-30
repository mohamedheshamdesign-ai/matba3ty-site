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
  Check,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { api, counted, productsCount, UnconfirmedResponse } from "@/lib/client";
import { plainNumber } from "@/lib/number-input";
import { NumberInput } from "./number-field";
import { PriceTicket, SheetDrawing } from "./price-ticket";
import type { ShopConfig } from "@/lib/schema";
import { autoPriceExampleLines, autoPriceForSelection } from "@/lib/auto-pricing";
import { resolveCustomerChoices } from "@/lib/customer-choices";
import { groupLabel, missingWeights, sharesName, suggestStaffNames } from "@/lib/choice-names";
import { ask } from "./confirm-dialog";
import type { EditorGuard } from "./admin";
import { RowMenu, EditPage } from "./row-menu";

export type ChoiceGroup = ShopConfig["choiceGroups"][number];
export type ChoiceValue = ChoiceGroup["values"][number];
type Product = ShopConfig["products"][number];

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
        errors.push(`الكمية المرتبطة بـ«${value.label || value.id}» لازم تكون عدد صحيح من 1 إلى 100000 أو فاضية.`);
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
  const machine = config.machines.find((item) => item.id === auto.machineId);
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
      <NumberInput value={value} onChange={onChange} />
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
        onChange={(event) => onChange(plainNumber(event.target.value))} />
      {hint && <small>{hint}</small>}
    </label>
  );
  const egpText = (value: number) =>
    `${value.toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 })} جنيه`;

  if (product.saleMode === "quote") {
    return (
      <div className="pm-stack" aria-label="سعر يبدأ من">
        <small>العميل بيشوف «يبدأ من» السعر ده، والنهائي يتأكد على واتساب. سيبه فاضي لو مش عايز تعرض سعر.</small>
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
      <fieldset className="pm-switch">
        <legend className="sr-only">السعر يتحسب إزاي؟</legend>
        {([["fixed", "أكتبه بنفسي", "سعر ثابت لكل اختيار في جدول."], ["auto", "السيستم يحسبه", "أوتوماتيك من التكلفة ونسبة ربحك."]] as const).map(([key, name, hint]) => (
          <label key={key}>
            <input type="radio" name="pricingMode" value={key} checked={product.pricingMode === key}
              onChange={() => update({ pricingMode: key })} />
            <span><strong>{name}</strong><small>{hint}</small></span>
          </label>
        ))}
      </fieldset>

      {product.pricingMode === "auto" && (
        <div className="pm-stack auto-pricing-editor" aria-label="التسعير الأوتوماتيك">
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
                {example.quantity} قطعة. ضيف اختيارات من «اللي العميل بيختاره»
                عشان تجرب الورق والحماية هنا.
              </small>
            )}
            {example.total !== null ? (
              <>
                <div className="ticket-pair">
                  <PriceTicket title="سعر العميل" result={example.result} total={example.total} quantity={example.quantity} />
                  <SheetDrawing auto={auto} machine={machine} />
                </div>
                {example.delta > 0 && <small>فيه {egpText(example.delta)} إضافة اختيار لسه مش متسعّر في بياناته، وداخلة في الربح فوق.</small>}
                <details>
                  <summary>إزاي اتحسب؟</summary>
                  <ol>
                    {autoPriceExampleLines(auto, {
                      quantity: example.quantity,
                      sides: example.sides,
                      machine,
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
              </div>
              <label className="field">
                الماكينة
                <select value={auto.machineId ?? ""} onChange={(event) => patchAuto({ machineId: event.target.value })}>
                  <option value="">من غير ربط — اكتب الأرقام تحت</option>
                  {config.machines.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
                <small>{machine ? "مقاس الفرخ وتكلفة الطباعة والهالك جايين من بيانات الماكينة." : "اربطه بماكينة، وتكلفتها تتغير هناك مرة واحدة لكل المنتجات."}</small>
              </label>
              {!machine && <div className="pm-pair">
                {numberField("عرض الفرخ (مم)", auto.sheetW, (v) => patchAuto({ sheetW: v }))}
                {numberField("طول الفرخ (مم)", auto.sheetH, (v) => patchAuto({ sheetH: v }))}
              </div>}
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
                {!machine && moneyField("سعر نقرة الطباعة للفرخ للوش (جنيه)", auto.clickCost, (v) => patchAuto({ clickCost: v }))}
                {!machine && moneyField("تجهيز الطباعة (جنيه)", auto.setupCost, (v) => patchAuto({ setupCost: v }))}
                {moneyField("تشطيب لكل فرخ (جنيه)", auto.finishingPerSheet, (v) => patchAuto({ finishingPerSheet: v }),
                  "بديل بس لو التشطيب المربوط لسه ما اتسعّرش في بياناته.")}
                {!machine && numberField("أفرخ تجهيز (هالك ثابت)", auto.setupSheets, (v) => patchAuto({ setupSheets: Math.max(0, Math.floor(v)) }))}
                {!machine && numberField("هالك تشغيل ٪", auto.runWastePct, (v) => patchAuto({ runWastePct: v }))}
                {!machine && numberField("هالك تشطيب ٪", auto.finishingWastePct, (v) => patchAuto({ finishingWastePct: v }))}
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

  const [editing, setEditing] = useState<{
    draft: ChoiceGroup;
    isNew: boolean;
    snapshot: string;
  } | null>(null);
  // An open edit page counts too: a refresh must not replace its base.
  const dirty = useMemo(
    () => JSON.stringify(groups) !== JSON.stringify(initial) ||
      (!!editing && JSON.stringify(editing.draft) !== editing.snapshot),
    [groups, initial, editing],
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
  const names = useMemo(() => suggestStaffNames(config, groups), [config, groups]);
  const visibleGroups = groups
    .map((group, index) => ({ group, index }))
    .filter(({ group }) => {
      const needle = query.trim().toLowerCase();
      if (!needle) return true;
      return [groupLabel(group), group.id, ...group.values.map((value) => value.label)]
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
      !(await ask({
        title: `تحذف ${deletedNext.map((group) => `«${group.name}»`).join("، ")}؟`,
        effect: `الحفظ هيشيلها نهائيًا من المنتجات المربوطة بيها (${deletedNext
          .map((group) => `«${group.name}»: ${assignedProducts.get(group.id)?.length ?? 0} منتج`)
          .join("، ")}).`,
        yes: "احذف واحفظ", danger: true,
      }))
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

  function confirmDeactivate(group: ChoiceGroup): Promise<boolean> {
    const attached = assignedProducts.get(group.id)?.length ?? 0;
    return ask({
      title: `توقف مجموعة «${group.name}»؟`,
      effect: attached
        ? `المجموعة مربوطة بـ${attached} منتج، وهتختفي منهم كلهم لحد ما تفعّلها تاني. الربط نفسه مش هيتمسح.`
        : "هتختفي من العميل لحد ما تفعّلها تاني.",
      yes: "وقّفها",
    });
  }

  async function toggleGroupActive(index: number) {
    const group = groups[index];
    if (group.active && !(await confirmDeactivate(group))) return;
    patchGroup(index, { active: !group.active });
  }

  function openEdit(group: ChoiceGroup) {
    const draft = structuredClone(group);
    setEditing({ draft, isNew: false, snapshot: JSON.stringify(draft) });
  }

  function patchDraft(values: Partial<ChoiceGroup>) {
    confirmed.current = false;
    setEditing((current) =>
      current ? { ...current, draft: { ...current.draft, ...values } } : current,
    );
  }
  function patchDraftValue(valueIndex: number, values: Partial<ChoiceValue>) {
    confirmed.current = false;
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
  async function deleteDraftValue(valueIndex: number) {
    if (!editing) return;
    const { draft } = editing;
    const value = draft.values[valueIndex];
    if (draft.values.length <= 1) return;
    const assigned = assignedProducts.get(draft.id)?.length ?? 0;
    if (
      !(await ask({
        title: `تحذف اختيار «${value.label}» من «${draft.name}»؟`,
        effect: assigned
          ? `المجموعة مربوطة بـ${assigned} منتج، وأي تخصيص للاختيار ده على المنتجات هيتشال عند الحفظ.`
          : undefined,
        yes: "احذفه", danger: true,
      }))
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
        <p className="muted">كل مجموعة فيها اختيارات بيشوفها العميل، زي نوع الورق. ضيفها هنا مرة واحدة، وبعدين اختار منها في صفحة كل منتج.</p>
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
        {!editing && names.size > 0 && (
          <div className="notice pm-stack">
            <p>{counted(names.size, "مجموعة واحدة اسمها", "مجموعتين اسمهم", "مجموعات اسمهم", "مجموعة اسمهم")} مكرر. نقدر نضيف جنب كل اسم توضيح ليك أنت وفريقك بس، والعميل هيفضل شايف الاسم زي ما هو.</p>
            <ul>{[...names].map(([id, idea]) => <li key={id}>{groups.find((group) => group.id === id)!.name} ← <strong>{idea}</strong></li>)}</ul>
            <button type="button" className="button secondary" disabled={busy} onClick={() => {
              confirmed.current = false;
              setGroups(groups.map((group) => names.has(group.id) ? { ...group, staffName: names.get(group.id)! } : group));
            }}>ضيف التوضيح ده</button>
          </div>
        )}
        {!editing && (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>المجموعة</th><th>مستخدمة في</th><th>الاختيارات</th><th>الحالة</th><th>إجراءات</th></tr></thead>
            <tbody>
              {visibleGroups.map(({ group, index }) => {
                const linked = assignedProducts.get(group.id) ?? [];
                const attached = linked.length;
                const duplicateName = sharesName(group, groups);
                const unweighed = missingWeights(group);
                const scope = attached
                  ? `${linked.slice(0, 3).map((product) => product.name).join("، ")}${attached > 3 ? ` و${attached - 3} منتج تاني` : ""}`
                  : "مش مربوطة بمنتج لسه";
                return (
                  <tr key={group.id} data-choice-group-id={group.id}>
                    <td data-label="المجموعة"><strong><bdi>{groupLabel(group) || "مجموعة من غير اسم"}</bdi></strong>
                      {duplicateName && <> <span className="pm-status">اسم مكرر</span></>}
                      <br /><small>{scope}</small></td>
                    <td data-label="مستخدمة في">{attached ? productsCount(attached) : "—"}</td>
                    <td data-label="الاختيارات">{counted(group.values.length, "اختيار واحد", "اختيارين", "اختيارات", "اختيار")}<br /><small>{group.values.map((value) => value.label).join(" / ")}</small>
                      {!!unweighed.length && <><br /><small className="pm-status">«{unweighed.join("، ")}» من غير وزن. اكتب وزنه بالجرام.</small></>}</td>
                    <td data-label="الحالة">
                      <select className="cell-select" aria-label={`حالة مجموعة ${group.name} — ${scope}`}
                        value={group.active ? "active" : "off"} disabled={busy}
                        onChange={() => toggleGroupActive(index)}>
                        <option value="active">مفعّلة للعميل</option>
                        <option value="off">موقوفة</option>
                      </select>
                    </td>
                    <td data-label="إجراءات">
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
                        { label: group.active ? "إيقاف المجموعة" : "تفعيل المجموعة", disabled: busy, onSelect: () => void toggleGroupActive(index) },
                        { label: "حذف المجموعة", danger: true, disabled: busy, onSelect: async () => {
                          if (!(await ask({ title: `تحذف مجموعة «${group.name}»؟`, effect: attached ? `مربوطة بـ${attached} منتج، وهيتشال ربطها عند الحفظ.` : undefined, yes: "احذفها", danger: true }))) return;
                          confirmed.current = false;
                          setGroups((now) => now.filter((item) => item.id !== group.id));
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
              onClick={async () => {
                if (await ask({ title: "تلغي كل التعديلات اللي ما اتحفظتش؟", effect: "كل حاجة هترجع زي آخر حفظ.", yes: "الغي التعديلات" })) {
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
          onBack={async () => {
            if (JSON.stringify(draft) === editing.snapshot ||
                await ask({ title: "ترجع من غير ما تحفظ؟", effect: "تعديلات المجموعة دي مش هتتحفظ.", yes: "ارجع من غير حفظ" }))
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
              توضيح ليك وللفريق بس (اختياري)
              <input
                maxLength={80}
                value={draft.staffName ?? ""}
                placeholder="مثلًا: رول أب"
                onChange={(event) => patchDraft({ staffName: event.target.value || undefined })}
              />
              <small>بيظهر جنب الاسم في الداشبورد. العميل مش بيشوفه.</small>
            </label>
            {!!missingWeights(draft).length && <p className="notice">«{missingWeights(draft).join("، ")}» نوع ورق من غير وزن، والباقي أوزان. اكتب وزنه بالجرام في اسمه عشان العميل يعرف يختار.</p>}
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
