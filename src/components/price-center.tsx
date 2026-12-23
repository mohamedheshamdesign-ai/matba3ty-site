"use client";
import { useMemo, useState } from "react";
import type { ShopConfig } from "@/lib/schema";
import { priceApprovalSummary } from "@/lib/price-approval";
import { egp } from "@/lib/client";

/** Owner's price review, one product at a time so it never feels like a
 * wall of numbers: missing prices first (they lock approval), then every
 * visible starting price. Progress is explicit — «راجعت X من Y» — and the
 * approve action stays locked (here and on the server) while a visible
 * detailed product has no price. */
export function PriceCenter({ config, openProducts, openSettings }: {
  config: ShopConfig;
  openProducts: () => void;
  openSettings: () => void;
}) {
  const { priced, quote, missing, blocked } = priceApprovalSummary(config);
  const verified = Boolean(config.settings.pricesVerified);

  type Item =
    | { kind: "missing"; id: string; name: string; reason: string }
    | { kind: "priced"; id: string; name: string; price: number; automatic: boolean };
  const items = useMemo<Item[]>(() => [
    ...missing.map(({ product, reason }) => ({ kind: "missing" as const, id: product.id, name: product.name, reason })),
    ...[...priced].sort((a, b) => a.price - b.price)
      .map(({ product, price, automatic }) => ({ kind: "priced" as const, id: product.id, name: product.name, price, automatic })),
  ], [missing, priced]);

  const [index, setIndex] = useState(0);
  const [reviewed, setReviewed] = useState<ReadonlySet<string>>(new Set());
  const current = items[Math.min(index, Math.max(items.length - 1, 0))];
  const doneCount = items.filter((item) => reviewed.has(item.id)).length;
  const allReviewed = items.length > 0 && doneCount === items.length;

  function markAndNext() {
    if (!current) return;
    setReviewed((prev) => new Set(prev).add(current.id));
    setIndex((value) => Math.min(value + 1, items.length - 1));
  }

  return (
    <section className="panel price-center" aria-labelledby="price-center-title">
      <div className="row between">
        <h2 id="price-center-title">مركز اعتماد الأسعار</h2>
        <span className={verified ? "price-center-status ok" : "price-center-status pending"}>
          {verified ? "الأسعار معتمدة" : "الأسعار لسه مبدئية"}
        </span>
      </div>
      <p>
        {verified
          ? "العملاء بيشوفوا الأسعار كأسعار نهائية. لو غيّرت التسعير راجعه هنا قبل ما يظهر."
          : "كل الأسعار بتظهر للعميل «سعر مبدئي يُأكد على واتساب». راجع منتج منتج تحت، وبعدها اعتمد الأسعار."}
      </p>
      <div className="price-center-stats">
        <div><b>{priced.length}</b><span>منتج سعره ظاهر</span></div>
        <div><b>{quote.length}</b><span>منتج بعرض سعر</span></div>
        <div><b>{missing.length}</b><span>منتج من غير سعر</span></div>
      </div>

      {items.length > 0 && current && (
        <div className="price-review">
          <div className="row between">
            <strong>راجع واحد واحد</strong>
            <span role="status">راجعت {doneCount} من {items.length}</span>
          </div>
          <div className="price-progress" role="progressbar" aria-label="تقدم مراجعة الأسعار"
            aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={doneCount}>
            <span style={{ transform: `scaleX(${items.length ? doneCount / items.length : 0})` }} />
          </div>
          <article className="price-review-card" aria-live="polite">
            <small>منتج {Math.min(index + 1, items.length)} من {items.length}
              {reviewed.has(current.id) ? " · اتراجع ✓" : ""}</small>
            <h3>{current.name}</h3>
            {current.kind === "missing" ? (
              <>
                <p className="price-review-missing">من غير سعر — {current.reason}</p>
                <p className="muted">الاعتماد مقفول لحد ما المنتج ده يبقى له سعر فعلي.</p>
              </>
            ) : (
              <p className="price-review-price">
                يبدأ من <strong><bdi>{egp(current.price)}</bdi></strong>
                {current.automatic ? " · بيتحسب أوتوماتيك من اختيارات العميل" : ""}
                {!verified && <small> · مبدئي لحد الاعتماد</small>}
              </p>
            )}
            <div className="row price-review-actions">
              <button type="button" className="button secondary"
                disabled={index === 0} onClick={() => setIndex(index - 1)}>اللي قبله</button>
              {current.kind === "missing" && (
                <button type="button" className="button secondary" onClick={openProducts}>حط سعره</button>
              )}
              <button type="button" className="button" onClick={markAndNext}
                disabled={allReviewed && index === items.length - 1}>
                {index === items.length - 1 ? "تمام، خلّصت المراجعة" : "تمام، اللي بعده"}
              </button>
            </div>
          </article>
          {allReviewed && !blocked && !verified && (
            <p className="notice" role="status">خلّصت مراجعة كل الأسعار الظاهرة. تقدر تعتمدها دلوقتي.</p>
          )}
          {blocked && (
            <p className="muted">فيه {missing.length} منتج من غير سعر، فالاعتماد مقفول هنا وفي الإعدادات لحد ما تكملهم.</p>
          )}
        </div>
      )}

      <div className="row">
        <button type="button" className="button secondary" onClick={openProducts}>عدّل أسعار المنتجات</button>
        {!verified && (
          <button type="button" className="button" onClick={openSettings} disabled={blocked}
            title={blocked ? "كمّل أسعار المنتجات الناقصة الأول" : undefined}>
            اعتمد الأسعار من الإعدادات
          </button>
        )}
      </div>
    </section>
  );
}
