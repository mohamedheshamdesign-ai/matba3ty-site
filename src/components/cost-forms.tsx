"use client";

// Full pages for one finishing job and one machine: a few plain questions in
// groups, each with a worked line, instead of a flat list of cost fields.
import { Plus, X } from "lucide-react";
import { egp } from "@/lib/client";
import { finishingUnitPrice } from "@/lib/auto-pricing";
import { plainNumber } from "@/lib/number-input";
import type { ShopConfig } from "@/lib/schema";
import { NumberInput } from "./number-field";

type Finishing = ShopConfig["finishing"][number];
type Machine = ShopConfig["machines"][number];

function Text({ label, hint, value, onChange, unit, whole }: {
  label: string; hint?: string; value: string | number; onChange: (value: string) => void; unit?: string; whole?: boolean;
}) {
  return (
    <label className="field">{label}
      <span className="with-unit">
        <input dir="ltr" inputMode={whole ? "numeric" : "decimal"} value={value}
          onChange={(event) => {
            const text = plainNumber(event.target.value);
            if ((whole ? /^\d*$/ : /^\d*\.?\d*$/).test(text)) onChange(text);
          }} />
        {unit && <em>{unit}</em>}
      </span>
      {hint && <small>{hint}</small>}
    </label>
  );
}
const Name = ({ label, value, placeholder, onChange }: { label: string; value: string; placeholder: string; onChange: (value: string) => void }) => (
  <label className="field">{label}<input maxLength={120} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} /></label>
);
function Group({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return <section className="panel cost-group"><div><h3>{title}</h3>{note && <p className="muted">{note}</p>}</div>{children}</section>;
}

const bases = [
  ["per-sheet", "كل شيت", "زي السيلوفان"], ["per-piece", "كل قطعة", "زي الدبوس أو التقفيل"],
  ["per-batch", "الدفعة كلها", "مرة واحدة مهما كانت الكمية"], ["fixed", "الشغلانة كلها", "زي عمل فورمة"],
] as const;

export function FinishingForm({ row, onChange }: { row: Finishing; onChange: (row: Finishing) => void }) {
  const set = (values: Partial<Finishing>) => onChange({ ...row, ...values });
  const counted = row.basis === "per-sheet" ? "شيت" : row.basis === "per-piece" ? "قطعة" : "";
  const many = counted === "شيت" ? "الشيتات" : "القطع";
  const tiers = row.tiers ?? [];
  const setTier = (index: number, values: Partial<(typeof tiers)[number]>) =>
    set({ tiers: tiers.map((tier, i) => (i === index ? { ...tier, ...values } : tier)) });
  const sample = (count: number) => {
    const unit = finishingUnitPrice(row, count);
    const amount = (counted ? unit.times(count) : unit).plus(row.setupCost || 0).toNumber();
    return Math.max(amount, Number(row.minCharge) || 0);
  };
  return (
    <>
      <Group title="العملية"><Name label="اسم العملية" value={row.name} placeholder="مثلًا: قص، سيلوفان، تكسير" onChange={(name) => set({ name })} /></Group>
      <Group title="التكلفة عليك" note="اكتب اللي ينطبق بس، وسيب الباقي صفر.">
        <fieldset className="pm-switch cost-bases"><legend>بتتحسب على إيه؟</legend>
          {bases.map(([key, name, hint]) => (
            <label key={key}><input type="radio" name="finishing-basis" checked={row.basis === key}
              onChange={() => set({ basis: key, ...(key === "per-batch" || key === "fixed" ? { tiers: undefined } : {}) })} />
              <span><strong>{name}</strong><small>{hint}</small></span></label>
          ))}
        </fieldset>
        <div className="cost-fields">
          <Text label={counted ? `تكلفة ال${counted}` : "التكلفة"} unit="ج" value={row.price} onChange={(price) => set({ price })} />
          <Text label="تجهيز ثابت" unit="ج" hint="بيتحسب مرة واحدة في الشغلانة" value={row.setupCost} onChange={(setupCost) => set({ setupCost })} />
          <Text label="أقل مبلغ للعملية" unit="ج" hint="لو الحساب طلع أقل، ناخد ده" value={row.minCharge} onChange={(minCharge) => set({ minCharge })} />
        </div>
      </Group>
      {counted && <Group title="سعر أرخص للكمية الكبيرة" note={`اختياري. كل ${many} بتتحسب بسعر الشريحة اللي الكمية وقعت فيها.`}>
        {tiers.length > 0 && <div className="tier-rows">
          {tiers.map((tier, index) => (
            <div key={index}>
              <Text whole label={`من ${counted}`} value={tier.from || ""} onChange={(from) => setTier(index, { from: Number(from) })} />
              <Text label={`تكلفة ال${counted}`} unit="ج" value={tier.price} onChange={(price) => setTier(index, { price })} />
              <button type="button" className="icon-button" aria-label={`شيل الشريحة ${index + 1}`}
                onClick={() => set({ tiers: tiers.length === 1 ? undefined : tiers.filter((_, i) => i !== index) })}><X size={18} aria-hidden /></button>
            </div>
          ))}
        </div>}
        {tiers.length < 10 && <button type="button" className="button secondary" onClick={() => set({
          tiers: [...tiers, { from: tiers.length ? tiers[tiers.length - 1].from * 2 : 1000, price: tiers.at(-1)?.price ?? row.price }],
        })}><Plus size={18} aria-hidden />شريحة كمية</button>}
      </Group>}
      {Number(row.price) > 0 && <p className="notice" role="status">
        {counted ? <>يعني 100 {counted} بـ <strong>{egp(sample(100).toFixed(2))}</strong>، و1000 {counted} بـ <strong>{egp(sample(1000).toFixed(2))}</strong>.</>
          : <>يعني الشغلانة كلها بـ <strong>{egp(sample(1).toFixed(2))}</strong>.</>}
      </p>}
    </>
  );
}

export function MachineForm({ row, onChange }: { row: Machine; onChange: (row: Machine) => void }) {
  const set = (values: Partial<Machine>) => onChange({ ...row, ...values });
  const offset = row.method === "offset";
  const sample = (sheets: number) => Math.max(Number(row.minCharge) || 0, Number(row.setupCost || 0) + (offset
    ? 4 * Number(row.plateCost || 0) + Math.ceil(sheets / 1000) * Number(row.thousandCost || 0)
    : sheets * Number(row.clickCostPerSheet || 0)));
  return (
    <>
      <Group title="الماكينة">
        <Name label="اسم الماكينة" value={row.name} placeholder="مثلًا: ديجيتال A3" onChange={(name) => set({ name })} />
        <fieldset className="pm-switch"><legend>نوع الطباعة</legend>
          {([["digital", "ديجيتال", "بتتحسب بالشيت، ومن غير زنكات"], ["offset", "أوفست", "زنكات، وبعدها كل ألف شيت"]] as const).map(([key, name, hint]) => (
            <label key={key}><input type="radio" name="machine-method" checked={(row.method ?? "digital") === key}
              onChange={() => set({ method: key, ...(key === "offset" ? { plateCost: row.plateCost ?? "0", thousandCost: row.thousandCost ?? "0", clickCostPerSheet: row.clickCostPerSheet || "0" } : {}) })} />
              <span><strong>{name}</strong><small>{hint}</small></span></label>
          ))}
        </fieldset>
        <div className="cost-fields">
          <Text label="عرض الفرخ" unit="مم" value={row.sheetW || ""} whole onChange={(value) => set({ sheetW: Number(value) })} />
          <Text label="طول الفرخ" unit="مم" value={row.sheetH || ""} whole onChange={(value) => set({ sheetH: Number(value) })} />
        </div>
      </Group>
      <Group title="تكلفة الطباعة عليك" note="للوش الواحد. الوشين بيتحسبوا الضعف لوحدهم.">
        <div className="cost-fields">
          {offset ? <>
            <Text label="سعر الزنك الواحد" unit="ج" hint="بنحسب 4 زنكات لكل وش" value={row.plateCost ?? "0"} onChange={(plateCost) => set({ plateCost })} />
            <Text label="تشغيل كل ألف شيت" unit="ج" hint="أي جزء من الألف بيتحسب ألف" value={row.thousandCost ?? "0"} onChange={(thousandCost) => set({ thousandCost })} />
          </> : <Text label="تكلفة الشيت" unit="ج" value={row.clickCostPerSheet} onChange={(clickCostPerSheet) => set({ clickCostPerSheet })} />}
          <Text label="تجهيز ثابت" unit="ج" hint="بيتحسب مرة واحدة في الشغلانة" value={row.setupCost} onChange={(setupCost) => set({ setupCost })} />
          <Text label="أقل مبلغ للطباعة" unit="ج" hint="لو الحساب طلع أقل، ناخد ده" value={row.minCharge ?? "0"} onChange={(minCharge) => set({ minCharge })} />
        </div>
      </Group>
      <Group title="الهالك" note="الشيتات اللي بتضيع في الظبط والتشغيل.">
        <div className="cost-fields">
          <Text label="شيتات الظبط" whole value={row.setupSheets} onChange={(value) => set({ setupSheets: Number(value) })} />
          <label className="field">هالك التشغيل<span className="with-unit"><NumberInput value={row.runWastePct} onChange={(value) => set({ runWastePct: Math.min(100, value) })} /><em>٪</em></span></label>
          <label className="field">هالك التشطيب<span className="with-unit"><NumberInput value={row.finishingWastePct} onChange={(value) => set({ finishingWastePct: Math.min(100, value) })} /><em>٪</em></span></label>
        </div>
      </Group>
      {sample(1000) > 0 && <p className="notice" role="status">
        يعني 100 شيت وش واحد بـ <strong>{egp(sample(100).toFixed(2))}</strong>، و1000 شيت بـ <strong>{egp(sample(1000).toFixed(2))}</strong>. الورق والتشطيب لوحدهم.
      </p>}
    </>
  );
}
