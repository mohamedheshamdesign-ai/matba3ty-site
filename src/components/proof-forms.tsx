"use client";

// Full pages for one real job and one customer review.
import { REVIEW_SOURCES, type ShopConfig } from "@/lib/schema";
import { MediaPicker } from "./media-picker";
import { SearchAdd } from "./search-add";

type Work = ShopConfig["work"][number];
type Review = ShopConfig["reviews"][number];

function Permission({ checked, label, onChange }: { checked: boolean; label: string; onChange: (checked: boolean) => void }) {
  return (
    <label className="he-check">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function WorkForm({ row, products, onChange }: { row: Work; products: ShopConfig["products"]; onChange: (row: Work) => void }) {
  const set = (values: Partial<Work>) => onChange({ ...row, ...values });
  const product = products.find((item) => item.id === row.productId);
  return (
    <>
      <div className="field"><strong>صورة الشغل الحقيقي</strong>
        <MediaPicker scope="settings" limit={1} values={row.photo ? [row.photo] : []} onChange={([photo = ""]) => set({ photo })} />
      </div>
      <label className="field">إيه الشغل ده؟
        <input maxLength={120} value={row.name} placeholder="مثلًا: منيو مطعم" onChange={(event) => set({ name: event.target.value })} /></label>
      <label className="field">سطر عنه (اختياري)
        <textarea rows={2} maxLength={300} value={row.note} placeholder="الخامة أو الكمية أو حاجة تفيد عميل تاني" onChange={(event) => set({ note: event.target.value })} /></label>
      {product
        ? <p>مربوط بمنتج «{product.name}». <button type="button" className="text-link" onClick={() => set({ productId: "" })}>فك الربط</button></p>
        : <SearchAdd title="اربطه بمنتج عشان العميل يفتحه (اختياري)" items={products.map(({ id, name }) => ({ id, label: name }))}
            onAdd={(productId) => set({ productId })} placeholder="اكتب اسم المنتج" />}
      <Permission checked={row.permission} label="العميل وافق إننا ننشر صورة شغله" onChange={(permission) => set({ permission })} />
    </>
  );
}

export function ReviewForm({ row, onChange }: { row: Review; onChange: (row: Review) => void }) {
  const set = (values: Partial<Review>) => onChange({ ...row, ...values });
  return (
    <>
      <label className="field">كلام العميل زي ما هو
        <textarea rows={4} maxLength={600} value={row.text} onChange={(event) => set({ text: event.target.value })} /></label>
      <label className="field">اسم العميل زي ما هيظهر
        <input maxLength={120} value={row.name} placeholder="مثلًا: أحمد، صاحب كافيه" onChange={(event) => set({ name: event.target.value })} /></label>
      <label className="field">جالك منين؟
        <select value={row.source} onChange={(event) => set({ source: event.target.value as Review["source"] })}>
          <option value="">اختار المصدر</option>
          {REVIEW_SOURCES.map((source) => <option key={source}>{source}</option>)}
        </select></label>
      <Permission checked={row.permission} label="العميل وافق إننا ننشر كلامه واسمه" onChange={(permission) => set({ permission })} />
    </>
  );
}
