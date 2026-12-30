"use client";

// What is on the shelf. Three things ever happen to a material: it is
// bought, it is used, or someone counts it.
import { useState } from "react";
import { Plus } from "lucide-react";
import { api, egp } from "@/lib/client";
import { live, materialState, materialUnits, shopDay, type Material } from "@/lib/books";
import type { Action, Data } from "./admin";
import { MoneyInput, Picks, showDay, useBookEntry, Figure } from "./money";
import { ask } from "./confirm-dialog";
import { EditPage, RowMenu } from "./row-menu";

const kinds = { buy: "اشتريت", use: "استخدمت", count: "عدّيت الموجود" } as const;
type Kind = keyof typeof kinds;
const amountText = (value: string) => Number(value).toLocaleString("en-US", { maximumFractionDigits: 3 });

export function Stock({ data, action, busy }: { data: Data; action: Action; busy: boolean }) {
  const [openId, setOpenId] = useState<string>();
  const [kind, setKind] = useState<Kind>("buy");
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const materials = data.books!.materials.filter((item) => !item.hidden);
  const current = materials.find((item) => item.id === openId);
  const open = (id: string, next: Kind) => { setKind(next); setOpenId(id); };
  if (adding) return <EditPage title="خامة جديدة" backLabel="رجوع للمخزون" onBack={() => setAdding(false)}>
    <MaterialForm action={action} busy={busy} done={(id) => { setAdding(false); open(id, "count"); }} />
  </EditPage>;
  if (current) return <EditPage title={current.name} backLabel="رجوع للمخزون" onBack={() => setOpenId(undefined)}>
    <MaterialPage key={current.id} material={current} first={kind} action={action} busy={busy} close={() => setOpenId(undefined)} />
  </EditPage>;
  const rows = materials.filter((item) => item.name.includes(query.trim()))
    .map((item) => ({ item, ...materialState(item) }))
    .sort((a, b) => Number(b.low) - Number(a.low) || a.item.name.localeCompare(b.item.name, "ar"));
  return (
    <div className="stack">
      <div className="list-head">
        <p>سجّل اللي بتشتريه واللي بتستخدمه، وهنقولك لما حاجة تقرب تخلص.</p>
        <button type="button" className="button" onClick={() => setAdding(true)}><Plus size={18} aria-hidden="true" />خامة جديدة</button>
      </div>
      {materials.length > 8 && <label className="list-search"><span className="sr-only">بحث في الخامات</span>
        <input type="search" value={query} placeholder="ابحث باسم الخامة…" onChange={(event) => setQuery(event.target.value)} /></label>}
      {!materials.length ? <p className="admin-empty" role="status">لسه مفيش خامات. ابدأ بأكتر نوع ورق بتستخدمه.</p>
        : !rows.length ? <p className="admin-empty" role="status">مفيش خامة بالاسم ده.</p> : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>الخامة</th><th>الموجود</th><th>نبّهني عند</th><th>متوسط سعر الوحدة</th><th>إجراءات</th></tr></thead>
              <tbody>{rows.map(({ item, balance, low, unitCost }) => (
                <tr key={item.id}>
                  <td data-label="الخامة"><button type="button" className="cell-link" onClick={() => open(item.id, "use")}>{item.name}</button></td>
                  <td data-label="الموجود"><span><strong><bdi>{amountText(balance)}</bdi></strong> {item.unit} {low && <span className="job-status" data-tone="red">{Number(balance) <= 0 ? "خلصت" : "قربت تخلص"}</span>}</span></td>
                  <td data-label="نبّهني عند">{Number(item.minimum) ? <><bdi>{amountText(item.minimum)}</bdi> {item.unit}</> : "من غير تنبيه"}</td>
                  <td data-label="متوسط سعر الوحدة">{unitCost ? <bdi>{egp(unitCost)}</bdi> : "مش متسجل"}</td>
                  <td data-label="إجراءات"><RowMenu label={`إجراءات ${item.name}`} items={[
                    { label: "اشتريت منها", onSelect: () => open(item.id, "buy") },
                    { label: "استخدمت منها", onSelect: () => open(item.id, "use") },
                    { label: "عدّيت الموجود", onSelect: () => open(item.id, "count") },
                  ]} /></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
    </div>
  );
}

function MaterialForm({ material, action, busy, done }: {
  material?: Material; action: Action; busy: boolean; done: (id: string) => void;
}) {
  const [name, setName] = useState(material?.name ?? "");
  const [unit, setUnit] = useState<string>(material?.unit ?? "فرخ");
  const [minimum, setMinimum] = useState(material && Number(material.minimum) ? material.minimum : "");
  const [id] = useState(() => material?.id ?? crypto.randomUUID());
  return (
    <form className="stack" onSubmit={(event) => {
      event.preventDefault();
      void action(async () => {
        await api("admin/books", { action: "material.save", id, name, unit, minimum: minimum || "0", hidden: false });
        done(id);
      }, material ? "اتحفظت الخامة." : "اتضافت الخامة. اكتب الموجود منها دلوقتي.");
    }}>
      <div className="editor-grid">
        <label className="field">اسم الخامة<input required maxLength={80} value={name} placeholder="مثلًا: كوشيه 300 جم 70×100" onChange={(event) => setName(event.target.value)} /></label>
        <label className="field">بتتعد بإيه؟
          <select value={unit} disabled={!!live(material?.moves).length} onChange={(event) => setUnit(event.target.value)}>
            {materialUnits.map((item) => <option key={item}>{item}</option>)}
          </select>
          {!!live(material?.moves).length && <small>ثابتة عشان فيه كميات متسجّلة بيها.</small>}
        </label>
        <label className="field">نبّهني لما توصل لكام؟ <small>اختياري</small>
          <MoneyInput value={minimum} onChange={setMinimum} />
        </label>
      </div>
      <div className="job-actions"><button className="button" disabled={busy || !name.trim()}>{material ? "حفظ" : "ضيف الخامة"}</button></div>
    </form>
  );
}

function MaterialPage({ material, first, action, busy, close }: {
  material: Material; first: Kind; action: Action; busy: boolean; close: () => void;
}) {
  const [kind, setKind] = useState<Kind>(first);
  const [quantity, setQuantity] = useState("");
  const [cost, setCost] = useState("");
  const [expense, setExpense] = useState(true);
  const [note, setNote] = useState("");
  const [day, setDay] = useState(shopDay);
  const [limit, setLimit] = useState(10);
  const entry = useBookEntry(action);
  const { balance, low, unitCost } = materialState(material);
  const moves = live(material.moves).sort((a, b) => b.day.localeCompare(a.day) || b.at.localeCompare(a.at));
  return (
    <>
      <div className="figures">
        <Figure label="الموجود" value={<><bdi>{amountText(balance)}</bdi> {material.unit}</>} tone={low ? "due" : undefined} />
        <Figure label="نبّهني عند" value={Number(material.minimum) ? <bdi>{amountText(material.minimum)}</bdi> : "—"} />
        <Figure label="متوسط سعر الوحدة" value={unitCost ? <bdi>{egp(unitCost)}</bdi> : "مش متسجل"} />
      </div>
      <form className="money-box" aria-label="تسجيل حركة" onSubmit={(event) => {
        event.preventDefault();
        void entry.save({ action: "stock.add", id: entry.id, materialId: material.id, kind, quantity, cost: kind === "buy" ? cost : "", expense: kind === "buy" && expense, day, note },
          kind === "count" ? "اتظبط الموجود." : "اتسجلت الحركة.", () => { setQuantity(""); setCost(""); setNote(""); setDay(shopDay()); });
      }}>
        <Picks legend="إيه اللي حصل؟" name={`stock-${material.id}`} options={kinds} value={kind} onChange={setKind} />
        <div className="editor-grid">
          <label className="field">{kind === "count" ? `الموجود فعلًا كام ${material.unit}؟` : `كام ${material.unit}؟`}
            <MoneyInput required value={quantity} onChange={setQuantity} /></label>
          {kind === "buy" && <label className="field">دفعت كام في الكل؟ <small>سيبها فاضية لو مش عارف</small>
            <MoneyInput value={cost} onChange={setCost} /></label>}
        </div>
        {kind === "buy" && Number(cost) > 0 && <label className="row"><input type="checkbox" checked={expense} onChange={(event) => setExpense(event.target.checked)} />سجّلها كمان في مصاريف الشهر</label>}
        <details className="entry-more">
          <summary>تاريخ تاني أو ملاحظة</summary>
          <div className="editor-grid">
            <label className="field">التاريخ<input type="date" value={day} max={shopDay()} onChange={(event) => setDay(event.target.value || shopDay())} /></label>
            <label className="field">ملاحظة<input value={note} maxLength={200} placeholder={kind === "use" ? "مثلًا: رقم الطلب" : "مثلًا: اسم المورد"} onChange={(event) => setNote(event.target.value)} /></label>
          </div>
        </details>
        <div className="job-actions"><button className="button" disabled={busy || quantity === "" || (kind !== "count" && !(Number(quantity) > 0))}>سجّل</button>{quantity === "" && <small>اكتب الكمية الأول.</small>}</div>
      </form>
      <h3>آخر الحركات</h3>
      {!moves.length ? <p className="muted">لسه مفيش حركات. ابدأ بـ«عدّيت الموجود».</p> : (
        <ul className="money-rows" aria-label="حركات الخامة">
          {moves.slice(0, limit).map((move) => (
            <li key={move.id}>
              <strong><bdi>{move.kind === "use" ? "−" : move.kind === "buy" ? "+" : "="}{amountText(move.quantity)}</bdi></strong>
              <span>{kinds[move.kind]}{move.cost && <> · <bdi>{egp(move.cost)}</bdi></>}{move.note && ` · ${move.note}`}</span>
              <small>{showDay(move.day)} · {move.by}</small>
              <RowMenu label={`إجراءات حركة ${amountText(move.quantity)}`} items={[{
                label: "اتسجلت غلط؟ الغيها", danger: true, disabled: busy, onSelect: async () => {
                  if (await ask({ title: `تلغي حركة ${amountText(move.quantity)} من «${material.name}»؟`, effect: move.expenseId ? "المصروف اللي اتسجل معاها هيتلغى كمان." : undefined, yes: "الغي الحركة", danger: true }))
                    void action(() => api("admin/books", { action: "stock.void", id: move.id, materialId: material.id }), "اتلغت الحركة.");
                },
              }]} />
            </li>
          ))}
        </ul>
      )}
      {moves.length > limit && <button type="button" className="text-link" onClick={() => setLimit(limit + 20)}>عرض أكتر</button>}
      <details className="entry-more">
        <summary>تعديل الاسم أو التنبيه</summary>
        <MaterialForm material={material} action={action} busy={busy} done={() => undefined} />
        <button type="button" className="text-link" disabled={busy} onClick={async () => {
          if (await ask({ title: `تشيل «${material.name}» من المخزون؟`, effect: "حركاتها القديمة ومصاريفها هتفضل محفوظة.", yes: "شيل الخامة", danger: true }))
            void action(async () => {
              await api("admin/books", { action: "material.save", id: material.id, name: material.name, unit: material.unit, minimum: material.minimum, hidden: true });
              close();
            }, "اتشالت الخامة من المخزون.");
        }}>شيل الخامة من المخزون</button>
      </details>
    </>
  );
}
