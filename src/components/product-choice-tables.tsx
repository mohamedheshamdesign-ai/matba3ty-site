"use client";

// The two tables of the product page: what the customer chooses, and the
// price of each combination. Every cell saves with the page, and a cell that
// says the same as the shared library is not stored as a change.
import { groupLabel } from "@/lib/choice-names";
import { useState } from "react";
import { ArrowDown, ArrowUp, Trash2, X } from "lucide-react";
import { plainNumber } from "@/lib/number-input";
import { MAX_TABLE_PRICES, type ShopConfig } from "@/lib/schema";
import { ask } from "./confirm-dialog";
import { ChoicePicture } from "./choice-picture";
import { isSizeGroup, sizeReader } from "@/lib/size-guide";
import { SearchAdd } from "./search-add";
import { SizeBeside } from "./size-beside";

type Product = ShopConfig["products"][number];
type Assignment = Product["customerChoices"][number];
type Override = Assignment["valueOverrides"][number];
type Entry = Product["combinationPrices"][number];
type Selection = Entry["selections"][number];
type EditorProps = { config: ShopConfig; product: Product; update: (values: Partial<Product>) => void };

/** A bigger table shows one paper or size at a time instead of every line. */
const BIG_TABLE = 60;

function move<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const next = [...items];
  [next[index], next[index + direction]] = [next[index + direction], next[index]];
  return next;
}

/** A group added to a product starts empty: the owner picks the few options
 * this product has instead of switching off the rest of a long list. */
export function startAssignment(group: ShopConfig["choiceGroups"][number]): Assignment {
  return {
    groupId: group.id,
    valueOverrides: group.values.length > 1 ? group.values.map((value) => ({ valueId: value.id, enabled: false })) : [],
  };
}

/** Store only what really differs from the library. */
export function mergeOverride(
  existing: Override | undefined,
  library: { id: string; label: string; hint: string; priceDelta: string },
  values: Partial<Override>,
): Override | null {
  const merged: Override = { enabled: true, ...existing, ...values, valueId: library.id };
  if (!merged.label?.trim() || merged.label === library.label) delete merged.label;
  if (!merged.hint?.trim() || merged.hint === library.hint) delete merged.hint;
  // A price written for this product stays its own until it is edited back.
  if (merged.priceDelta === undefined || ("priceDelta" in values && merged.priceDelta === library.priceDelta)) delete merged.priceDelta;
  if (!merged.image) delete merged.image;
  const plain = merged.enabled && !merged.image && merged.label === undefined && merged.hint === undefined && merged.priceDelta === undefined;
  return plain ? null : merged;
}

export function ProductChoices({ config, product, update }: EditorProps) {
  const groups = new Map(config.choiceGroups.map((group) => [group.id, group]));
  const used = new Set(product.customerChoices.map((item) => item.groupId));
  const available = config.choiceGroups.filter((group) => !used.has(group.id));
  const inTable = new Set(product.saleMode === "detailed" && product.pricingMode === "fixed" ? product.priceMatrixGroupIds : []);
  // Only a group added now opens by itself, ready to be adjusted.
  const [added, setAdded] = useState("");

  function setAssignments(customerChoices: Assignment[]) {
    const kept = new Set(customerChoices.map((item) => item.groupId));
    const priceMatrixGroupIds = product.priceMatrixGroupIds.filter((id) => kept.has(id));
    const key = [...priceMatrixGroupIds].sort().join("|");
    update({
      customerChoices,
      priceMatrixGroupIds,
      combinationPrices: product.combinationPrices.filter(
        (entry) => entry.selections.map((item) => item.groupId).sort().join("|") === key),
    });
  }
  const patch = (index: number, values: Partial<Assignment>) =>
    setAssignments(product.customerChoices.map((item, i) => i === index ? { ...item, ...values } : item));

  return (
    <div className="pm-stack">
      {!product.customerChoices.length && (
        <p className="notice">العميل هيطلب المنتج ده من غير ما يختار حاجة. ضيف مثلًا «الكمية» أو «نوع الورق» من تحت.</p>
      )}
      {product.customerChoices.map((assignment, index) => {
        const group = groups.get(assignment.groupId);
        const remove = () => setAssignments(product.customerChoices.filter((_, i) => i !== index));
        if (!group)
          return (
            <div className="error pm-row pm-between" role="alert" key={assignment.groupId}>
              اختيار مربوط بالمنتج ومش موجود في المكتبة.
              <button type="button" className="text-link" onClick={remove}>شيله</button>
            </div>
          );
        const overrides = new Map(assignment.valueOverrides.map((item) => [item.valueId, item]));
        const shown = group.values.filter((value) => overrides.get(value.id)?.enabled !== false);
        const first = [assignment.defaultValueId, group.defaultValueId]
          .find((id) => id && shown.some((value) => value.id === id)) ?? shown[0]?.id;
        const priced = inTable.has(group.id);
        const labels = shown.map((value) => overrides.get(value.id)?.label ?? value.label);
        const read = isSizeGroup(group.name) ? sizeReader(labels, product.slug) : undefined;
        const firstLabel = labels[shown.findIndex((value) => value.id === first)];
        const setValue = (value: (typeof group.values)[number], values: Partial<Override>) => {
          const merged = mergeOverride(overrides.get(value.id), value, values);
          const rest = assignment.valueOverrides.filter((item) => item.valueId !== value.id);
          patch(index, { valueOverrides: merged ? [...rest, merged] : rest });
        };
        return (
          <details className="pc-group" key={group.id} open={added === group.id || !shown.length || undefined}>
            <summary>
              <strong>{group.name}</strong>
              <span className="pc-chips">
                {shown.map((value) => (
                  <span key={value.id} data-first={value.id === first || undefined}>{overrides.get(value.id)?.label ?? value.label}</span>
                ))}
                {!shown.length && <em>لسه ما اخترتش منه حاجة</em>}
                {!group.active && <em>موقوف من المكتبة، مش ظاهر للعميل</em>}
              </span>
            </summary>
            <div className="pm-stack">
              {!!shown.length && <div className="admin-table-wrap">
                <table className="admin-table pc-table">
                  <thead><tr><th>الصورة</th><th>الاختيار</th><th>كلمة توضيح</th><th>زيادة السعر</th><th>مختار من الأول</th><th><span className="sr-only">شيل</span></th></tr></thead>
                  <tbody>
                    {shown.map((value) => {
                      const override = overrides.get(value.id);
                      const label = override?.label ?? value.label;
                      return (
                        <tr key={value.id}>
                          <td data-label="الصورة"><ChoicePicture product={product} groupId={group.id} value={{ id: value.id, label, image: override?.image }}
                            onSave={(image) => setValue(value, { image })} /></td>
                          <td data-label="الاختيار"><CellText label={`اسم ${value.label}`} value={label} fallback={value.label} max={120}
                            onSave={(text) => setValue(value, { label: text })} />
                            {/* A size with numbers nobody can read gets no drawing, and the owner should know. */}
                            {read && /[\d٠-٩]/.test(label) && !read(label) && <small>من غير رسمة. اكتبه زي 5 × 7 سم.</small>}</td>
                          <td data-label="كلمة توضيح"><CellText label={`توضيح ${label}`} value={override?.hint ?? value.hint} fallback={value.hint} max={200}
                            onSave={(text) => setValue(value, { hint: text })} /></td>
                          <td data-label="زيادة السعر">{priced
                            ? <small>في جدول الأسعار</small>
                            : <span className="pc-money"><input className="cell-input" dir="ltr" inputMode="decimal" aria-label={`زيادة سعر ${label} بالجنيه`}
                                placeholder="على واتساب" value={override?.priceDelta ?? value.priceDelta}
                                onChange={(event) => setValue(value, { priceDelta: plainNumber(event.target.value) })} /> ج</span>}</td>
                          <td data-label="مختار من الأول"><input type="radio" name={`first-${group.id}`} aria-label={`${label} مختار من الأول`}
                            checked={value.id === first} onChange={() => patch(index, { defaultValueId: value.id })} /></td>
                          <td data-label="إجراءات"><button type="button" className="pc-remove" aria-label={`شيل ${label} من المنتج`} title="شيله من المنتج"
                            onClick={() => setValue(value, { enabled: false })}><X aria-hidden size={18} /></button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>}
              {read && <SizeBeside value={product.sizeBeside} read={read}
                sizes={[...new Set([firstLabel, ...labels])].filter(Boolean)}
                onChange={(sizeBeside) => update({ sizeBeside })} />}
              <SearchAdd title={shown.length ? `ضيف كمان من «${group.name}»` : `اختار اللي متاح في المنتج ده من «${group.name}»`}
                placeholder={`ابحث في ${group.name}، مثلًا ${group.values[0].label}`}
                missing="ضيفه للمكتبة الأول من «اختيارات العميل»."
                items={group.values.filter((value) => !shown.includes(value)).map((value) => ({
                  id: value.id, label: overrides.get(value.id)?.label ?? value.label, note: overrides.get(value.id)?.hint ?? value.hint,
                }))}
                onAdd={(id) => setValue(group.values.find((value) => value.id === id)!, { enabled: true })}
                onAddAll={() => patch(index, { valueOverrides: group.values.flatMap((value) => mergeOverride(overrides.get(value.id), value, { enabled: true }) ?? []) })} />
              <div className="pm-row pm-between">
                <small>{priced ? "أسعار الاختيارات دي في جدول الأسعار تحت." : "الزيادة بتتحط على إجمالي الطلب: 0 يعني من غير زيادة، وفاضية يعني السعر يتأكد على واتساب."}</small>
                <span className="pc-tools">
                  <button type="button" aria-label={`تقديم ${group.name}`} disabled={index === 0}
                    onClick={() => setAssignments(move(product.customerChoices, index, -1))}><ArrowUp aria-hidden size={17} /></button>
                  <button type="button" aria-label={`تأخير ${group.name}`} disabled={index === product.customerChoices.length - 1}
                    onClick={() => setAssignments(move(product.customerChoices, index, 1))}><ArrowDown aria-hidden size={17} /></button>
                  <button type="button" aria-label={`حذف ${group.name} من المنتج`} onClick={async () => {
                    if (await ask({ title: `تشيل «${group.name}» من المنتج ده؟`, effect: priced ? "جدول الأسعار هيتغيّر وهتحتاج تكتب أسعاره تاني." : undefined, yes: "شيله", danger: true })) remove();
                  }}><Trash2 aria-hidden size={17} /></button>
                </span>
              </div>
            </div>
          </details>
        );
      })}
      {!!available.length && (
        <SearchAdd title="ضيف اختيار تاني للعميل" placeholder="ابحث في المكتبة، مثلًا ورق أو كمية"
          missing="اعمله الأول من «اختيارات العميل»."
          items={available.map((group) => ({
            id: group.id, label: `${groupLabel(group)}${group.active ? "" : " (موقوف)"}`,
            note: `${group.values.slice(0, 3).map((value) => value.label).join("، ")}${group.values.length > 3 ? "…" : ""}`,
          }))}
          onAdd={(id) => {
            setAdded(id);
            setAssignments([...product.customerChoices, startAssignment(groups.get(id)!)]);
          }} />
      )}
    </div>
  );
}

/** Shows the library text as the value; clearing it goes back to that text
 * when the cell is left, so an empty cell never reaches the customer. */
function CellText({ value, fallback, label, max, onSave }: {
  value: string; fallback: string; label: string; max: number; onSave: (text: string) => void;
}) {
  const [draft, setDraft] = useState<string>();
  return (
    <input className="cell-text" aria-label={label} maxLength={max} placeholder={fallback || "من غير توضيح"}
      value={draft ?? value}
      onChange={(event) => { setDraft(event.target.value); onSave(event.target.value); }}
      onBlur={() => setDraft(undefined)} />
  );
}

const keyOf = (selections: Selection[]) => selections.map((item) => `${item.groupId}:${item.valueId}`).sort().join("|");

/** Raise or lower a price by a percentage: whole pounds, or piastres for
 * small unit prices where a pound is a big step. */
export function shiftPrice(price: string, percent: number): string {
  const value = Number(price);
  if (!price.trim() || !Number.isFinite(value) || value <= 0) return price;
  const next = value * (1 + percent / 100);
  return String(next >= 50 ? Math.round(next) : Math.max(0.01, Math.round(next * 100) / 100));
}

/** One price per combination, laid out as a grid: quantities down the side,
 * the shortest other choice across the top. */
export function ProductPrices({ config, product, update }: EditorProps) {
  const [fill, setFill] = useState("");
  const [percent, setPercent] = useState("");
  // What a big table shows now: group → value, or "" for all of them.
  const [view, setView] = useState<Record<string, string>>({});
  const [costs, setCosts] = useState(() => product.combinationPrices.some((entry) => entry.cost));
  const groups = new Map(config.choiceGroups.map((group) => [group.id, group]));
  const assigned = product.customerChoices.flatMap((assignment) => {
    const group = groups.get(assignment.groupId);
    if (!group) return [];
    const overrides = new Map(assignment.valueOverrides.map((item) => [item.valueId, item]));
    const values = group.values.filter((value) => overrides.get(value.id)?.enabled !== false)
      .map((value) => ({ id: value.id, label: overrides.get(value.id)?.label ?? value.label, quantity: value.quantity }));
    return values.length ? [{ id: group.id, name: group.name, values }] : [];
  });
  const expand = (ids: string[]) => {
    const picked = ids.flatMap((id) => assigned.find((group) => group.id === id) ?? []);
    const size = picked.reduce((total, group) => total * group.values.length, picked.length ? 1 : 0);
    if (!size || size > MAX_TABLE_PRICES) return { size, rows: [] as Selection[][] };
    return {
      size,
      rows: picked.reduce<Selection[][]>((rows, group) => rows.flatMap((row) =>
        group.values.map((value) => [...row, { groupId: group.id, valueId: value.id }])), [[]]),
    };
  };
  const dimensions = product.priceMatrixGroupIds.filter((id) => assigned.some((group) => group.id === id));
  const { size, rows: combos } = expand(dimensions);
  const existing = new Map(product.combinationPrices.map((entry) => [keyOf(entry.selections), entry]));

  function write(change: (entry: Entry) => Entry, ids = dimensions, rows = combos) {
    const entries = rows.map((selections) => {
      const entry = existing.get(keyOf(selections));
      return change({ selections, price: entry?.price ?? "", cost: entry?.cost ?? "", seeded: entry?.seeded ?? false });
    });
    // An empty cell is confirmed on WhatsApp whether it is stored or not, and
    // hundreds of them make every save heavier.
    const written = entries.filter((entry) => entry.price || entry.cost);
    update({ priceMatrixGroupIds: ids, combinationPrices: written.length ? written : entries });
  }
  const setCell = (key: string, field: "price" | "cost", text: string) =>
    // Editing a preliminary price marks that price as reviewed.
    write((entry) => keyOf(entry.selections) === key ? { ...entry, [field]: plainNumber(text), seeded: false } : entry);

  const chosen = dimensions.flatMap((id) => assigned.find((group) => group.id === id) ?? []);
  const isQuantity = (group: (typeof chosen)[number]) => group.values.some((value) => value.quantity);
  const big = size > BIG_TABLE;
  // A small table puts its shortest choice across the top; a big one the
  // longest that fits, so more prices show at once.
  const across = chosen.length > 1
    ? chosen.filter((group) => !isQuantity(group)).sort((a, b) => (a.values.length - b.values.length) * (big ? -1 : 1)).find((group) => group.values.length <= 5)
    : undefined;
  const down = chosen.filter((group) => group !== across).sort((a, b) => Number(isQuantity(a)) - Number(isQuantity(b)));
  const filters = big ? down.slice(0, -1) : [];
  const showing = (group: (typeof chosen)[number]) => {
    const picked = view[group.id] ?? product.customerChoices.find((item) => item.groupId === group.id)?.defaultValueId;
    return picked === "" || group.values.some((value) => value.id === picked) ? picked! : group.values[0].id;
  };
  const only = new Map(filters.flatMap((group) => showing(group) ? [[group.id, showing(group)] as const] : []));
  const inView = (selections: Selection[]) => selections.every((item) => !only.has(item.groupId) || only.get(item.groupId) === item.valueId);
  const lines = expand(down.map((group) => group.id)).rows.filter(inView);
  const labelOf = ({ groupId, valueId }: Selection) => {
    const group = assigned.find((item) => item.id === groupId);
    const value = group?.values.find((item) => item.id === valueId);
    return { text: value?.label ?? "", quantity: value?.quantity };
  };
  const priceAt = (selections: Selection[]) => existing.get(keyOf(selections))?.price ?? "";
  const unpriced = (rows: Selection[][]) => rows.filter((selections) => !(Number(priceAt(selections)) > 0)).length;
  const prices = combos.map(priceAt);
  const shown = combos.filter(inView);
  const empty = unpriced(shown), emptyAll = unpriced(combos);
  const partly = shown.length < combos.length;
  const step = Number(plainNumber(percent.replace("%", "")));
  const canShift = percent.trim() !== "" && Number.isFinite(step) && step !== 0 && step > -100 && step <= 500;
  const columns = across?.values ?? [undefined];

  return (
    <div className="pm-stack">
      <fieldset className="pp-dimensions">
        <legend>السعر بيتغيّر حسب</legend>
        {assigned.map((group) => (
          <label key={group.id}>
            <input type="checkbox" checked={dimensions.includes(group.id)} onChange={async (event) => {
              const ids = event.target.checked ? [...dimensions, group.id] : dimensions.filter((id) => id !== group.id);
              const next = expand(ids);
              if (next.size > MAX_TABLE_PRICES)
                return window.alert(`كده الجدول هيبقى ${next.size.toLocaleString("en")} سعر، وآخره ${MAX_TABLE_PRICES.toLocaleString("en")}. خلي الاختيار ده بزيادة سعر ثابتة من جدول الاختيارات فوق.`);
              if (prices.some((price) => price) && !(await ask({ title: "تغيّر شكل الجدول؟", effect: "الأسعار المكتوبة فيه هتتفضى، وهتكتبها من جديد.", yes: "غيّر الشكل", danger: true }))) return;
              write((entry) => entry, ids, next.rows);
            }} />
            {group.name}
          </label>
        ))}
      </fieldset>
      {!assigned.length && <p className="notice">ضيف اختيارات للعميل الأول، زي الكمية، وبعدها اكتب أسعارها هنا.</p>}
      {!!assigned.length && !dimensions.length && <p className="notice">علّم على اختيار واحد على الأقل، زي «الكمية»، عشان يظهر جدول الأسعار.</p>}
      {size > MAX_TABLE_PRICES && <p role="alert" className="error">الجدول بقى {size.toLocaleString("en")} سعر، وآخره {MAX_TABLE_PRICES.toLocaleString("en")}. شيل اختيار منه.</p>}
      {!!combos.length && <>
        {!!filters.length && <div className="pp-view">
          {filters.map((group) => (
            <label key={group.id}>
              {group.name}
              <select value={showing(group)} onChange={(event) => setView({ ...view, [group.id]: event.target.value })}>
                {group.values.map((value) => <option key={value.id} value={value.id}>{value.label}</option>)}
                <option value="">الكل</option>
              </select>
            </label>
          ))}
          <small>ظاهر {shown.length.toLocaleString("en")} من {combos.length.toLocaleString("en")} سعر{emptyAll > 0 && `، و${emptyAll.toLocaleString("en")} لسه فاضيين وبيظهروا للعميل «على واتساب»`}.</small>
        </div>}
        <div className="admin-table-wrap">
          <table className="admin-table price-table-grid pp-table">
            <thead><tr>
              <th>{down.filter((group) => !only.has(group.id)).map((group) => group.name).join(" · ")}</th>
              {columns.map((column) => <th key={column?.id ?? "price"}>{column?.label ?? "السعر"}</th>)}
            </tr></thead>
            <tbody>
              {lines.map((line) => {
                const parts = line.map(labelOf);
                const quantity = parts.find((part) => part.quantity)?.quantity;
                const name = parts.map((part) => part.text).join(" · ");
                const heading = line.filter((item) => !only.has(item.groupId)).map((item) => labelOf(item).text).join(" · ");
                return (
                  <tr key={keyOf(line)}>
                    <th scope="row">{heading}</th>
                    {columns.map((column) => {
                      const key = keyOf(across && column ? [...line, { groupId: across.id, valueId: column.id }] : line);
                      const entry = existing.get(key);
                      const price = Number(entry?.price);
                      const title = [name, column?.label].filter(Boolean).join(" · ");
                      return (
                        <td key={key}>
                          <span className="pc-money"><input className="cell-input" dir="ltr" inputMode="decimal" aria-label={`سعر ${title}`} placeholder="من غير سعر"
                            data-empty={!(price > 0) || undefined} value={entry?.price ?? ""} onChange={(event) => setCell(key, "price", event.target.value)} /> ج</span>
                          {costs
                            ? <span className="pc-money pp-cost"><input className="cell-input" dir="ltr" inputMode="decimal" aria-label={`تكلفة ${title}`} placeholder="التكلفة"
                                value={entry?.cost ?? ""} onChange={(event) => setCell(key, "cost", event.target.value)} /> ج</span>
                            : quantity && price > 0 && <small>{(price / quantity).toLocaleString("en", { maximumFractionDigits: 2 })} ج للقطعة</small>}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="pp-tools">
          <span className="pp-tool">
            <label htmlFor="pp-percent">{partly ? "زوّد الأسعار الظاهرة بنسبة" : "زوّد كل الأسعار بنسبة"} <small>(أو -5 تنقّص)</small></label>
            <input id="pp-percent" className="cell-input" dir="ltr" inputMode="text" placeholder="10" value={percent} onChange={(event) => setPercent(event.target.value)} />
            <button type="button" className="button secondary" disabled={!canShift} onClick={() => {
              write((entry) => inView(entry.selections) ? { ...entry, price: shiftPrice(entry.price, step), seeded: entry.price ? false : entry.seeded } : entry);
              setPercent("");
            }}>طبّق ٪</button>
          </span>
          {empty > 0 && <span className="pp-tool">
            <label htmlFor="pp-fill">املأ {empty} خانة فاضية{partly && " ظاهرة"} بـ</label>
            <input id="pp-fill" className="cell-input" dir="ltr" inputMode="decimal" value={fill} onChange={(event) => setFill(plainNumber(event.target.value))} />
            <button type="button" className="button secondary" disabled={!(Number(fill) > 0)} onClick={() => {
              write((entry) => Number(entry.price) > 0 || !inView(entry.selections) ? entry : { ...entry, price: fill, seeded: false });
              setFill("");
            }}>املأ</button>
          </span>}
          <label className="pp-tool"><input type="checkbox" checked={costs} onChange={(event) => setCosts(event.target.checked)} /> اكتب التكلفة كمان (مش بتظهر للعميل)</label>
        </div>
      </>}
    </div>
  );
}
