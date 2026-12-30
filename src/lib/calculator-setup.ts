import type { ShopConfig } from "./schema";

// What the paper calculator needs before it can say a price. It never fills
// a gap with a guess: a cost nobody typed stays missing.

export type SetupStep = { section: "machines" | "papers" | "sizes"; title: string; hint: string; done: boolean; optional?: true };
const priced = (value: string | undefined) => Number(value) > 0;

export function calculatorSetup(config: Pick<ShopConfig, "machines" | "papers" | "sizes">): { steps: SetupStep[]; ready: boolean } {
  const machine = config.machines.some((item) =>
    item.method === "offset" ? priced(item.thousandCost) && priced(item.plateCost) : priced(item.clickCostPerSheet));
  const steps: SetupStep[] = [
    { section: "machines", title: "ماكينة وتكلفة الطباعة عليها", done: machine,
      hint: config.machines.length ? "الماكينة متسجلة، ناقصها تكلفة الطباعة." : "سجّل ماكينة واحدة على الأقل ومقاس فرخها." },
    { section: "papers", title: "ورق بسعر شرائه", done: config.papers.some((item) => priced(item.pricePerUnit)),
      hint: config.papers.length ? `${config.papers.length} نوع متسجلين من غير سعر. سعّر اللي بتستخدمه بس.` : "سجّل الورق اللي بتشتغل بيه وسعر الفرخ." },
    { section: "sizes", title: "المقاسات اللي بتتكرر", done: config.sizes.length > 0, optional: true,
      hint: "اختياري. من غيرها هتكتب العرض والطول كل مرة." },
  ];
  return { steps, ready: steps.every((step) => step.done || step.optional) };
}
