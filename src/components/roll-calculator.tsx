"use client";

// Banner, vinyl, stickers and DTF: work printed on a roll and priced by the
// metre. The owner writes each material's own prices once; nothing is
// filled in for them, and a missing price is said out loud.
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { api, egp } from "@/lib/client";
import { rollPrice, type RollRate } from "@/lib/books";
import type { Action } from "./admin";
import { MoneyInput } from "./money";
import { NumberInput } from "./number-field";
import { ask } from "./confirm-dialog";
import { RowMenu } from "./row-menu";

const blank = { name: "", rollWidth: 160, materialCost: "", printCost: "", pricePerMeter: "", minimum: "", margin: 40 };

export function RollCalculator({ rates, action, busy }: { rates: RollRate[]; action: Action; busy: boolean }) {
  const [rateId, setRateId] = useState(rates[0]?.id ?? "");
  const [width, setWidth] = useState(100);
  const [height, setHeight] = useState(70);
  const [copies, setCopies] = useState(1);
  const [gap, setGap] = useState(0);
  const [editing, setEditing] = useState<RollRate | "new" | undefined>(rates.length ? undefined : "new");
  const [copied, setCopied] = useState(false);
  const rate = rates.find((item) => item.id === rateId) ?? rates[0];
  const whole = Math.max(0, Math.floor(copies));
  const ready = width > 0 && height > 0 && whole > 0;
  const result = rate && ready ? rollPrice(rate, { width, height, copies: whole, gap }) : null;
  const edit = (set: (value: number) => void) => (value: number) => { setCopied(false); set(Math.min(1_000_000, value)); };
  const message = result?.price && rate && [
    rate.name, `المقاس: ${width} × ${height} سم`, `العدد: ${whole.toLocaleString("en-US")}`, `السعر: ${egp(result.price)} من غير الشحن`,
  ].join("\n");
  if (editing) return (
    <RateForm key={editing === "new" ? "new" : editing.id} rate={editing === "new" ? undefined : editing} action={action} busy={busy}
      cancel={rates.length ? () => setEditing(undefined) : undefined} done={(id) => { setRateId(id); setEditing(undefined); }} />
  );
  return (
    <div className="calc">
      <form className="panel stack calc-form" noValidate onSubmit={(event) => event.preventDefault()}>
        <fieldset className="calc-chips">
          <legend>الخامة</legend>
          {rates.map((item) => <label key={item.id}><input type="radio" name="roll-rate" checked={rate === item} onChange={() => { setCopied(false); setRateId(item.id); }} />{item.name}</label>)}
          <button type="button" className="chip-button" onClick={() => setEditing("new")}>+ خامة</button>
        </fieldset>
        <div className="editor-grid roll-sizes">
          <label className="field">العرض (سم)<NumberInput value={width} onChange={edit(setWidth)} /></label>
          <label className="field">الطول (سم)<NumberInput value={height} onChange={edit(setHeight)} /></label>
          <label className="field">العدد<NumberInput value={copies} onChange={edit(setCopies)} /></label>
          <label className="field">مسافة بين القطع (سم)<NumberInput value={gap} onChange={edit(setGap)} /></label>
        </div>
        {rate && <div className="row between">
          <small>عرض الرول <bdi>{rate.rollWidth}</bdi> سم</small>
          <RowMenu label={`إجراءات خامة ${rate.name}`} items={[
            { label: "تعديل الأسعار", onSelect: () => setEditing(rate) },
            { label: "حذف الخامة", danger: true, disabled: busy, onSelect: async () => {
              if (await ask({ title: `تحذف «${rate.name}» من الحاسبة؟`, yes: "احذفها", danger: true }))
                void action(() => api("admin/books", { action: "roll.delete", id: rate.id }), "اتحذفت الخامة.");
            } },
          ]} />
        </div>}
      </form>
      <div className="calc-result">
        {!ready ? <p className="admin-empty" role="status">اكتب المقاس والعدد، والسعر يظهر هنا على طول.</p>
          : !result ? <p className="admin-empty" role="status">القطعة أعرض من الرول ({rate?.rollWidth} سم) من الناحيتين. محتاجة تتقسم أو رول أعرض.</p>
          : <section className="panel stack" aria-label="السعر">
            {result.price ? <>
              <div className="roll-total"><span>السعر</span><strong><bdi>{egp(result.price)}</bdi></strong></div>
              {whole > 1 && <p>القطعة بـ <bdi>{egp(result.each!)}</bdi></p>}
              {result.atMinimum && <p className="notice">ده أقل سعر للشغلانة اللي انت محدده.</p>}
              {Number(result.profit) < 0 && <p className="error" role="alert">السعر ده أقل من التكلفة بـ <bdi>{egp(Math.abs(Number(result.profit)))}</bdi>.</p>}
              <button type="button" className="button" onClick={() => void navigator.clipboard?.writeText(message as string).then(() => setCopied(true))}>
                {copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}{copied ? "اتنسخ، الصقه للعميل" : "انسخ السعر للعميل"}
              </button>
            </> : <p className="notice">سعر «{rate?.name}» لسه ما اتكتبش. <button type="button" className="text-link" onClick={() => setEditing(rate)}>اكتبه دلوقتي</button></p>}
            <dl className="roll-facts">
              <div><dt>هتسحب من الرول</dt><dd><bdi>{result.layout.length}</bdi> متر</dd></div>
              <div><dt>في الصف الواحد</dt><dd><bdi>{result.layout.perRow}</bdi> {result.layout.turned ? "، والقطعة ملفوفة" : ""}</dd></div>
              <div><dt>مساحة الطباعة</dt><dd><bdi>{result.layout.printed}</bdi> متر مربع</dd></div>
              <div><dt>هالك من الخامة</dt><dd><bdi>{result.layout.waste}%</bdi></dd></div>
              <div><dt>التكلفة عليك</dt><dd>{result.cost ? <bdi>{egp(result.cost)}</bdi> : "ناقصة"}</dd></div>
              <div><dt>مكسبك</dt><dd>{result.profit ? <bdi>{egp(result.profit)}</bdi> : "مش معروف لحد ما تكتب التكلفة"}</dd></div>
            </dl>
          </section>}
      </div>
    </div>
  );
}

function RateForm({ rate, action, busy, done, cancel }: {
  rate?: RollRate; action: Action; busy: boolean; done: (id: string) => void; cancel?: () => void;
}) {
  const [value, setValue] = useState<Omit<RollRate, "id">>(rate ?? blank);
  const [id] = useState(() => rate?.id ?? crypto.randomUUID());
  const text = (key: "materialCost" | "printCost" | "pricePerMeter" | "minimum") => ({
    value: value[key], onChange: (next: string) => setValue({ ...value, [key]: next }),
  });
  return (
    <form className="panel stack" aria-label="خامة بالمتر" onSubmit={(event) => {
      event.preventDefault();
      const { name, rollWidth, materialCost, printCost, pricePerMeter, minimum, margin } = value;
      void action(async () => {
        await api("admin/books", { action: "roll.save", id, name, rollWidth, materialCost, printCost, pricePerMeter, minimum, margin });
        done(id);
      }, "اتحفظت الخامة.");
    }}>
      <h2>{rate ? `أسعار «${rate.name}»` : "ضيف خامة بتتباع بالمتر"}</h2>
      <p className="muted">اكتب أسعارك مرة واحدة. لو كتبت سعر البيع للمتر، الحاسبة هتمشي عليه. ولو سيبته، هتحسب من التكلفة ونسبة الربح.</p>
      <div className="editor-grid">
        <label className="field">اسم الخامة<input required maxLength={80} value={value.name} placeholder="مثلًا: بانر، فينيل، DTF" onChange={(event) => setValue({ ...value, name: event.target.value })} /></label>
        <label className="field">عرض الرول (سم)<NumberInput value={value.rollWidth} onChange={(rollWidth) => setValue({ ...value, rollWidth })} /></label>
        <label className="field">سعر البيع لمتر الطباعة المربع<MoneyInput {...text("pricePerMeter")} /></label>
        <label className="field">أقل سعر للشغلانة <small>اختياري</small><MoneyInput {...text("minimum")} /></label>
        <label className="field">تكلفة متر الخامة المربع<MoneyInput {...text("materialCost")} /></label>
        <label className="field">تكلفة طباعة المتر المربع <small>الحبر والتشغيل</small><MoneyInput {...text("printCost")} /></label>
        {!value.pricePerMeter && <label className="field">نسبة الربح ٪<NumberInput value={value.margin} onChange={(margin) => setValue({ ...value, margin: Math.min(1000, margin) })} /></label>}
      </div>
      <div className="job-actions">
        <button className="button" disabled={busy || !value.name.trim() || !(value.rollWidth >= 10)}>حفظ الخامة</button>
        {(!value.name.trim() || !(value.rollWidth >= 10)) && <small>{value.name.trim() ? "اكتب عرض الرول، 10 سم أو أكتر." : "اكتب اسم الخامة الأول."}</small>}
        {cancel && <button type="button" className="button secondary" onClick={cancel}>إلغاء</button>}
      </div>
    </form>
  );
}
