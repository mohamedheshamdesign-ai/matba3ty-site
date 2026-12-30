"use client";

// The owner's price review: every price a customer sees, in one table.
// Products with no price come first because they lock the final approval
// (here and on the server); then the starting prices nobody approved yet.
// Counts come from priceApprovalSummary(), the same ones the home uses.
import { useMemo, useState } from "react";
import type { ShopConfig } from "@/lib/schema";
import { approvedStart, priceApprovalSummary, priceStateHeadline } from "@/lib/price-approval";
import { egp, productsCount } from "@/lib/client";
import { ask } from "./confirm-dialog";
import { isApprovedSlug, isPriceApproved } from "@/lib/approved-prices";

type State = "missing" | "waiting" | "approved" | "quote";
const stateNames: Record<State, string> = { missing: "من غير سعر", waiting: "مستني موافقتك", approved: "معتمد", quote: "بعرض سعر" };
const order: State[] = ["missing", "waiting", "approved", "quote"];

export function PriceCenter({ config, busy = false, openProduct, openSettings, approvePrices }: {
  config: ShopConfig;
  busy?: boolean;
  /** Open one product's edit page, or the product list without an id. */
  openProduct: (productId?: string) => void;
  openSettings: () => void;
  /** Approve the shown prices of these products, or take one back. */
  approvePrices?: (productIds: string[], approved: boolean) => void;
}) {
  const { priced, starts, missing, quote, blocked, states } = useMemo(() => priceApprovalSummary(config), [config]);
  const verified = states.policyApproved;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<State | "">("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());

  const rows = useMemo(() => [
    ...missing.map(({ product, reason }) => ({ product, state: "missing" as State, price: undefined, unit: "", note: reason, again: false })),
    ...priced.map(({ product, price, automatic, quantity }) => {
      const approved = isPriceApproved(product, { pricesVerified: verified });
      // Approved before the figure was kept, or its figure moved since: the
      // customer does not see it as approved until someone approves it again.
      const again = approved && !verified && !isApprovedSlug(product.slug) && !approvedStart(config, product);
      return {
        product, price, unit: quantity === 1 ? "للقطعة" : quantity ? `لعدد ${quantity} قطعة` : "", again, state: (approved ? "approved" : "waiting") as State,
        note: again ? "اعتمده تاني عشان يظهر للعميل معتمد." : automatic ? "بيتحسب لوحده من اختيارات العميل" : "",
      };
    }),
    ...starts.map(({ product, price, unit, approved }) => ({ product, price, unit, state: (approved ? "approved" : "waiting") as State, note: "بعرض سعر، والعميل بيشوف «يبدأ من»", again: false })),
    ...quote.filter((product) => !starts.some((item) => item.product === product)).map((product) => ({ product, state: "quote" as State, price: undefined, unit: "", note: "", again: false })),
  ].sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || a.product.name.localeCompare(b.product.name, "ar")),
  [missing, priced, starts, quote, verified, config]);

  if (!states.activeProducts)
    return <p className="admin-empty" role="status">لسه مفيش منتجات ظاهرة في المتجر. <button type="button" className="text-link" onClick={() => openProduct()}>افتح المنتجات</button> وانشر أول منتج، وسعره هيظهر هنا.</p>;

  const total = states.base.shown + states.confirmation.missing;
  const needle = query.trim().toLowerCase();
  const found = rows.filter((row) => !needle || row.product.name.toLowerCase().includes(needle));
  const visible = found.filter((row) => !filter || row.state === filter);
  // Only what is on screen and still waiting can be approved together.
  const waiting = approvePrices ? visible.filter((row) => row.state === "waiting").map((row) => row.product.id) : [];
  const chosen = waiting.filter((id) => picked.has(id));
  const pick = (id: string, on: boolean) => setPicked((known) => {
    const next = new Set(known);
    if (on) next.add(id); else next.delete(id);
    return next;
  });

  return (
    <section className="stack price-center" aria-labelledby="price-center-title">
      <div className="panel price-overview">
        <h2 id="price-center-title">{total ? <>اعتمدت {states.base.approved} من {total}</> : priceStateHeadline(states)}</h2>
        {total > 0 && <div className="price-progress" role="progressbar" aria-label="تقدم مراجعة الأسعار"
          aria-valuemin={0} aria-valuemax={total} aria-valuenow={states.base.approved}>
          <span style={{ transform: `scaleX(${states.base.approved / total})` }} />
        </div>}
        <p>{blocked ? `${productsCount(missing.length)} من غير سعر. حط سعرهم الأول، وبعدها تقدر تخلي الأسعار نهائية.`
          : states.base.preliminary > 0 ? "بص على كل سعر: مظبوط؟ دوس «اعتمد». محتاج تعديل؟ افتح المنتج وغيّره."
          : verified ? "العميل شايف الأسعار دي نهائية للطباعة قبل الشحن."
          : "كل الأسعار متراجعة. فاضل خطوة واحدة: تخليها نهائية قدام العميل."}</p>
        {!verified && total > 0 && <div className="price-final">
          <button type="button" className={blocked || states.base.preliminary > 0 ? "button secondary" : "button"} disabled={blocked} onClick={openSettings}>خلي الأسعار نهائية</button>
          {blocked && <button type="button" className="text-link" onClick={() => setFilter("missing")}>وريني اللي من غير سعر</button>}
          <small>بيفتح الإعدادات. قبلها العميل بيشوف إن السعر بيتأكد على واتساب.</small>
        </div>}
      </div>

      <div className="list-filters">
        <label className="list-search"><span className="sr-only">بحث في الأسعار</span>
          <input type="search" value={query} placeholder="ابحث باسم المنتج…" onChange={(event) => setQuery(event.target.value)} /></label>
        <div className="queue-links" role="group" aria-label="حالة السعر">
          {(["", ...order] as const).map((key) => {
            const count = key ? found.filter((row) => row.state === key).length : found.length;
            return (!key || count > 0 || filter === key) && (
              <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{key ? stateNames[key] : "الكل"} <strong>{count}</strong></button>
            );
          })}
        </div>
      </div>

      {waiting.length > 1 && <div className="price-pick">
        <span role="status">{chosen.length ? `اخترت ${productsCount(chosen.length)}` : "علّم على الأسعار اللي راجعتها عشان تعتمدها مرة واحدة."}</span>
        {chosen.length > 0 && <button type="button" className="button" disabled={busy} onClick={async () => {
          if (!(await ask({ title: `تعتمد أسعار ${productsCount(chosen.length)} زي ما هي؟`, effect: "الأرقام نفسها مش هتتغيّر، وتقدر تتراجع عن أي واحد بعدها.", yes: "اعتمد الأسعار" }))) return;
          approvePrices!(chosen, true);
          setPicked(new Set());
        }}>اعتمد المختار ({chosen.length})</button>}
      </div>}

      {visible.length ? <div className="admin-table-wrap">
        <table className="admin-table price-table">
          <thead><tr><th>المنتج</th><th>بيبدأ من</th><th>الحالة</th><th><span className="sr-only">إجراءات</span></th></tr></thead>
          <tbody>
            {visible.map(({ product, price, unit, state, note, again }) => (
              <tr key={product.id}>
                <td data-label="المنتج"><span className="price-name">{waiting.length > 1 && state === "waiting" && <input type="checkbox" aria-label={`اختار ${product.name}`} checked={picked.has(product.id)} disabled={busy}
                  onChange={(event) => pick(product.id, event.target.checked)} />}<span><button type="button" className="cell-link" onClick={() => openProduct(product.id)}>{product.name}</button>{note && <small className="lead-when">{note}</small>}</span></span></td>
                <td data-label="بيبدأ من">{price === undefined ? "—" : <span><strong><bdi>{egp(price)}</bdi></strong>{unit && <small className="lead-when">{unit}</small>}</span>}</td>
                <td data-label="الحالة"><span className={`price-center-status${state === "approved" ? " ok" : state === "quote" ? "" : " pending"}`}>{stateNames[state]}</span></td>
                <td className="cell-action">
                  {state === "waiting" && approvePrices && <button type="button" className="button" disabled={busy} aria-label={`اعتمد سعر ${product.name}`} onClick={() => approvePrices([product.id], true)}>اعتمد</button>}
                  {again && approvePrices && <button type="button" className="button" disabled={busy} aria-label={`اعتمد سعر ${product.name} تاني`} onClick={() => approvePrices([product.id], true)}>اعتمد تاني</button>}
                  {state === "approved" && approvePrices && !verified && !isApprovedSlug(product.slug) && <button type="button" className="text-link" disabled={busy} aria-label={`تراجع عن اعتماد سعر ${product.name}`} onClick={() => approvePrices([product.id], false)}>تراجع</button>}
                  <button type="button" className={state === "missing" ? "button" : "button secondary"} aria-label={`${state === "missing" ? "حط سعر" : state === "waiting" ? "عدّل" : "افتحه"} ${product.name}`} onClick={() => openProduct(product.id)}>{state === "missing" ? "حط سعر" : state === "waiting" ? "عدّل" : "افتحه"}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div> : <p className="admin-empty" role="status">مفيش منتجات كده. غيّر البحث أو الحالة.</p>}
    </section>
  );
}
