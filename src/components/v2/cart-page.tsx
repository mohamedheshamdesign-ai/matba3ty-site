"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import type { PublicCatalog } from "@/lib/pricing";
import { egp } from "@/lib/client";
import { whatsappCartUrl } from "@/lib/whatsapp-order";
import { recordWhatsAppClick } from "@/lib/record-whatsapp";
import { trackConversion } from "@/lib/analytics-events";
import { storedAttributionRef } from "@/lib/attribution";
import { readCart, updateCart, type CartItem } from "./cart";
import { anchorBase, anchorBases, isApprovedBaseLine } from "@/lib/approved-prices";
import {
  canStepCartTier, stepCartTier, type CartTierProduct,
} from "@/lib/cart-tiers";
import { StoreFrame, WhatsAppIcon } from "./storefront";

// WhatsApp cart (owner request 2026-12-21): collect several products, then
// send ONE WhatsApp message with every item, the total and the customer's
// name/phone/address. No online payment, no cash on delivery — the final
// price, payment method and delivery are confirmed on WhatsApp.

const GOVERNORATES = [
  "القاهرة", "الجيزة", "الإسكندرية", "القليوبية", "الشرقية", "الدقهلية",
  "الغربية", "المنوفية", "البحيرة", "كفر الشيخ", "دمياط", "بورسعيد",
  "الإسماعيلية", "السويس", "الفيوم", "بني سويف", "المنيا", "أسيوط",
  "سوهاج", "قنا", "الأقصر", "أسوان", "البحر الأحمر", "الوادي الجديد",
  "مطروح", "شمال سيناء", "جنوب سيناء",
];

const CUSTOMER_KEY = "mt_customer";

function linePrice(item: CartItem): number | null {
  if (item.priceState === "quote") return null;
  const value = Number(item.price);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function CartPage({ catalog }: { catalog: PublicCatalog }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [customer, setCustomer] = useState({ name: "", phone: "", governorate: "", address: "", notes: "" });
  const [error, setError] = useState("");
  const [tiers, setTiers] = useState<Record<string, CartTierProduct>>({});

  useEffect(() => {
    const load = () => { setItems(readCart()); setLoaded(true); };
    const timer = window.setTimeout(() => {
      load();
      try {
        const saved = JSON.parse(localStorage.getItem(CUSTOMER_KEY) ?? "null");
        if (saved && typeof saved === "object")
          setCustomer((current) => ({ ...current, ...saved }));
      } catch { /* a broken saved draft never blocks the cart */ }
    }, 0);
    window.addEventListener("cart-change", load);
    return () => { window.clearTimeout(timer); window.removeEventListener("cart-change", load); };
  }, []);

  const tierIds = [...new Set(items.map((item) => item.productId))].join(",");
  useEffect(() => {
    if (!tierIds) return;
    const controller = new AbortController();
    fetch(`/api/v1/cart-tiers?ids=${encodeURIComponent(tierIds)}`, {
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { tiers?: CartTierProduct[] } | null) => {
        if (data?.tiers)
          setTiers(Object.fromEntries(data.tiers.map((tier) => [tier.id, tier])));
      })
      .catch(() => { /* pack scaling still works without tiers */ });
    return () => controller.abort();
  }, [tierIds]);

  const setField = (field: keyof typeof customer, value: string) => {
    setCustomer((current) => {
      const next = { ...current, [field]: value };
      try { localStorage.setItem(CUSTOMER_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  // Approved base only: the anchor product's exact default line, derived
  // from its catalog data (same number everywhere). Every other line,
  // tier or surcharge is preliminary; the cart is where that label belongs.
  const approvedLine = (item: CartItem) => {
    const product =
      catalog.products.find((entry) => entry.id === item.productId) ??
      catalog.inquiries.find((entry) => entry.id === item.productId);
    const slug = tiers[item.productId]?.slug ?? product?.slug;
    return (item.packs ?? 1) === 1 &&
      isApprovedBaseLine(slug, item.quantity, Number(item.price), anchorBase(product));
  };
  const anchors = anchorBases([...catalog.products, ...catalog.inquiries]);
  const linePreliminary = (item: CartItem) =>
    !catalog.settings.pricesVerified &&
    linePrice(item) !== null && !approvedLine(item);
  const preliminary = items.some(linePreliminary);
  const total = useMemo(
    () => items.reduce((sum, item) => sum + (linePrice(item) ?? 0), 0),
    [items],
  );
  const hasQuote = items.some((item) => linePrice(item) === null);
  const pieces = items.reduce((sum, item) => sum + item.quantity, 0);

  async function changePacks(item: CartItem, delta: number) {
    const baseQuantity = item.baseQuantity ?? item.quantity / (item.packs ?? 1);
    const basePrice = item.basePrice ?? String(Number(item.price) / (item.packs ?? 1));
    const packs = Math.min(50, Math.max(1, (item.packs ?? 1) + delta));
    if (packs === (item.packs ?? 1)) return;
    try {
      const next = await updateCart((current) => current.map((entry) =>
        entry.key === item.key
          ? { ...entry, packs, baseQuantity, basePrice,
              quantity: baseQuantity * packs,
              price: String(Math.round(Number(basePrice) * packs * 100) / 100) }
          : entry));
      setItems(next);
    } catch { setError("تعذّر تعديل السلة. حدّث الصفحة وجرّب تاني."); }
  }

  // Real tiers first: 100 -> 200 cards re-prices to the 200-tier price.
  // Lines without a priced tier fall back to pack scaling (minus) or
  // stay put — the + control is never a dead button.
  async function stepQuantity(item: CartItem, delta: 1 | -1) {
    const stepped = stepCartTier(item, tiers[item.productId], delta);
    if (!stepped) {
      if (delta === -1 && (item.packs ?? 1) > 1) await changePacks(item, -1);
      return;
    }
    try {
      const next = await updateCart((current) => current.map((entry) =>
        entry.key === item.key
          ? { ...entry, ...stepped, packs: 1,
              baseQuantity: stepped.quantity, basePrice: stepped.price }
          : entry));
      setItems(next);
    } catch { setError("تعذّر تعديل السلة. حدّث الصفحة وجرّب تاني."); }
  }

  async function remove(item: CartItem) {
    try {
      setItems(await updateCart((current) => current.filter((entry) => entry.key !== item.key)));
    } catch { setError("تعذّر تعديل السلة. حدّث الصفحة وجرّب تاني."); }
  }

  const whatsapp = catalog.settings.whatsapp;
  const orderUrl = whatsapp && items.length
    ? whatsappCartUrl(whatsapp, {
        preliminary,
        customer,
        sourceRef: typeof window !== "undefined" ? storedAttributionRef() : undefined,
        lines: items.map((item) => ({
          productName: item.name,
          options: item.options,
          quantity: item.quantity,
          price: linePrice(item),
          preliminary: linePreliminary(item),
          design: item.design,
        })),
      })
    : undefined;

  const record = () => { trackConversion("cart_send", { items: items.length, value: total > 0 ? total : undefined }); recordWhatsAppClick({
    origin: "cart",
    productName: items.map((item) => item.name).join(" + "),
    choices: items.map((item) =>
      `${item.name} — ${item.options} — الكمية ${item.quantity}${linePrice(item) ? ` — ${egp(linePrice(item)!)}` : " — سعر بيتأكد"}`,
    ).join(" | "),
    quantity: pieces,
    shownPrice: total > 0 ? total : null,
    preliminaryPrice: preliminary,
    customerName: customer.name,
    customerPhone: customer.phone,
    destination: [customer.governorate, customer.address].filter(Boolean).join(" — "),
    notes: customer.notes,
  }); };

  return (
    <StoreFrame catalog={catalog}>
      <section className="container cart-page" aria-labelledby="cart-title">
        <h1 id="cart-title">سلة الطلب</h1>
        <p className="muted">
          اجمع أكتر من منتج وابعت طلبك كله في رسالة واتساب واحدة.
          السعر النهائي وموعد التسليم بيتأكدوا على واتساب قبل التنفيذ.
        </p>

        {!loaded ? (
          <p className="muted">بنراجع سلّتك…</p>
        ) : !items.length ? (
          <div className="panel stack cart-empty">
            <ShoppingBag size={36} aria-hidden="true" />
            <h2>السلّة فاضية</h2>
            <p className="muted">اختار منتج، ظبط اختياراته، ودوس «أضف إلى السلة».</p>
            <Link className="button" href="/products">اتفرج على المطبوعات</Link>
          </div>
        ) : (
          <div className="cart-layout">
            <div className="stack">
              {items.map((item, index) => {
                const price = linePrice(item);
                return (
                  <article key={item.key} className="panel cart-line">
                    <div className="cart-line-head">
                      <h2>{index + 1}. {item.name}</h2>
                      <button type="button" className="text-link cart-remove"
                        onClick={() => void remove(item)}
                        aria-label={`احذف ${item.name} من السلة`}>
                        <Trash2 size={18} aria-hidden="true" /> احذف
                      </button>
                    </div>
                    {item.options && <p className="muted">{item.options}</p>}
                    {item.design && <p className="muted">التصميم: {item.design}</p>}
                    <div className="cart-line-foot">
                      <span className="packs-control" role="group" aria-label={`كمية ${item.name}`}>
                        <button type="button" onClick={() => void stepQuantity(item, -1)}
                          disabled={!canStepCartTier(item, tiers[item.productId], -1) && (item.packs ?? 1) <= 1}
                          aria-label={`قلّل كمية ${item.name}`}>
                          <Minus size={18} aria-hidden="true" />
                        </button>
                        <strong><bdi>{item.quantity}</bdi> قطعة</strong>
                        <button type="button" onClick={() => void stepQuantity(item, 1)}
                          disabled={!canStepCartTier(item, tiers[item.productId], 1)}
                          title={canStepCartTier(item, tiers[item.productId], 1)
                            ? "زوّد للكمية اللي بعدها بسعرها الحقيقي"
                            : "دي أكبر كمية مسعّرة — كمية أكبر اختارها من صفحة المنتج أو أكدها على واتساب"}
                          aria-label={`زوّد كمية ${item.name}`}>
                          <Plus size={18} aria-hidden="true" />
                        </button>
                      </span>
                      <strong className="cart-line-price">
                        {price ? <><bdi>{egp(price)}</bdi>{" "}
                          <small>{linePreliminary(item)
                            ? "مبدئي — يُأكد على واتساب"
                            : approvedLine(item) ? "سعر معتمد" : ""}</small></>
                          : "اطلب عرض سعر — السعر بيتأكد على واتساب"}
                      </strong>
                    </div>
                  </article>
                );
              })}
              <Link className="text-link" href="/products">+ ضيف منتج تاني</Link>
              {error && <p role="alert" className="error">{error}</p>}
            </div>

            <aside className="panel stack cart-summary" aria-label="بياناتك وإجمالي الطلب">
              <h2>بياناتك</h2>
              <p className="muted">اكتبها هنا عشان توصلك الرسالة جاهزة، وهنأكدها معاك على واتساب.</p>
              <label className="field">الاسم
                <input autoComplete="name" maxLength={80} value={customer.name}
                  onChange={(e) => setField("name", e.target.value)} placeholder="اسمك" />
              </label>
              <label className="field">رقم الموبايل
                <input type="tel" autoComplete="tel" inputMode="tel" dir="ltr" maxLength={15}
                  value={customer.phone}
                  onChange={(e) => setField("phone", e.target.value)} placeholder="01xxxxxxxxx" />
              </label>
              <label className="field">المحافظة
                <select value={customer.governorate}
                  onChange={(e) => setField("governorate", e.target.value)}>
                  <option value="">اختار المحافظة</option>
                  {GOVERNORATES.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              <label className="field">عنوان التسليم بالتفصيل
                <textarea rows={2} maxLength={300} value={customer.address}
                  onChange={(e) => setField("address", e.target.value)}
                  placeholder="المدينة / الحي، الشارع، رقم العمارة، علامة مميزة" />
              </label>
              <label className="field">ملاحظات (اختياري)
                <textarea rows={2} maxLength={300} value={customer.notes}
                  onChange={(e) => setField("notes", e.target.value)} />
              </label>

              <div className="cart-total">
                <span>{items.length} {items.length === 1 ? "منتج" : "منتجات"} · <bdi>{pieces}</bdi> قطعة</span>
                <strong>
                  {total > 0
                    ? <>{preliminary ? "إجمالي مبدئي" : "إجمالي الطباعة"}: <bdi>{egp(total)}</bdi></>
                    : "الإجمالي بيتأكد على واتساب"}
                </strong>
                {hasQuote && total > 0 && (
                  <small className="muted">من غير البنود اللي سعرها بيتأكد على واتساب.</small>
                )}
                {total > 0 && (
                  <small className="muted">{preliminary
                    ? `بيتأكد على واتساب قبل التنفيذ.${anchors.cards && anchors.flyers ? ` سعر الكروت الأساسي ${anchors.cards.price} جنيه للمية والفلاير ${anchors.flyers.price} جنيه للمية معتمد، وأي كمية أو إضافة تانية مبدئية.` : ""} الإجمالي قبل الشحن.`
                    : "إجمالي الطباعة قبل الشحن — التأكيد النهائي على واتساب."}</small>
                )}
                <small className="muted">الشحن يتم تأكيده حسب المحافظة والعنوان على واتساب.</small>
              </div>

              {orderUrl ? (
                <a className="button whatsapp cart-order" href={orderUrl}
                  target="_blank" rel="noreferrer" onClick={record}>
                  <WhatsAppIcon size={22} /> أكد على واتساب
                  {/* Never present a preliminary/partial total as final on
                      the confirm button; the labelled total sits above. */}
                  {total > 0 && !preliminary && !hasQuote &&
                    <span aria-hidden="true">· {egp(total)}</span>}
                </a>
              ) : (
                <Link className="button" href="/contact">تواصل مع مطبعتي</Link>
              )}
              <small className="muted">
                مفيش دفع أونلاين أو دفع عند الاستلام — التأكيد والدفع بيتموا على واتساب.
              </small>
            </aside>
          </div>
        )}
      </section>
    </StoreFrame>
  );
}
