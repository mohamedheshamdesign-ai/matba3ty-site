"use client";

// How the shop is doing, from its own counters: who came, what they opened,
// who asked, and what became an order. A number without enough behind it says
// so instead of looking like a result.
import { useEffect, useState } from "react";
import { api, counted } from "@/lib/client";
import type { OverviewNumbers as Numbers } from "@/lib/shop-counts";
import { AdminLink } from "./admin-link";
import { Figure, showDay } from "./money";
import { customerSources } from "@/lib/customer-source";
import { ENOUGH_ORDERS, runSteps, type RunNumbers } from "@/lib/order-run";

const periods = { 7: "آخر 7 أيام", 30: "آخر 30 يوم", 90: "آخر 90 يوم" } as const;
type Days = keyof typeof periods;
const count = (value: number) => value.toLocaleString("en-US");

export function OverviewNumbers({ openProduct }: { openProduct?: (id: string) => void }) {
  const [days, setDays] = useState<Days>(30);
  const [data, setData] = useState<Numbers>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    api<Numbers>(`admin/overview?days=${days}`, undefined, "GET").then((next) => { if (current) { setData(next); setFailed(false); } }, () => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [days]);
  return (
    <section className="work-sheet overview-numbers" aria-label="أرقام المتجر" aria-busy={!data && !failed}>
      <div className="row between">
        <h2>أرقام المتجر</h2>
        <label><span className="sr-only">الفترة</span>
          <select value={days} onChange={(event) => setDays(Number(event.target.value) as Days)}>
            {Object.entries(periods).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select></label>
      </div>
      {failed && <p role="status">معرفناش نجيب الأرقام دلوقتي. حدّث الصفحة وجرّب تاني.</p>}
      {data && <>
        <div className="figures">
          <Figure label="زيارات" value={data.visits === null ? "—" : count(data.visits)} />
          <Figure label="فتحوا منتج" value={data.views === null ? "—" : count(data.views)} />
          <Figure label="طلبات واتساب" value={count(data.leads)} />
          <Figure label="عروض أسعار" value={count(data.quotes)} />
          <Figure label="طلبات اتأكدت" value={count(data.orders)} />
          <Figure label="كل 100 زيارة بتجيب" value={data.conversion === null ? "—" : `${data.conversion} طلب`} />
        </div>
        <p className="muted">
          {data.visits === null ? "عدّ الزيارات لسه مش شغّال: ناقصه جدول واحد في قاعدة البيانات. باقي الأرقام سليمة."
            : data.conversion === null ? `الزيارات لسه قليلة، فمش هنحسب نسبة تضلّلك. هتظهر بعد 100 زيارة.`
              : "النسبة هي طلبات واتساب مقسومة على الزيارات."}
          {data.countedFrom && ` العدّ بدأ يوم ${showDay(data.countedFrom)}.`}
        </p>
        <Run run={data.run} />
        {!!data.products.length && <details className="home-details">
          <summary><span>أكتر منتجات اتفتحت</span></summary>
          <ol className="home-details-body">{data.products.map((product) => <li key={product.id}>
            {openProduct ? <AdminLink className="cell-link" to={{ tab: "products", record: product.id }} go={() => openProduct(product.id)}>{product.name}</AdminLink> : product.name} · {count(product.hits)}</li>)}</ol>
        </details>}
      </>}
    </section>
  );
}

const spell = (hours: number) => hours < 24 ? counted(hours, "ساعة", "ساعتين", "ساعات", "ساعة") : counted(Math.round(hours / 24), "يوم", "يومين", "أيام", "يوم");
/** «3 من 4», and a percentage only once there are enough orders behind it. */
const share = (part: number, all: number) => !all ? "—" : all < ENOUGH_ORDERS ? `${part} من ${all}` : `${Math.round(part / all * 100)}%`;

/** How the work itself runs, each number beside the period before it. */
function Run({ run }: { run: RunNumbers }) {
  const { before, slowest, sources } = run;
  return <>
    <h3>شغل المطبعة</h3>
    <div className="figures">
      <Figure label="سليمة وفي ميعادها" value={share(run.good, run.judged)}><small>قبلها: {share(before.good, before.judged)}</small></Figure>
      <Figure label="عميل قديم أو ترشيح" value={share(run.known, run.orders)}><small>قبلها: {share(before.known, before.orders)}</small></Figure>
      <Figure label="أبطأ خطوة آخر 7 أيام" value={slowest ? spell(slowest.hours) : "—"}>
        <small>{slowest ? `${runSteps[slowest.step]} (${counted(slowest.orders, "طلب واحد", "طلبين", "طلبات", "طلب")})` : "لسه مفيش خطوات كفاية"}</small></Figure>
    </div>
    {run.noDay > 0 && <p className="muted">{counted(run.noDay, "طلب واحد اتسلّم", "طلبين اتسلّموا", "طلبات اتسلّمت", "طلب اتسلّموا")} من غير ميعاد مكتوب، فمش محسوبين في «سليمة وفي ميعادها».</p>}
    {!!sources.length && <>
      <h4>الطلبات جت منين</h4>
      <ul className="run-sources">{sources.map((row) => <li key={row.id}>
        <span>{row.id ? customerSources[row.id] : "مش مكتوب"}</span>
        <strong>{row.orders}{run.orders >= ENOUGH_ORDERS && ` (${Math.round(row.orders / run.orders * 100)}%)`}</strong>
        <small>قبلها: {row.before}</small>
      </li>)}</ul>
    </>}
  </>;
}
