"use client";

// Full page for one season offer: its name, the products in it with their
// specs, and the one price for all of it.
import type { ShopConfig } from "@/lib/schema";
import { egp } from "@/lib/client";
import { resolveCustomerChoices } from "@/lib/customer-choices";
import { addMoney } from "@/lib/money";
import { plainNumber } from "@/lib/number-input";
import { itemAlone } from "@/lib/offer-products";
import type { Offer, OfferItem } from "@/lib/offers";
import { isShown } from "@/lib/product-visibility";
import { MediaPicker } from "./media-picker";
import { RowMenu } from "./row-menu";
import { SearchAdd } from "./search-add";

type Group = ReturnType<typeof resolveCustomerChoices>[number];
const MOST = 12;

const specOf = (group: Group, valueId: string): OfferItem["specs"] => {
  const value = group.values.find((entry) => entry.id === valueId);
  return value ? [{ groupId: group.id, valueId, name: group.name, label: value.label, ...(value.quantity ? { quantity: true } : {}) }] : [];
};
/** The quantity is what the owner decides first. */
const groupsOf = (config: ShopConfig, productId: string) => {
  const product = config.products.find((item) => item.id === productId);
  const quantity = (group: Group) => group.values.some((value) => value.quantity) ? 0 : 1;
  return product ? resolveCustomerChoices(config, product).sort((a, b) => quantity(a) - quantity(b)) : [];
};

/** What the products cost one by one, beside the offer's price. */
function Compare({ config, offer }: { config: ShopConfig; offer: Offer }) {
  if (!offer.items.length) return null;
  const alone = offer.items.map((item) => itemAlone(config, item));
  const total = alone.every((price) => price !== null) ? Number(addMoney(...alone.map((price) => price!)) ?? 0) : 0;
  const price = Number(offer.price), saved = total - price;
  return (
    <p className="notice" role="status">
      {total > 0
        ? <>لو اتطلبوا لوحدهم بأسعار المتجر: <strong>{egp(total)}</strong>{price > 0 && (
          saved > 0 ? <>، والعرض أوفر بـ <strong>{egp(saved)}</strong> ({Math.round((saved / total) * 100)}٪)</>
            : saved < 0 ? <>، والعرض أغلى بـ <strong>{egp(-saved)}</strong>، راجع السعر</> : "، والعرض بنفس السعر")}</>
        : "فيه منتج مواصفاته ناقصة أو سعره لسه مش مكتوب، فمش هينفع نقارن العرض بأسعار المتجر."}
      <br /><small>الملحوظة دي ليك إنت، ومش بتظهر للعميل.</small>
    </p>
  );
}

export function OfferForm({ row, config, onChange }: { row: Offer; config: ShopConfig; onChange: (row: Offer) => void }) {
  const set = (values: Partial<Offer>) => onChange({ ...row, ...values });
  const { items } = row;
  const setItem = (index: number, values: Partial<OfferItem>) => set({ items: items.map((item, i) => i === index ? { ...item, ...values } : item) });
  const move = (from: number, to: number) => {
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    set({ items: next });
  };
  const add = (productId: string) => set({ items: [...items, {
    productId, name: config.products.find((item) => item.id === productId)!.name, note: "",
    specs: groupsOf(config, productId).flatMap((group) => specOf(group, group.defaultValueId)),
  }] });
  return (
    <>
      <label className="field">اسم العرض
        <input maxLength={80} value={row.name} placeholder="مثلًا: عرض التوفير" onChange={(event) => set({ name: event.target.value })} /></label>
      <label className="field">سطر تحت الاسم (اختياري)
        <textarea rows={2} maxLength={300} value={row.note} placeholder="العرض لمين، أو لحد إمتى" onChange={(event) => set({ note: event.target.value })} /></label>
      <section className="stack">
        <h3>المنتجات اللي جوه العرض</h3>
        {items.map((item, index) => {
          const product = config.products.find((entry) => entry.id === item.productId);
          const groups = groupsOf(config, item.productId), name = product?.name ?? item.name;
          const alone = itemAlone(config, item);
          return (
            <div key={index} className="offer-item" role="group" aria-label={name}>
              <div className="offer-item-head">
                <strong>{index + 1}. {name}{!product ? <small> المنتج اتحذف</small> : !isShown(product) && <small> مش ظاهر لوحده في المتجر</small>}</strong>
                {alone !== null && <small>لوحده: <bdi>{egp(alone)}</bdi></small>}
                <RowMenu label={`إجراءات ${name}`} items={[
                  { label: "طلّعه لفوق", disabled: index === 0, onSelect: () => move(index, index - 1) },
                  { label: "نزّله لتحت", disabled: index === items.length - 1, onSelect: () => move(index, index + 1) },
                  { label: "شيله من العرض", danger: true, onSelect: () => set({ items: items.filter((_, i) => i !== index) }) },
                ]} />
              </div>
              <div className="offer-specs">
                {groups.map((group) => {
                  const chosen = item.specs.find((spec) => spec.groupId === group.id)?.valueId ?? "";
                  return (
                    <label key={group.id} className="field">{group.name}
                      <select value={group.values.some((value) => value.id === chosen) ? chosen : ""} onChange={(event) => setItem(index, {
                        specs: groups.flatMap((other) => other.id === group.id ? specOf(group, event.target.value)
                          : item.specs.filter((spec) => spec.groupId === other.id)),
                      })}>
                        <option value="">من غير ما يتكتب</option>
                        {group.values.map((value) => <option key={value.id} value={value.id}>{value.label}</option>)}
                      </select></label>
                  );
                })}
                <label className="field">{groups.length ? "حاجة زيادة (اختياري)" : "الكمية والمواصفات"}
                  <input maxLength={150} value={item.note} placeholder={groups.length ? "مثلًا: تصميم واحد" : "مثلًا: 2 قطعة، 85 × 200 سم"}
                    onChange={(event) => setItem(index, { note: event.target.value })} /></label>
              </div>
            </div>
          );
        })}
        {items.length < MOST
          ? <SearchAdd title="ضيف منتج للعرض" items={config.products.filter(isShown).map(({ id, name }) => ({ id, label: name }))}
              placeholder="اكتب اسم المنتج" missing="المنتجات الظاهرة في المتجر بس هي اللي بتتضاف." onAdd={add} />
          : <p className="muted">العرض بيشيل لحد {MOST} منتج.</p>}
      </section>
      <label className="field offer-price">سعر العرض كله (جنيه)
        <input dir="ltr" inputMode="numeric" value={row.price} onChange={(event) => {
          const price = plainNumber(event.target.value);
          if (/^\d{0,8}$/.test(price)) set({ price });
        }} /></label>
      <Compare config={config} offer={row} />
      <div className="field"><strong>صورة للعرض (اختياري)</strong>
        <small>لو سيبتها فاضية، هتظهر صور المنتجات اللي جواه.</small>
        <MediaPicker scope="catalog" limit={1} values={row.photo ? [row.photo] : []} seoSlug="offer" seoName={row.name || "عرض"} onChange={([photo = ""]) => set({ photo })} />
      </div>
    </>
  );
}
