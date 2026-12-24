"use client";
import type { ShopConfig } from "@/lib/schema";
import { isPrelaunch } from "@/lib/prelaunch";
import { priceApprovalSummary } from "@/lib/price-approval";

const labels: Record<string, string> = {
  about: "عن المطبعة",
  policyNote: "تفاصيل سياسة الشحن والطلبات",
  artworkNote: "تعليمات تجهيز إضافية",
  image: "اسم صورة المنتج",
  otherCategories: "تصنيفات إضافية",
  visible: "ظاهر للعملاء في المتجر",
  sortOrder: "ترتيب الظهور (الأصغر الأول)",
  seoTitle: "عنوان التصنيف في البحث",
  seoDescription: "وصف التصنيف في البحث",
  turnaroundText: "وقت التنفيذ (فاضي = وقت مبدئي حسب التصنيف يُأكد على واتساب)",
  listed: "تسعير بالباقة بدل حساب الورق",
  packs: "الباقات",
  cost: "تكلفة الباقة",
  colors: "ألوان الطباعة",
  turnaround: "مدة التجهيز",
  id: "الكود الداخلي",
  name: "الاسم",
  group: "مجموعة الورق",
  unit: "وحدة شراء الورق",
  pricePerUnit: "سعر وحدة الورق بالجنيه",
  gsm: "الجرام",
  sizeCm: "مقاس الورق بالسنتيمتر (32x45)",
  sheetsPerReam: "عدد الشيتات في الرزمة",
  width: "العرض بالملّي",
  height: "الطول بالملّي",
  sheetW: "عرض شيت الماكينة بالملّي",
  sheetH: "طول شيت الماكينة بالملّي",
  clickCostPerSheet: "تكلفة ضغطة الشيت",
  setupCost: "تكلفة التجهيز",
  setupSheets: "شيتات التجهيز",
  runWastePct: "هالك الطباعة %",
  finishingWastePct: "هالك التشطيب %",
  basis: "أساس حساب التشطيب",
  price: "سعر التشطيب",
  minCharge: "أقل تكلفة تشطيب",
  slug: "رابط المنتج",
  description: "الوصف",
  categoryId: "كود التصنيف",
  color: "لون عرض المنتج",
  artwork: "شكل عرض المنتج",
  active: "نشط",
  inquiries: "استقبال استفسارات عند إيقاف البيع المباشر",
  sizeIds: "أكواد المقاسات",
  paperIds: "أكواد الورق",
  finishingIds: "أكواد التشطيب",
  machineId: "كود الماكينة",
  sides: "الأوجه المتاحة",
  quantities: "الكميات المتاحة",
  pricing: "طريقة الربح",
  method: "حساب الربح",
  markupPct: "زيادة على التكلفة %",
  marginPct: "هامش من سعر البيع %",
  overheadPct: "مصاريف تشغيل %",
  priceBreaks: "شرائح الكمية (للزيادة على التكلفة)",
  minQty: "بداية الكمية",
  fee: "رسوم الشحن",
  enabled: "متاح",
  code: "كود الخصم",
  percent: "نسبة الخصم %",
  minimum: "أقل مبلغ للخصم (صفر = الخصم يشتغل على أي مبلغ)",
  expires: "انتهاء الخصم (ISO)",
  shopName: "اسم المطبعة",
  headline: "عنوان الرئيسية",
  banner: "نص الشريط العلوي",
  whatsapp: "واتساب (201xxxxxxxxx)",
  email: "البريد",
  address: "العنوان",
  transferInstructions: "تعليمات التحويل",
  transferEnabled: "تفعيل التحويل اليدوي",
  minimumOrder: "أقل طلب بالجنيه (صفر = مفيش حد أدنى)",
  minJobPrice: "أقل سعر طباعة للصنف (صفر = مفيش حد أدنى)",
  roundingStep: "تقريب السعر لأقرب (صفر أو واحد = من غير تقريب)",
  pricesVerified: "اعتماد الأسعار بعد المراجعة",
  quoteRequestsEnabled: "فتح استقبال طلبات عروض الأسعار (بعد مراجعة المالك)",
};
const choices: Record<string, [string, string][]> = {
  unit: [
    ["sheet", "شيت"],
    ["ream", "رزمة"],
    ["kg", "كيلو"],
  ],
  basis: [
    ["per-sheet", "لكل شيت"],
    ["per-piece", "لكل قطعة"],
    ["per-batch", "للدفعة"],
    ["fixed", "ثابت"],
  ],
  method: [
    ["markup", "زيادة على التكلفة"],
    ["target_margin", "هامش من سعر البيع"],
  ],
  artwork: [
    ["cards", "كروت"],
    ["flyers", "فلاير"],
    ["stationery", "مطبوعات مكتبية"],
    ["packaging", "تغليف"],
  ],
  roundingStep: [
    ["1", "١ جنيه"],
    ["5", "٥ جنيه"],
    ["10", "١٠ جنيه"],
    ["25", "٢٥ جنيه"],
  ],
};
export function Editor({
  value,
  onChange,
  name = "",
  config,
  path = "resource",
  ownerControls = false,
}: {
  value: unknown;
  onChange: (value: unknown) => void;
  name?: string;
  config?: ShopConfig;
  path?: string;
  ownerControls?: boolean;
}) {
  // WhatsApp-only ordering: manual-transfer payment fields are not part
  // of the model, so they never render (stored values stay untouched).
  if (name === "transferEnabled" || name === "transferInstructions") return null;
  if (name === "quoteRequestsEnabled" && (!isPrelaunch() || !ownerControls)) return null;
  if (path.startsWith("operating-") && ["home","headline","description","banner","email","address","whatsapp"].includes(name)) return null;
  const label =
    name === "price" && path.includes("packs")
      ? "سعر الباقة"
      : labels[name] || name;
  if (config) {
    const refs: Record<string, { id: string; name: string }[]> = {
      sizeIds: config.sizes,
      paperIds: config.papers,
      finishingIds: config.finishing,
      categoryId: config.categories,
      otherCategories: config.categories,
      machineId: config.machines,
    };
    const entries = refs[name];
    if (entries && Array.isArray(value))
      return (
        <fieldset className="stack">
          <legend>{label}</legend>
          {!entries.length && <small>أضف الخيارات من قسمها أولاً.</small>}
          {entries.map((item) => (
            <label key={item.id}>
              <input
                type="checkbox"
                checked={value.includes(item.id)}
                onChange={(e) =>
                  onChange(
                    e.target.checked
                      ? [...value, item.id]
                      : value.filter((x) => x !== item.id),
                  )
                }
              />{" "}
              {item.name}
            </label>
          ))}
        </fieldset>
      );
    if (entries)
      return (
        <label className="field">
          {label}
          <select
            required
            value={String(value)}
            onChange={(e) => onChange(e.target.value)}
          >
            <option value="">اختار من القائمة</option>
            {entries.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      );
  }
  if (typeof value === "boolean") {
    // Same approval lock as the price center and the server: while a
    // visible detailed product has no price, approval cannot be switched on.
    const approvalLocked =
      name === "pricesVerified" && !value && config
        ? priceApprovalSummary(config).missing.length
        : 0;
    return (
      <label className="row">
        <input
          aria-label={label}
          type="checkbox"
          checked={value}
          disabled={approvalLocked > 0}
          onChange={(event) => onChange(event.target.checked)}
        />
        {label}
        {approvalLocked > 0 && (
          <small>
            مقفول: لسه فيه {approvalLocked} منتج ظاهر من غير سعر. كمّلهم من
            مركز اعتماد الأسعار في الرئيسية الأول.
          </small>
        )}
      </label>
    );
  }
  if (Array.isArray(value)) {
    if (
      value.every(
        (item) => typeof item === "string" || typeof item === "number",
      ) &&
      name !== "priceBreaks" &&
      name !== "packs"
    )
      return (
        <label className="field">
          {label}
          <input
            dir="ltr"
            defaultValue={value.join(", ")}
            onChange={(event) =>
              onChange(
                event.target.value
                  .split(/[,،]/)
                  .map((item) => item.trim())
                  .filter(Boolean)
                  .map((item) =>
                    ["quantities", "sides"].includes(name)
                      ? Number(item)
                      : item,
                  ),
              )
            }
          />
          <small>
            افصل القيم بفاصلة إنجليزية. أكواد الموارد ظاهرة في قسمها.
          </small>
        </label>
      );
    return (
      <fieldset className="stack">
        <legend>{label}</legend>
        {value.map((item, index) => (
          <div key={index} className="panel stack">
            <Editor
              value={item}
              config={config}
              path={`${path}-${index}`}
              onChange={(next) =>
                onChange(
                  value.map((entry, position) =>
                    position === index ? next : entry,
                  ),
                )
              }
            />
            <button
              className="text-link"
              type="button"
              onClick={() => onChange(value.filter((_, i) => i !== index))}
            >
              إزالة من التعديلات
            </button>
          </div>
        ))}
        <button
          type="button"
          className="button secondary"
          onClick={() =>
            onChange([
              ...value,
              name === "packs"
                ? { id: crypto.randomUUID(), name: "", price: "", cost: "" }
                : { minQty: 1, markupPct: 0 },
            ])
          }
        >
          {name === "packs" ? "أضف باقة" : "أضف شريحة كمية"}
        </button>
      </fieldset>
    );
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (path === "operating") {
      // Store settings grouped by owner decision, not one long form.
      const groups: [string, string[]][] = [
        ["المتجر", ["shopName", "about"]],
        ["الطلبات والسياسات", ["policyNote", "artworkNote", "quoteRequestsEnabled"]],
        ["الأسعار", ["minimumOrder", "minJobPrice", "roundingStep", "pricesVerified"]],
      ];
      const grouped = new Set(groups.flatMap(([, keys]) => keys));
      const renderField = (key: string) => (
        <Editor
          config={config}
          ownerControls={ownerControls}
          key={key}
          name={key}
          path={`${path}-${key}`}
          value={record[key]}
          onChange={(next) => onChange({ ...record, [key]: next })}
        />
      );
      return (
        <div className="stack settings-groups">
          <p className="notice">
            الطلب والتأكيد على واتساب بس — مفيش دفع أونلاين ولا دفع عند
            الاستلام على الموقع، فمفيش إعدادات تحويل يدوي هنا.
          </p>
          {groups.map(([title, keys]) => {
            const present = keys.filter((key) => key in record);
            if (!present.length) return null;
            return (
              <fieldset className="stack settings-group" key={title}>
                <legend>{title}</legend>
                <div className="editor-grid">{present.map(renderField)}</div>
              </fieldset>
            );
          })}
          {Object.keys(record).some(
            (key) => !grouped.has(key) && !["home", "headline", "description", "banner", "email", "address", "whatsapp", "transferEnabled", "transferInstructions"].includes(key),
          ) && (
            <fieldset className="stack settings-group">
              <legend>إعدادات تانية</legend>
              <div className="editor-grid">
                {Object.keys(record)
                  .filter((key) => !grouped.has(key))
                  .map(renderField)}
              </div>
            </fieldset>
          )}
        </div>
      );
    }
    return (
      <div className="editor-grid">
        {Object.entries(record)
          .filter(([key]) =>
            record.listed
              ? ![
                  "machineId",
                  "paperIds",
                  "sizeIds",
                  "finishingIds",
                  "pricing",
                  "priceBreaks",
                  "quantities",
                  "sides",
                  "overheadPct",
                ].includes(key)
              : key !== "packs",
          )
          .map(([key, entry]) => (
            <Editor
              config={config}
              ownerControls={ownerControls}
              key={key}
              name={key}
              path={`${path}-${key}`}
              value={entry}
              onChange={(next) => {
                if (key === "method")
                  onChange(
                    next === "target_margin"
                      ? { method: next, marginPct: 30 }
                      : { method: next, markupPct: 40 },
                  );
                else onChange({ ...record, [key]: next });
              }}
            />
          ))}
      </div>
    );
  }
  if (choices[name])
    return (
      <label className="field">
        {label}
        <select
          value={String(value)}
          onChange={(event) =>
            onChange(
              typeof value === "number"
                ? Number(event.target.value)
                : event.target.value,
            )
          }
        >
          {choices[name].map(([key, text]) => (
            <option key={key} value={key}>
              {text}
            </option>
          ))}
        </select>
      </label>
    );
  if (
    [
      "description",
      "transferInstructions",
      "address",
      "about",
      "policyNote",
      "artworkNote",
    ].includes(name)
  )
    return (
      <label className="field">
        {label}
        <textarea
          value={String(value ?? "")}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
    );
  const nullableNumber = ["gsm", "sheetsPerReam"].includes(name);
  return (
    <label className="field">
      {label}
      <input
        id={path}
        type={typeof value === "number" || nullableNumber ? "number" : "text"}
        step="any"
        value={String(value ?? "")}
        dir={
          ["name", "headline", "banner", "shopName", "group"].includes(name)
            ? "rtl"
            : "ltr"
        }
        onChange={(event) =>
          onChange(
            nullableNumber
              ? event.target.value === "" ? null : Number(event.target.value)
              : typeof value === "number"
                ? Number(event.target.value)
                : event.target.value,
          )
        }
      />
    </label>
  );
}
