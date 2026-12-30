"use client";

// «حاسبة السعر»: any print job, priced while the customer is on the phone.
// It uses the shop's own paper, finishing and machine costs and saves nothing.
import { useState } from "react";
import { Check, Circle, CircleCheck, Copy } from "lucide-react";
import { egp } from "@/lib/client";
import { plainDigits } from "@/lib/display-text";
import { autoPriceExampleLines, calculateAutoPrice } from "@/lib/auto-pricing";
import { calculatorSetup } from "@/lib/calculator-setup";
import { defaultAutoPricing, type AutoPricing, type ShopConfig } from "@/lib/schema";
import { NumberInput } from "./number-field";
import { PriceTicket, QuantityTable, SheetDrawing } from "./price-ticket";

/** «سلفان (من الملف)» says where the row came from, which means nothing to
 * the person pricing a job or to the customer who gets the message. */
const finishingName = (name: string) => name.replace(/\s*\(من الملف\)$/, "");

type Section = "papers" | "finishing" | "machines" | "sizes";
const bands = [100, 250, 500, 1000, 2000, 5000];

export function PriceCalculator({ config, openSection }: {
  config: ShopConfig; openSection?: (section: Section) => void;
}) {
  const priced = (value: string) => Number(value) > 0;
  const [name, setName] = useState("");
  const [sizeId, setSize] = useState(config.sizes[0]?.id ?? "");
  const [custom, setCustom] = useState({ w: 90, h: 50 });
  const [quantity, setQuantity] = useState(500);
  const [sides, setSides] = useState<1 | 2>(2);
  const [paperId, setPaper] = useState((config.papers.find((item) => priced(item.pricePerUnit)) ?? config.papers[0])?.id ?? "");
  const [machineId, setMachine] = useState(config.machines[0]?.id ?? "");
  const [finishingIds, setFinishing] = useState<string[]>([]);
  const [markupPct, setMarkup] = useState(defaultAutoPricing().markupPct);
  const [copied, setCopied] = useState(false);

  const paper = config.papers.find((item) => item.id === paperId);
  const machine = config.machines.find((item) => item.id === machineId);
  const finishing = config.finishing.filter((item) => finishingIds.includes(item.id));
  // This tab prices sheets of paper. Banners, letters and frames are priced
  // by the metre in the other tab, so they are not offered here.
  const forPaper = config.finishing.filter((item) => !/\(مقاسات كبيرة\)$|^تابلوه/.test(item.name.trim()));
  const offered = forPaper.filter((item) => priced(item.price));
  const unpriced = forPaper.length - offered.length;
  const size = config.sizes.find((item) => item.id === sizeId);
  const auto: AutoPricing = {
    ...defaultAutoPricing(), paperSheetPrice: "0", clickCost: "0", setupCost: "0",
    itemW: size?.width ?? custom.w, itemH: size?.height ?? custom.h,
    markupPct, minPrice: config.settings.minJobPrice, roundingStep: config.settings.roundingStep,
  };

  // Said beside its own field, with the place to fix it. Nothing is guessed.
  const problems = {
    size: auto.itemW > 0 && auto.itemH > 0 ? "" : "اكتب العرض والطول.",
    quantity: quantity >= 1 ? "" : "اكتب الكمية.",
    paper: !paper ? "لسه مفيش ورق مسجل." : priced(paper.pricePerUnit) ? "" : `سعر «${paper.name}» لسه ما اتحددش.`,
    machine: !machine ? "لسه مفيش ماكينة مسجلة، فتكلفة الطباعة مش هتتحسب." : "",
  };
  const ready = !Object.values(problems).some(Boolean);
  const priceOf = (count: number) => calculateAutoPrice(auto, { quantity: count, sides, paper, finishing, machine });
  const result = ready ? priceOf(quantity) : undefined;
  const good = result && !result.missing.length ? result : undefined;
  const problem = (key: keyof typeof problems, section?: Section) => problems[key] && (
    <small className="error" role="alert" id={`calc-${key}-error`}>{problems[key]}{" "}
      {section && openSection && <button type="button" className="text-link" onClick={() => openSection(section)}>افتحه وحطّه</button>}</small>
  );
  const attrs = (key: keyof typeof problems) => ({
    "aria-invalid": Boolean(problems[key]) || undefined,
    "aria-describedby": problems[key] ? `calc-${key}-error` : undefined,
  });
  const edit = <T,>(set: (value: T) => void) => (value: T) => { setCopied(false); set(value); };

  const message = good && [
    name.trim() || "شغل طباعة",
    `المقاس: ${auto.itemW / 10} × ${auto.itemH / 10} سم، ${sides === 2 ? "وشين" : "وش واحد"}`,
    `الورق: ${plainDigits(paper?.name ?? "")}${finishing.length ? `، ${finishing.map((item) => finishingName(item.name)).join("، ")}` : ""}`,
    `الكمية: ${quantity.toLocaleString("en-US")}`,
    `السعر: ${egp(good.total)} من غير الشحن`,
  ].join("\n");

  const papers = config.papers.filter((item) => priced(item.pricePerUnit));
  const setup = calculatorSetup(config);
  if (!setup.ready) return (
    <section className="panel stack calc-setup" aria-label="تجهيز الحاسبة">
      <h2>الحاسبة محتاجة تكلفتك الأول</h2>
      <p>بنحسب من تكلفة مطبعتك أنت، ومش بنخمّن أي رقم. ده الناقص:</p>
      <ul>{setup.steps.map((step) => (
        <li key={step.section} data-done={step.done || undefined}>
          {step.done ? <CircleCheck size={22} aria-hidden /> : <Circle size={22} aria-hidden />}
          <span><strong>{step.title}</strong><small>{step.done ? "تمام" : step.hint}</small></span>
          {!step.done && openSection && <button type="button" className={`button${step.optional ? " secondary" : ""}`} aria-label={`كمّل: ${step.title}`} onClick={() => openSection(step.section)}>كمّلها</button>}
        </li>
      ))}</ul>
    </section>
  );
  return (
    <div className="calc">
      <form className="panel stack calc-form" noValidate onSubmit={(event) => event.preventDefault()}>
        <label className="field">الشغلانة <small>اختياري، بيظهر في الرسالة</small>
          <input list="calc-products" maxLength={120} value={name} placeholder="مثلًا: كروت شخصية" onChange={(event) => edit(setName)(event.target.value)} />
          <datalist id="calc-products">{config.products.filter((item) => item.active).map((item) => <option key={item.id} value={item.name} />)}</datalist>
        </label>
        <div className="editor-grid">
          <label className="field">المقاس
            <select value={sizeId} onChange={(event) => edit(setSize)(event.target.value)}>
              {config.sizes.map((item) => <option key={item.id} value={item.id}>{plainDigits(item.name)}</option>)}
              <option value="">مقاس تاني</option>
            </select>
          </label>
          <label className="field">الكمية
            <NumberInput value={quantity} {...attrs("quantity")} onChange={(value) => edit(setQuantity)(Math.min(1_000_000, Math.floor(value)))} />
            {problem("quantity")}
          </label>
        </div>
        {!size && <div className="editor-grid">
          <label className="field">العرض (سم)<NumberInput value={custom.w / 10} {...attrs("size")} onChange={(value) => edit(setCustom)({ ...custom, w: value * 10 })} /></label>
          <label className="field">الطول (سم)<NumberInput value={custom.h / 10} {...attrs("size")} onChange={(value) => edit(setCustom)({ ...custom, h: value * 10 })} />{problem("size")}</label>
        </div>}
        <fieldset className="calc-chips">
          <legend>الطباعة على</legend>
          {([[1, "وش واحد"], [2, "وشين"]] as const).map(([value, label]) => (
            <label key={value}><input type="radio" name="calc-sides" checked={sides === value} onChange={() => edit(setSides)(value)} />{label}</label>
          ))}
        </fieldset>
        <label className="field">الورق
          <select value={paperId} {...attrs("paper")} onChange={(event) => edit(setPaper)(event.target.value)}>
            {papers.map((item) => <option key={item.id} value={item.id}>{plainDigits(item.name)}</option>)}
          </select>
          {problem("paper", "papers")}
          {papers.length < config.papers.length && <small>{config.papers.length - papers.length} نوع من غير سعر ومش ظاهرين هنا. {openSection && <button type="button" className="text-link" onClick={() => openSection("papers")}>حط أسعارهم</button>}</small>}
        </label>
        {(config.machines.length !== 1 || problems.machine) && <label className="field">الماكينة
          <select value={machineId} {...attrs("machine")} onChange={(event) => edit(setMachine)(event.target.value)}>
            {config.machines.map((item) => <option key={item.id} value={item.id}>{item.name}{item.method === "offset" ? " (أوفست)" : ""}</option>)}
          </select>
          {problem("machine", "machines")}
        </label>}
        {forPaper.length > 0 && <fieldset className="calc-chips">
          <legend>التشطيب</legend>
          {offered.map((item) => (
            <label key={item.id}><input type="checkbox" checked={finishingIds.includes(item.id)}
              onChange={(event) => edit(setFinishing)(event.target.checked ? [...finishingIds, item.id] : finishingIds.filter((id) => id !== item.id))} />{finishingName(item.name)}</label>
          ))}
          {unpriced > 0 && <small>{unpriced} تشطيب من غير سعر ومش ظاهرين هنا. {openSection && <button type="button" className="text-link" onClick={() => openSection("finishing")}>حط أسعارهم</button>}</small>}
        </fieldset>}
        <label className="field">نسبة الربح ٪ <small>بتتزود على التكلفة كلها</small>
          <NumberInput value={markupPct} onChange={(value) => edit(setMarkup)(Math.min(1000, value))} />
        </label>
      </form>

      {good && <p className="calc-now" aria-hidden><span>السعر</span><strong><bdi>{egp(good.total)}</bdi></strong></p>}
      <div className="calc-result">
        {good && message ? <>
          <PriceTicket result={good} total={good.total} quantity={quantity} />
          <button type="button" className="button" onClick={() => void navigator.clipboard?.writeText(message).then(() => setCopied(true))}>
            {copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}{copied ? "اتنسخت، الصقها للعميل" : "انسخ السعر للعميل"}
          </button>
          <SheetDrawing auto={auto} machine={machine} />
          <section aria-label="لو الكمية اتغيرت">
            <h3>لو الكمية اتغيرت</h3>
            <QuantityTable current={quantity} onPick={edit(setQuantity)}
              rows={[...new Set([...bands, quantity])].sort((a, b) => a - b).map((count) => {
                const row = priceOf(count);
                return { quantity: count, cost: row.cost, total: row.missing.length ? null : row.total };
              })} />
          </section>
          <details>
            <summary>إزاي اتحسب؟</summary>
            <ol>{autoPriceExampleLines(auto, { quantity, sides, paperName: paper?.name, machine }, good).map((line) => <li key={line}>{line}</li>)}</ol>
          </details>
        </> : <div className="admin-empty" role="status">
          {result ? result.missing.join(" ") : "كمّل البيانات المطلوبة، والسعر يظهر هنا على طول."}
        </div>}
      </div>
    </div>
  );
}
