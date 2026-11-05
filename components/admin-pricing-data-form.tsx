import Link from "next/link";
import { savePricingDataAction } from "@/app/admin/(dashboard)/pricing/data/actions";
import type { PricingDataKind } from "@/lib/pricing-admin";

type Row = Record<string, unknown> | null;

function value(row: Row, key: string): string {
  const raw = row?.[key];
  return raw === null || raw === undefined ? "" : String(raw);
}

function checked(row: Row, key: string, fallback = true): boolean {
  if (!row) return fallback;
  return Boolean(Number(row[key] ?? 0));
}

function input(
  row: Row,
  key: string,
  label: string,
  options: {
    required?: boolean;
    type?: string;
    hint?: string;
    placeholder?: string;
    min?: string;
    max?: string;
    step?: string;
    dir?: "ltr" | "rtl";
    className?: string;
  } = {},
) {
  const id = `field-${key}`;
  return (
    <div className={options.className}>
      <label htmlFor={id} className="label">
        {label}
        {options.required ? " *" : ""}
      </label>
      <input
        id={id}
        name={key}
        type={options.type ?? "text"}
        className="field"
        required={options.required}
        defaultValue={value(row, key)}
        placeholder={options.placeholder}
        min={options.min}
        max={options.max}
        step={options.step}
        dir={options.dir}
      />
      {options.hint && <p className="hint">{options.hint}</p>}
    </div>
  );
}

function textarea(
  row: Row,
  key: string,
  label: string,
  hint: string,
  rows = 8,
  fallback = "[]",
) {
  return (
    <div className="sm:col-span-2">
      <label htmlFor={`field-${key}`} className="label">
        {label}
      </label>
      <textarea
        id={`field-${key}`}
        name={key}
        className="field font-mono text-xs"
        rows={rows}
        dir="ltr"
        spellCheck={false}
        defaultValue={value(row, key) || fallback}
      />
      <p className="hint">{hint}</p>
    </div>
  );
}

function select(
  row: Row,
  key: string,
  label: string,
  options: { value: string; label: string }[],
  fallback?: string,
) {
  return (
    <div>
      <label htmlFor={`field-${key}`} className="label">
        {label}
      </label>
      <select
        id={`field-${key}`}
        name={key}
        className="field"
        defaultValue={value(row, key) || fallback || ""}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function AdminPricingDataForm({
  kind,
  row,
  isNew,
  errorMessage,
  savedMessage,
}: {
  kind: PricingDataKind;
  row: Row;
  isNew: boolean;
  errorMessage?: string;
  savedMessage?: string;
}) {
  const id = value(row, "id");

  return (
    <form action={savePricingDataAction} className="space-y-5">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />

      {savedMessage && (
        <p className="rounded-md border border-success/20 bg-success/5 p-3 text-sm text-success">
          {savedMessage}
        </p>
      )}
      {errorMessage && (
        <p
          className="rounded-md border border-danger/20 bg-danger/5 p-3 text-sm text-danger"
          role="alert"
        >
          {errorMessage}
        </p>
      )}

      {!isNew && (
        <p className="rounded-md border border-line bg-surface-muted p-3 text-xs text-ink-muted">
          المعرّف:{" "}
          <code dir="ltr" className="select-all text-ink">
            {id}
          </code>{" "}
          — استخدمه عند ربط هذه البيانات بقاعدة تسعير.
        </p>
      )}

      <section className="card p-5">
        <h2 className="text-base font-semibold">البيانات الأساسية</h2>

        {kind === "papers" && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {input(row, "name", "اسم الورق", { required: true, max: "160" })}
            {input(row, "type", "النوع", {
              max: "80",
              placeholder: "مثال: كوشيه / كريستال",
            })}
            {select(
              row,
              "unit",
              "وحدة الشراء",
              [
                { value: "sheet", label: "فرخ" },
                { value: "ream", label: "رزمة" },
                { value: "kg", label: "كيلوجرام" },
              ],
              "sheet",
            )}
            {input(row, "gsm", "الجرام", {
              type: "number",
              min: "1",
              max: "3000",
              hint: "مطلوب لوحدة الشراء كيلوجرام.",
            })}
            {input(row, "width_cm", "العرض (سم)", {
              type: "number",
              min: "1",
              max: "500",
              hint: "مطلوب لوحدة الشراء كيلوجرام.",
            })}
            {input(row, "height_cm", "الطول (سم)", {
              type: "number",
              min: "1",
              max: "500",
              hint: "مطلوب لوحدة الشراء كيلوجرام.",
            })}
            {input(row, "sheets_per_unit", "عدد الأفرخ في الرزمة", {
              type: "number",
              min: "1",
              max: "100000",
              step: "1",
              hint: "مطلوب لوحدة الشراء رزمة.",
            })}
            {input(row, "supplier", "المورد", { max: "160" })}
            <div className="sm:col-span-2">
              <label htmlFor="field-notes" className="label">
                ملاحظات
              </label>
              <textarea
                id="field-notes"
                name="notes"
                className="field"
                rows={3}
                maxLength={2000}
                defaultValue={value(row, "notes")}
              />
            </div>
          </div>
        )}

        {kind === "machines" && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {input(row, "name", "اسم الماكينة", { required: true, max: "160" })}
            {input(row, "method", "طريقة الطباعة", {
              max: "80",
              placeholder: "مثال: أوفست / ديجيتال",
            })}
            {textarea(
              row,
              "plate_rule_json",
              "قاعدة الزنكات (JSON)",
              'الشكل: {"mode":"per_color_per_side","perPlate":"3","setup":"20"}. mode من per_color_per_side أو per_color أو fixed أو none.',
              8,
              "{}",
            )}
            {textarea(
              row,
              "print_rule_json",
              "قاعدة الطباعة (JSON)",
              'الشكل: {"basis":"per_sheet","rate":"0.4","thousandRounding":"exact","perColor":false,"backFactor":"1","setup":"10","minCharge":"0","tiers":[],"extras":[]}.',
              12,
              "{}",
            )}
          </div>
        )}

        {kind === "finishing" && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {input(row, "name", "اسم التشطيب", { required: true, max: "160" })}
            {input(row, "method", "طريقة الحساب", { max: "80" })}
            {input(row, "fixed", "مبلغ ثابت", {
              type: "number",
              min: "0",
              step: "0.01",
            })}
            {input(row, "per_sheet", "سعر الفرخ", {
              type: "number",
              min: "0",
              step: "0.01",
            })}
            {input(row, "per_unit", "سعر الوحدة", {
              type: "number",
              min: "0",
              step: "0.01",
            })}
            {input(row, "per_operation", "سعر العملية", {
              type: "number",
              min: "0",
              step: "0.01",
            })}
            {input(row, "min_charge", "الحد الأدنى", {
              type: "number",
              min: "0",
              step: "0.01",
            })}
            {select(
              row,
              "repeat_mode",
              "طريقة التكرار",
              [
                { value: "variable", label: "حسب اختيار العميل" },
                { value: "all", label: "لكل العناصر" },
                { value: "none", label: "بدون تكرار" },
              ],
              "variable",
            )}
            {select(
              row,
              "tier_basis",
              "أساس الشرائح",
              [
                { value: "", label: "بدون شرائح" },
                { value: "sheets", label: "أفرخ" },
                { value: "units", label: "وحدات" },
              ],
            )}
            {select(
              row,
              "tier_price_type",
              "نوع سعر الشرائح",
              [
                { value: "", label: "غير محدد" },
                { value: "flat", label: "مبلغ ثابت" },
                { value: "rate", label: "سعر للوحدة" },
              ],
            )}
            {textarea(
              row,
              "tiers_json",
              "الشرائح (JSON)",
              'قائمة مثل [{"from":"1000","to":"5000","value":"250"}]. القيمة تعتمد على نوع سعر الشرائح.',
              8,
            )}
          </div>
        )}

        {kind === "tables" && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {input(row, "name", "اسم الجدول", { required: true, max: "160" })}
            {select(
              row,
              "price_type",
              "نوع السعر",
              [
                { value: "total", label: "إجمالي للكمية" },
                { value: "per_unit", label: "سعر للوحدة" },
              ],
              "total",
            )}
            {select(
              row,
              "value_type",
              "نوع القيمة",
              [
                { value: "selling", label: "سعر بيع" },
                { value: "cost", label: "تكلفة" },
              ],
              "selling",
            )}
            {textarea(
              row,
              "entries_json",
              "صفوف الجدول (JSON)",
              'قائمة مثل [{"qty":"500","variant":null,"price":"1200"},{"qty":"1000","variant":null,"price":"2000"}]. الكمية يجب أن تطابق كمية الطلب تمامًا.',
              12,
            )}
          </div>
        )}

        {kind === "rounding" && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {input(row, "name", "اسم سياسة التقريب", {
              required: true,
              max: "160",
            })}
            {select(
              row,
              "mode",
              "طريقة التقريب",
              [
                { value: "none", label: "بدون تقريب" },
                { value: "up_unit", label: "لأعلى جنيه صحيح" },
                { value: "nearest_unit", label: "لأقرب جنيه صحيح" },
                { value: "up_increment", label: "لأعلى بمقدار محدد" },
                { value: "nearest_increment", label: "لأقرب بمقدار محدد" },
                { value: "bands", label: "شرائح تقريب" },
              ],
              "none",
            )}
            {input(row, "increment", "مقدار التقريب", {
              type: "number",
              min: "0.0001",
              step: "0.01",
              hint: "مطلوب في طرق التقريب بمقدار محدد.",
            })}
            {textarea(
              row,
              "bands_json",
              "شرائح التقريب (JSON)",
              'قائمة مثل [{"upTo":"1000","increment":"5","direction":"up"},{"upTo":null,"increment":"10","direction":"nearest"}].',
              8,
            )}
          </div>
        )}
      </section>

      <section className="card p-5">
        <label className="flex items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="active"
            defaultChecked={checked(row, "active")}
            className="size-4 accent-[var(--color-brand)]"
          />
          <span>مفعّل ومتاح للاستخدام في التسعير</span>
        </label>
        <p className="mt-2 text-xs leading-6 text-ink-muted">
          إيقاف العنصر يمنع استخدامه في الحسابات الجديدة، ولا يحذف أي بيانات أو
          طلبات قديمة.
        </p>
      </section>

      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary">
          {isNew ? "إنشاء" : "حفظ التعديلات"}
        </button>
        <Link href={`/admin/pricing/data/${kind}`} className="btn-secondary">
          رجوع
        </Link>
      </div>
    </form>
  );
}
