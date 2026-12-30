"use client";

// Full page for one «إنت بتبدأ إيه؟» list: its name, its line, and two short
// lists of products in the order the visitor sees them.
import type { ShopConfig } from "@/lib/schema";
import { isShown } from "@/lib/product-visibility";
import { STARTER_MAX, type Starter } from "@/lib/starters";
import { RowMenu } from "./row-menu";
import { SearchAdd } from "./search-add";

const lists = [["first", "محتاجه الأول"], ["later", "ممكن يستنى"]] as const;

export function StarterForm({ row, products, onChange }: { row: Starter; products: ShopConfig["products"]; onChange: (row: Starter) => void }) {
  const set = (values: Partial<Starter>) => onChange({ ...row, ...values });
  const used = [...row.first, ...row.later];
  const available = products.filter((item) => isShown(item) && !used.includes(item.id)).map(({ id, name }) => ({ id, label: name }));
  const moveTo = (ids: string[], from: number, to: number) => {
    const next = [...ids];
    next.splice(to, 0, ...next.splice(from, 1));
    return next;
  };
  return (
    <>
      <label className="field">البداية
        <input maxLength={60} value={row.name} placeholder="مثلًا: حلويات من البيت" onChange={(event) => set({ name: event.target.value })} /></label>
      <label className="field">سطر تحت الاسم
        <textarea rows={2} maxLength={200} value={row.note} onChange={(event) => set({ note: event.target.value })} /></label>
      {lists.map(([key, title]) => {
        const other = key === "first" ? "later" : "first", ids = row[key];
        return (
          <section key={key} className="stack starter-edit">
            <h3>{title}</h3>
            {ids.length > 0 && <ol>
              {ids.map((id, index) => {
                const product = products.find((item) => item.id === id);
                const label = product?.name ?? "منتج اتحذف";
                return (
                  <li key={id}>
                    <span>{label}{product && !isShown(product) && <small> مخفي، مش هيظهر</small>}</span>
                    <RowMenu label={`إجراءات ${label}`} items={[
                      { label: "طلّعه لفوق", disabled: index === 0, onSelect: () => set({ [key]: moveTo(ids, index, index - 1) }) },
                      { label: "نزّله لتحت", disabled: index === ids.length - 1, onSelect: () => set({ [key]: moveTo(ids, index, index + 1) }) },
                      { label: key === "first" ? "انقله لـ «ممكن يستنى»" : "انقله لـ «محتاجه الأول»", onSelect: () => set({ [key]: ids.filter((item) => item !== id), [other]: [...row[other], id] }) },
                      { label: "شيله من القايمة", danger: true, onSelect: () => set({ [key]: ids.filter((item) => item !== id) }) },
                    ]} />
                  </li>
                );
              })}
            </ol>}
            {used.length < STARTER_MAX
              ? <SearchAdd title="ضيف منتج" items={available} placeholder="اكتب اسم المنتج" onAdd={(id) => set({ [key]: [...ids, id] })} />
              : <p className="muted">وصلت لـ {STARTER_MAX} منتجات. شيل واحد عشان تضيف غيره.</p>}
          </section>
        );
      })}
    </>
  );
}
