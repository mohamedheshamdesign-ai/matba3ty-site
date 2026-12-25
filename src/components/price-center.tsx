"use client";
import { useMemo, useRef, useState } from "react";
import type { ShopConfig } from "@/lib/schema";
import { priceApprovalSummary, priceStateHeadline } from "@/lib/price-approval";
import { egp, productsCount } from "@/lib/client";
import { isApprovedSlug } from "@/lib/approved-prices";
import { RowMenu } from "./row-menu";

/** Owner's price review, one product at a time so it never feels like a
 * wall of numbers: missing prices first (they lock approval), then every
 * visible starting price. Progress is explicit — «راجعت X من Y» — and the
 * approve action stays locked (here and on the server) while a visible
 * detailed product has no price.
 *
 * The three price states are shown with the same counts the home action
 * card uses (priceApprovalSummary().states): (a) base price shown /
 * approved, (b) technical paper/finishing add-ons not priced yet,
 * (c) final price a human confirms on WhatsApp. */
export function PriceCenter({ config, openProducts, openSettings, openSection, approveBasePrice }: {
  config: ShopConfig;
  openProducts: () => void;
  openSettings: () => void;
  /** Open the papers/finishing master-data section that still has gaps. */
  openSection?: (section: "papers" | "finishing") => void;
  /** Mark one product's shown base price owner-approved (clears seeded). */
  approveBasePrice?: (productId: string) => void;
}) {
  const summary = useMemo(() => priceApprovalSummary(config), [config]);
  const { priced, missing, blocked, states } = summary;
  const verified = states.policyApproved;

  type Item =
    | { kind: "missing"; id: string; name: string; reason: string }
    | { kind: "priced"; id: string; name: string; price: number; automatic: boolean; seeded: boolean; slug: string };
  const items = useMemo<Item[]>(() => [
    ...missing.map(({ product, reason }) => ({ kind: "missing" as const, id: product.id, name: product.name, reason })),
    ...[...priced].sort((a, b) => a.price - b.price)
      .map(({ product, price, automatic }) => ({ kind: "priced" as const, id: product.id, name: product.name, price, automatic, seeded: product.seededPrice, slug: product.slug })),
  ], [missing, priced]);

  const [index, setIndex] = useState(0);
  const [reviewed, setReviewed] = useState<ReadonlySet<string>>(new Set());
  const reviewRef = useRef<HTMLDivElement>(null);
  const currentItem = items[Math.min(index, Math.max(items.length - 1, 0))];
  const doneCount = items.filter((item) => reviewed.has(item.id)).length;
  const allReviewed = items.length > 0 && doneCount === items.length;
  const currentApprovedBase = currentItem?.kind === "priced" && isApprovedSlug(currentItem.slug);
  const currentSeeded = currentItem?.kind === "priced" && currentItem.seeded && !verified && !currentApprovedBase;
  const technicalGap = states.technical.unapproved > 0;

  function markAndNext() {
    if (!currentItem) return;
    setReviewed((prev) => new Set(prev).add(currentItem.id));
    setIndex((value) => Math.min(value + 1, items.length - 1));
  }

  function startReview() {
    setIndex(0);
    reviewRef.current?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "start",
    });
    reviewRef.current?.querySelector<HTMLElement>("h3, button")?.focus({ preventScroll: true });
  }

  return (
    <section className="panel price-center" aria-labelledby="price-center-title">
      <div className="row between">
        <h2 id="price-center-title">مركز اعتماد الأسعار</h2>
        <span className={states.needsAttention === 0 && (verified || states.base.shown === 0) ? "price-center-status ok" : "price-center-status pending"}>
          {priceStateHeadline(states)}
        </span>
      </div>
      <p>
        {states.activeProducts === 0
          ? "لسه مفيش منتجات ظاهرة في المتجر، فمفيش أسعار تتراجع. فعّل منتج من قسم المنتجات وهيظهر هنا."
          : "السعر اللي العميل بيشوفه حاجة، والإضافات الفنية حاجة، والتأكيد النهائي على واتساب حاجة تالتة — دي حالة كل واحدة فيهم:"}
      </p>
      <div className="price-center-stats" aria-label="أعداد المنتجات حسب حالة السعر">
        <div>
          <b>{states.counts.active}</b>
          <span>منتج نشط ظاهر في المتجر</span>
          <small>ده إجمالي الظاهر للعميل، بأي حالة سعر</small>
        </div>
        <div>
          <b>{states.counts.directPriced}</b>
          <span>بسعر مباشر ظاهر للعميل</span>
          <small>
            {states.base.approved} معتمد
            {states.base.preliminary > 0 ? ` · ${states.base.preliminary} لسه مبدئي` : ""}
          </small>
        </div>
        <div>
          <b>{states.counts.unapproved}</b>
          <span>لسه مش معتمد</span>
          <small>
            {states.base.preliminary} سعر مبدئي · {states.confirmation.missing} من غير سعر
          </small>
        </div>
        <div>
          <b>{states.counts.quote}</b>
          <span>بعرض سعر على واتساب</span>
          <small>ظاهر في المتجر، وسعره بيُتفق عليه مع العميل</small>
        </div>
        <div>
          <b>{states.technical.unapproved}</b>
          <span>إضافة فنية لسه مش متسعّرة</span>
          <small>
            ورق {states.technical.papersUnpriced} من {states.technical.papersTotal}
            {" · "}تشطيب {states.technical.finishingUnpriced} من {states.technical.finishingTotal}
          </small>
        </div>
        <div>
          <b>{states.confirmation.products}</b>
          <span>منتج تأكيده النهائي على واتساب</span>
          <small>
            {states.confirmation.quote} بعرض سعر · {states.confirmation.missing} من غير سعر
            {states.confirmation.shippingUnconfirmed ? " · والشحن بيُتفق عليه حسب المحافظة" : ""}
          </small>
        </div>
      </div>

      {items.length === 0 && (
        <p className="notice" role="status">
          {states.activeProducts === 0
            ? "الخطوة الجاية: فعّل منتج من قسم المنتجات، وهيظهر هنا عشان تراجع سعره."
            : `لا توجد منتجات بسعر مباشر معتمد لسه — الظاهر دلوقتي ${states.counts.quote} منتج بعرض سعر على واتساب. الخطوة الجاية: حط سعر مباشر لمنتج من قسم المنتجات واعتمده هنا.`}{" "}
          <button type="button" className="text-link" onClick={openProducts}>افتح قسم المنتجات</button>
        </p>
      )}

      {items.length > 0 && currentItem && (
        <div className="price-review" ref={reviewRef}>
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
              {reviewed.has(currentItem.id) ? " · اتراجع ✓" : ""}</small>
            <h3>{currentItem.name}</h3>
            {currentItem.kind === "missing" ? (
              <>
                <p className="price-review-missing">من غير سعر — {currentItem.reason}</p>
                <p className="muted">اعتماد سياسة ظهور السعر مقفول لحد ما المنتج ده يبقى له سعر فعلي.</p>
              </>
            ) : (
              <p className="price-review-price">
                يبدأ من <strong><bdi>{egp(currentItem.price)}</bdi></strong>
                {currentItem.automatic ? " · بيتحسب أوتوماتيك من اختيارات العميل" : ""}
                {currentSeeded
                  ? <small> · سعر أساسي مبدئي لسه ما اعتمدتوش</small>
                  : <small> · سعر أساسي معتمد{currentApprovedBase ? " (الكروت 200 للمية والفلاير 250 للمية)" : ""}</small>}
              </p>
            )}
            <div className="row price-review-actions">
              {index > 0 && (
                <button type="button" className="button secondary"
                  onClick={() => setIndex(index - 1)}>اللي قبله</button>
              )}
              {currentItem.kind === "missing" && (
                <button type="button" className="button secondary" onClick={openProducts}>حط سعره</button>
              )}
              <button type="button" className="button" onClick={markAndNext}
                disabled={allReviewed && index === items.length - 1}>
                {index === items.length - 1 ? "تمام، خلّصت المراجعة" : "تمام، اللي بعده"}
              </button>
            </div>
          </article>
          {allReviewed && !blocked && !verified && (
            <p className="notice" role="status">خلّصت مراجعة كل الأسعار الظاهرة. تقدر تعتمد سياسة ظهور السعر دلوقتي.</p>
          )}
          {blocked && (
            <p className="muted">فيه {productsCount(missing.length)} من غير سعر، فاعتماد سياسة ظهور السعر مقفول هنا وفي الإعدادات لحد ما تكملهم.</p>
          )}
        </div>
      )}

      <div className="price-actions" aria-label="إجراءات اعتماد الأسعار">
        <div className="price-action">
          <button type="button" className="button secondary" onClick={startReview}
            disabled={items.length === 0}
            title={items.length === 0 ? "مفيش منتجات ظاهرة تراجع أسعارها" : undefined}>
            مراجعة الأسعار منتجًا منتجًا
          </button>
          <small>شوف كل سعر ظاهر لوحده، واحد ورا التاني، من غير زحمة أرقام.</small>
        </div>
        <div className="price-action">
          <button type="button" className="button secondary"
            onClick={() => { if (currentItem) approveBasePrice?.(currentItem.id); }}
            disabled={!currentSeeded || !approveBasePrice}
            title={!currentSeeded ? "السعر الأساسي للمنتج المعروض معتمد أصلًا أو لسه من غير سعر" : undefined}>
            اعتماد السعر الأساسي
          </button>
          <small>{currentSeeded
            ? `بيعتمد سعر «${currentItem.name}» المعروض فوق كسعر أساسي منك، من غير ما يغيّر الرقم.`
            : "لما المنتج المعروض فوق يكون سعره لسه مبدئي، الزر ده يعتمده كسعر أساسي منك."}</small>
        </div>
        <div className="price-action">
          <button type="button" className="button secondary"
            onClick={openSettings} disabled={verified || blocked}
            title={blocked ? "كمّل أسعار المنتجات الناقصة الأول" : undefined}>
            اعتماد سياسة ظهور السعر
          </button>
          <small>{verified
            ? "معتمدة: العميل بيشوف الأسعار الظاهرة كأسعار نهائية للطباعة قبل الشحن."
            : "يخلي الأسعار الظاهرة نهائية قدام العميل بدل «تُأكد على واتساب» — من إعدادات المتجر."}</small>
        </div>
        <div className="price-action">
          <button type="button" className="button secondary" disabled={!openSection}
            onClick={() => openSection?.(
              states.technical.papersTotal === 0 || states.technical.papersUnpriced > 0
                ? "papers"
                : "finishing",
            )}>
            فتح بيانات الورق والتشطيب الناقصة
          </button>
          <small>{technicalGap
            ? "الإضافات الفنية اللي لسه مش متسعّرة، عشان التسعير الأوتوماتيك يبقى دقيق."
            : "كل الورق والتشطيب متسعّر — تقدر تراجعهم من هنا برضه."}</small>
        </div>
      </div>
      {items.length > 0 && (
        <details className="home-details">
          <summary><span>جدول حالة أسعار كل المنتجات ({items.length})</span></summary>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>المنتج</th><th>السعر الأساسي</th><th>الحالة</th><th>إجراءات</th></tr></thead>
              <tbody>
                {items.map((item, itemIndex) => (
                  <tr key={item.id}>
                    <td><strong>{item.name}</strong></td>
                    <td>{item.kind === "priced" ? <>يبدأ من <bdi>{egp(item.price)}</bdi></> : "من غير سعر"}</td>
                    <td>{item.kind === "missing"
                      ? <span className="pm-status">ناقص سعر — {item.reason}</span>
                      : item.seeded && !verified && !isApprovedSlug(item.slug)
                        ? <span className="pm-status">سعر أساسي مبدئي</span>
                        : "سعر أساسي معتمد"}</td>
                    <td>
                      <RowMenu label={`إجراءات سعر ${item.name}`} items={[
                        { label: "مراجعة المنتج ده", onSelect: () => { setIndex(itemIndex); startReview(); } },
                        ...(item.kind === "priced" && item.seeded && !verified && !isApprovedSlug(item.slug) && approveBasePrice
                          ? [{ label: "اعتماد السعر الأساسي", onSelect: () => approveBasePrice(item.id) }]
                          : []),
                        { label: "تعديل من قسم المنتجات", onSelect: openProducts },
                      ]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      <button type="button" className="text-link" onClick={openProducts}>عدّل أسعار المنتجات من قسم المنتجات</button>
    </section>
  );
}
