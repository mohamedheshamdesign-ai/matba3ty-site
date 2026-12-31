"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Minus, Pencil, Plus, ShieldCheck, ShoppingBag, Trash2 } from "lucide-react";
import type { PublicCatalog } from "@/lib/pricing";
import type { CartSummary } from "@/lib/cart-summary";
import type { LinePrice } from "@/lib/line-prices";
import { egp, egpOff } from "@/lib/client";
import { addMoney, priceOf } from "@/lib/money";
import { emptyCustomer, phoneNote, readCustomer, saveCustomer, type CustomerDraft } from "@/lib/customer-draft";
import { fetchLinePrices } from "@/lib/fetch-line-prices";
import { GOVERNORATES } from "@/lib/governorates";
import { isOfferId } from "@/lib/offers";
import { designLine, DESIGN_READY, LATE_FILE, type DesignFile } from "@/lib/design-files";
import { recordLateDesign, type WhatsAppLeadClick } from "@/lib/record-whatsapp";
import { countUnit, whatsappCartUrl } from "@/lib/whatsapp-order";
import { tellServer, track } from "@/lib/tracking/track";
import { canStepCartTier, stepCartTier, type CartTierProduct } from "@/lib/cart-tiers";
import { WhatsAppLeadLink } from "../whatsapp-lead-link";
import { readCartState, updateCart, type CartItem } from "./cart";
import { rememberOrder } from "./recent";
import { useWhatNext } from "./motion";
import { DesignQuestion, DESIGN_STATES } from "./choices";
import { DesignUpload } from "./design-upload";
import { RecentOrders } from "./recent-orders";
import { StoreFrame, WhatsAppIcon } from "./storefront";

// WhatsApp cart: collect several products, then send ONE message with every
// item, the total and the customer's details. The cart stores choices; the
// server prices them again on every visit and every change, so an old saved
// price is never shown as current, added up or sent.

/** What the server needs to price a saved line; changes only when the
 * customer's selection does. */
const lineOf = (item: CartItem) => ({
  key: item.key,
  packs: item.packs ?? 1,
  line: {
    productId: item.productId, sizeId: item.sizeId, paperId: item.paperId,
    sides: item.sides, finishingIds: item.finishingIds,
    // Repeated lines keep the quantity of one repeat.
    quantity: (item.packs ?? 1) > 1
      ? item.baseQuantity ?? Math.max(1, Math.round(item.quantity / item.packs!))
      : item.quantity,
    packId: item.packId, ink: item.ink,
    selectedChoices: item.selectedChoices,
  },
});

/** Ready, and promised in the chat instead of uploaded here. */
const comesLater = (item: CartItem) => item.design === DESIGN_READY && !item.files?.length;

const COUPON_KEY = "matba3ty-coupon";
/** The code lasts for this visit, so choosing another product keeps it. */
function readCoupon() {
  try { return window.sessionStorage.getItem(COUPON_KEY)?.slice(0, 30) ?? ""; } catch { return ""; }
}
function saveCoupon(code: string) {
  try {
    if (code) window.sessionStorage.setItem(COUPON_KEY, code);
    else window.sessionStorage.removeItem(COUPON_KEY);
  } catch { /* the code still works on this page */ }
}

const emptyMessages: Record<LinePrice["status"], string> = {
  priced: "",
  quote: "اطلب عرض سعر — السعر بيتأكد على واتساب",
  unavailable: "المنتج ده مش متاح دلوقتي. احذفه أو اسأل عنه على واتساب.",
  changed: "اختيارات المنتج اتغيّرت. عدّل الاختيارات عشان تشوف السعر الجديد.",
};

export function CartPage({ catalog }: { catalog: PublicCatalog }) {
  const [items, setItems] = useState<CartItem[] | null>(null);
  const [damaged, setDamaged] = useState(0);
  const [customer, setCustomer] = useState<CustomerDraft>(emptyCustomer);
  const [error, setError] = useState("");
  const [tiers, setTiers] = useState<Record<string, CartTierProduct>>({});
  /** `lines` answers for the prices, `key` for the whole total. */
  const [answer, setAnswer] = useState<{ key: string; lines: string; prices?: Map<string, LinePrice>; summary?: CartSummary } | null>(null);
  const [coupon, setCoupon] = useState("");
  const [typed, setTyped] = useState("");
  const [couponOpen, setCouponOpen] = useState(false);
  // Applying or removing a code swaps the control that was in use, so the
  // keyboard moves to the one that took its place.
  const moveFocus = useRef(false);
  const landFocus = useCallback((control: HTMLElement | null) => {
    if (!control || !moveFocus.current) return;
    moveFocus.current = false;
    control.focus();
  }, []);
  const [previous, setPrevious] = useState<Record<string, number>>({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const load = () => {
      const state = readCartState();
      setItems(state.items);
      setDamaged((count) => Math.max(count, state.damaged));
    };
    const timer = window.setTimeout(() => {
      load();
      setCustomer(readCustomer());
      if (catalog.couponsOpen) { setCoupon(readCoupon()); setTyped(readCoupon()); }
    }, 0);
    window.addEventListener("cart-change", load);
    window.addEventListener("storage", load);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("cart-change", load);
      window.removeEventListener("storage", load);
    };
  }, [catalog.couponsOpen]);

  const request = items?.length ? JSON.stringify(items.map(lineOf)) : "";
  const { governorate } = customer;
  const totalKey = JSON.stringify([request, governorate, coupon]);
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort("timeout"), 8000);
    let current = true;
    fetchLinePrices(JSON.parse(request), { governorate, coupon }, controller.signal)
      .then(({ prices, summary }) => {
        if (!current) return;
        setAnswer({ key: totalKey, lines: request, prices, summary });
        // Remember what a line used to cost so a change is said out loud,
        // then store the current figures for the header and next visit.
        const saved = readCartState().items;
        const moved = saved.flatMap((item) => {
          const now = priceOf(prices.get(item.key)?.price);
          const before = item.priceState === "quote" ? null : priceOf(item.price);
          return now !== null && before !== null && now !== before ? [[item.key, before] as const] : [];
        });
        if (moved.length) setPrevious((known) => ({ ...known, ...Object.fromEntries(moved) }));
        const outdated = saved.some((item) => {
          const line = prices.get(item.key);
          return line?.status === "priced" && (line.price !== item.price || line.name !== item.name ||
            line.options !== item.options || item.priceState === "quote");
        });
        if (outdated)
          void updateCart((cart) => cart.map((item) => {
            const line = prices.get(item.key);
            return line?.status === "priced"
              ? { ...item, name: line.name!, options: line.options!, price: line.price!, priceState: "confirmed" as const }
              : item;
          })).catch(() => undefined);
      })
      .catch(() => { if (current) setAnswer({ key: totalKey, lines: request }); })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      current = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [request, governorate, coupon, totalKey, attempt]);

  const tierIds = [...new Set(items?.map((item) => item.productId))].join(",");
  useEffect(() => {
    if (!tierIds) return;
    const controller = new AbortController();
    fetch(`/api/v1/cart-tiers?ids=${encodeURIComponent(tierIds)}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { tiers?: CartTierProduct[] } | null) => {
        if (data?.tiers) setTiers(Object.fromEntries(data.tiers.map((tier) => [tier.id, tier])));
      })
      .catch(() => { /* quantity can still be changed from the product page */ });
    return () => controller.abort();
  }, [tierIds]);

  const prices = answer?.lines === request ? answer.prices : undefined;
  const checking = Boolean(request) && answer?.lines !== request;
  const unverified = !checking && Boolean(request) && !prices;
  // Another governorate or code changes the total, not the lines.
  const adding = Boolean(request) && answer?.key !== totalKey;
  const summary = adding ? undefined : answer?.summary;
  const discount = summary?.coupon && !summary.coupon.problem ? summary.coupon : undefined;
  const shipping = summary?.shipping;
  const quoteOf = (item: CartItem) => prices?.get(item.key);
  // Only a server answer counts as a price. When the shop cannot be reached
  // the saved figure is shown as unconfirmed and stays out of the message.
  const linePrice = (item: CartItem) => priceOf(quoteOf(item)?.price);
  const linePreliminary = (item: CartItem) => quoteOf(item)?.preliminary ?? false;
  const lines = items ?? [];
  const total = addMoney(...lines.map((item) => linePrice(item) ?? 0)) ?? 0;
  const preliminary = lines.some((item) => linePrice(item) !== null && linePreliminary(item));
  const hasQuote = lines.some((item) => linePrice(item) === null);
  /** What the customer is asked to confirm: print, code and delivery. */
  const due = priceOf(summary?.total) ?? total;

  const { closed: closeNext, ...whatNext } = useWhatNext({
    replyTime: catalog.settings.replyTime,
  });
  const begun = useRef(false);
  const setField = (field: keyof CustomerDraft) =>
    (event: { target: { value: string } }) => {
      if (!begun.current) {
        begun.current = true;
        const started = track("begin_checkout", {
          items: lines.map((item) => ({ id: item.productId, name: item.name, quantity: 1 })),
          value: total > 0 ? due : undefined, preliminary: preliminary || undefined, coupon: discount?.code,
        }, { once: lines.map((item) => item.key).join() });
        tellServer("begin_checkout", started, { lines: lines.map(lineOf), coupon: discount?.code });
      }
      const next = { ...customer, [field]: event.target.value };
      setCustomer(next);
      saveCustomer(next);
    };

  const edit = useCallback(async (change: (current: CartItem[]) => CartItem[], sameOrder = false) => {
    setError("");
    if (!sameOrder) closeNext();
    try {
      setItems(await updateCart(change));
      return true;
    } catch {
      setError("تعذّر تعديل السلة. اسمح بالتخزين في المتصفح أو حدّث الصفحة وجرّب تاني.");
      return false;
    }
  }, [closeNext]);

  /** 100 to 200 cards moves to the real 200 tier; it never doubles the
   * price of 100. Older repeated lines can only be reduced. */
  function stepQuantity(item: CartItem, direction: 1 | -1) {
    const stepped = stepCartTier(item, tiers[item.productId], direction);
    const { quantity, packs } = { quantity: lineOf(item).line.quantity, packs: item.packs ?? 1 };
    if (!stepped && !(direction === -1 && packs > 1)) return;
    setPrevious((known) => { const next = { ...known }; delete next[item.key]; return next; });
    void edit((current) => current.map((entry) => entry.key !== item.key ? entry
      : stepped ? { ...entry, ...stepped, packs: 1, baseQuantity: undefined, basePrice: undefined }
      : { ...entry, packs: packs - 1, baseQuantity: quantity, quantity: quantity * (packs - 1),
          price: String(priceOf(entry.basePrice) ?? 0) }));
  }

  const whatsapp = catalog.settings.whatsapp;
  const orderUrl = whatsapp && lines.length ? whatsappCartUrl(whatsapp, {
    preliminary,
    customer,
    summary,
    lines: lines.map((item) => ({
      productName: item.name,
      options: item.options,
      quantity: item.quantity,
      price: linePrice(item),
      preliminary: linePreliminary(item),
      design: designLine(item.design, item.files),
      offer: isOfferId(item.productId),
    })),
  }) : undefined;

  const cartLead = (rows = lines): WhatsAppLeadClick => ({
    origin: "cart",
    productName: rows.map((item) => item.name).join(" + "),
    choices: rows.map((item) => `${item.name} — ${item.options} — الكمية ${item.quantity}`).join(" | "),
    quantity: rows.length === 1 ? rows[0].quantity : undefined,
    shownPrice: total > 0 ? due : null,
    governorate,
    coupon: discount?.code,
    preliminaryPrice: preliminary,
    lines: rows.map(lineOf),
    files: rows.flatMap((item, line) => (item.files ?? []).map(({ id }) => ({ id, line }))),
    customerName: customer.name,
    customerPhone: customer.phone,
    destination: [customer.governorate, customer.address].filter(Boolean).join(" — "),
    notes: [customer.notes, ...rows.map((item, index) =>
      item.design ? `تصميم ${index + 1}: ${designLine(item.design, item.files)}` : "")].filter(Boolean).join(" · "),
  });
  /** The button was already pressed: the file has to reach that same order. */
  async function changeFiles(key: string, files: DesignFile[]) {
    const { code } = whatNext;
    if (!(await edit((current) => current.map((entry) => entry.key === key ? { ...entry, files } : entry), true)) || !code) return;
    const rows = lines.map((entry) => entry.key === key ? { ...entry, files } : entry);
    if (await recordLateDesign({ ...cartLead(rows), code })) whatNext.designChanged(rows.some(comesLater));
    else { closeNext(); setError(LATE_FILE); }
  }

  return (
    <StoreFrame catalog={catalog}>
      <section className="cart-page" aria-labelledby="cart-title">
        <h1 id="cart-title">سلة الطلب</h1>
        <p className="muted">
          اجمع أكتر من منتج وابعت طلبك كله في رسالة واتساب واحدة.
          السعر النهائي وموعد التسليم بيتأكدوا على واتساب قبل التنفيذ.
        </p>
        {damaged > 0 && (
          <p className="notice" role="alert">
            {damaged === 1 ? "بند واحد محفوظ" : `${damaged} بنود محفوظة`} في السلة ماقدرناش نقراها، فممكن تحتاج تضيفها تاني. باقي السلة زي ما هي.
          </p>
        )}

        {items === null ? (
          <p className="muted" role="status">بنراجع سلّتك…</p>
        ) : !lines.length ? (
          <div className="panel stack cart-empty">
            <ShoppingBag size={36} aria-hidden="true" />
            <h2>السلّة فاضية</h2>
            <p className="muted">اختار منتج، ظبط اختياراته، ودوس «أضف إلى السلة».</p>
            <Link className="button" href="/products">اتفرج على المطبوعات</Link>
          </div>
        ) : (
          <div className="cart-layout">
            <div className="stack">
              {/* Said, not shown: each line and the total already show it, and a
                  row that comes and goes would move the whole list. */}
              <p className="sr-only" role="status">
                {checking ? "بنراجع الأسعار الحالية…" : ""}
              </p>
              {lines.map((item, index) => {
                const quote = quoteOf(item);
                const price = linePrice(item);
                const before = previous[item.key];
                const productTiers = tiers[item.productId];
                const canAdd = canStepCartTier(item, productTiers, 1);
                const canReduce = canStepCartTier(item, productTiers, -1) || (item.packs ?? 1) > 1;
                return (
                  <article key={item.key} className="panel cart-line" aria-label={item.name}>
                    <div className="cart-line-head">
                      <h2>{index + 1}. {item.name}</h2>
                      <strong className="cart-line-price" aria-busy={checking}>
                        {checking ? "…" : price !== null ? <bdi>{egp(price)}</bdi> : ""}
                      </strong>
                    </div>
                    {item.options && (isOfferId(item.productId)
                      ? item.options.split(" · ").map((part) => <p key={part} className="muted">{part}</p>)
                      : <p className="muted">{item.options}</p>)}
                    {item.design && <p className="muted">التصميم: {item.files?.length ? "مرفوع" : item.design}</p>}
                    {item.design === DESIGN_READY && catalog.requestsOpen && (
                      <DesignUpload files={item.files ?? []} product={item.name}
                        onChange={(files) => void changeFiles(item.key, files)} />
                    )}
                    {/* A line from a ready set, or an older cart: ask, never assume. */}
                    {!item.design && catalog.requestsOpen && (
                      <DesignQuestion value={undefined} onChange={(id) => void edit((current) => current.map((entry) => entry.key === item.key
                        ? { ...entry, design: DESIGN_STATES.find((state) => state.id === id)!.message } : entry))} />
                    )}
                    {checking && <p className="cart-line-note" aria-hidden="true">بنراجع السعر…</p>}
                    {price !== null && (
                      <p className="cart-line-note">
                        {linePreliminary(item) ? "مبدئي — يُأكد على واتساب" : "سعر معتمد"}
                      </p>
                    )}
                    {quote && price === null && <p className="cart-line-note">{emptyMessages[quote.status]}</p>}
                    {price !== null && before !== undefined && before !== price && (
                      <p className="notice" role="status">
                        السعر اتحدّث من <bdi>{egp(before)}</bdi> إلى <bdi>{egp(price)}</bdi>.
                      </p>
                    )}
                    <div className="cart-line-foot">
                      {/* An offer is one thing at one price: there is no smaller or larger one. */}
                      {isOfferId(item.productId) ? <strong className="cart-offer">عرض كامل</strong> : <span className="packs-control" role="group" aria-label={`كمية ${item.name}`}>
                        <button type="button" onClick={() => stepQuantity(item, -1)} disabled={!canReduce}
                          aria-label={`قلّل كمية ${item.name}`}>
                          <Minus size={18} aria-hidden="true" />
                        </button>
                        <strong><bdi>{item.quantity}</bdi> {countUnit(item.options)}</strong>
                        <button type="button" onClick={() => stepQuantity(item, 1)} disabled={!canAdd}
                          aria-label={`زوّد كمية ${item.name}`}>
                          <Plus size={18} aria-hidden="true" />
                        </button>
                      </span>}
                      <span className="cart-line-actions">
                        {/* Holds its place until the shop answers, or when it cannot. */}
                        {!quote && <span className="text-link cart-edit-place" aria-hidden="true"><Pencil size={18} /> عدّل</span>}
                        {quote?.slug && (
                          <Link className="text-link" href={`/products/${quote.slug}?edit=${encodeURIComponent(item.key)}`}
                            aria-label={`عدّل اختيارات ${item.name}`}>
                            <Pencil size={18} aria-hidden="true" /> عدّل
                          </Link>
                        )}
                        <button type="button" className="text-link cart-remove"
                          onClick={() => void edit((current) => current.filter((entry) => entry.key !== item.key))}
                          aria-label={`احذف ${item.name} من السلة`}>
                          <Trash2 size={18} aria-hidden="true" /> احذف
                        </button>
                      </span>
                    </div>
                  </article>
                );
              })}
              {/* Under the lines, so it never pushes them; it stays while asking again. */}
              {unverified && (
                <div className="notice stack" role="alert">
                  <p>تعذّر مراجعة الأسعار دلوقتي. طلبك محفوظ، وتقدر تجرّب تاني أو تبعته ونأكد السعر على واتساب.</p>
                  <button type="button" className="button secondary"
                    aria-disabled={adding || undefined}
                    onClick={() => { if (!adding) { setAnswer({ key: "", lines: request }); setAttempt((value) => value + 1); } }}>
                    {adding ? "بنراجع الأسعار…" : "راجع الأسعار تاني"}
                  </button>
                </div>
              )}
              <Link className="text-link" href="/products">+ ضيف منتج تاني</Link>
              {error && <p role="alert" className="error">{error}</p>}
            </div>

            <aside className="panel stack cart-summary" aria-label="بياناتك وإجمالي الطلب">
              <h2>بياناتك</h2>
              <p className="muted">اختيارية، بس بتخلّي الرسالة جاهزة والتأكيد أسرع.</p>
              <label className="field">الاسم
                <input autoComplete="name" maxLength={80} value={customer.name} onChange={setField("name")} />
              </label>
              <label className="field">رقم الموبايل
                <input type="tel" autoComplete="tel" inputMode="tel" dir="ltr" maxLength={15}
                  value={customer.phone} onChange={setField("phone")} placeholder="01xxxxxxxxx" />
                {phoneNote(customer.phone) && <small role="status">{phoneNote(customer.phone)}</small>}
              </label>
              <label className="field">المحافظة
                <select value={customer.governorate} onChange={setField("governorate")}>
                  <option value="">اختار المحافظة</option>
                  {GOVERNORATES.map((name) => <option key={name}>{name}</option>)}
                </select>
              </label>
              <label className="field">عنوان التسليم بالتفصيل
                <textarea rows={2} maxLength={300} value={customer.address} onChange={setField("address")}
                  placeholder="المدينة / الحي، الشارع، رقم العمارة، علامة مميزة" />
              </label>
              <label className="field">ملاحظات
                <textarea rows={2} maxLength={300} value={customer.notes} onChange={setField("notes")} />
              </label>

              {catalog.couponsOpen && total > 0 && (
                <details className="cart-coupon" open={couponOpen || Boolean(coupon)} onToggle={(event) => setCouponOpen(event.currentTarget.open)}>
                  <summary>عندك كود خصم؟</summary>
                  {discount ? (
                    <p role="status">كود <bdi dir="ltr">{discount.code}</bdi> شغّال، وخصمه في الإجمالي. <button type="button" className="text-link" ref={landFocus}
                      onClick={() => { moveFocus.current = true; setCoupon(""); setTyped(""); saveCoupon(""); }}>شيل الكود</button></p>
                  ) : (
                    <form className="cart-coupon-form" onSubmit={(event) => {
                      event.preventDefault();
                      moveFocus.current = true;
                      const code = typed.trim().toUpperCase();
                      setCoupon(code);
                      saveCoupon(code);
                      // The same code again asks again.
                      if (code === coupon) { setAnswer((known) => known && { ...known, key: "" }); setAttempt((value) => value + 1); }
                    }}>
                      <label className="field">الكود
                        <input ref={landFocus} dir="ltr" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={30} value={typed}
                          aria-invalid={Boolean(summary?.coupon?.problem) || undefined} aria-describedby="coupon-problem"
                          onChange={(event) => setTyped(event.target.value)} />
                      </label>
                      <button type="submit" className="button secondary" disabled={!typed.trim() || adding}>{coupon && adding ? "بنراجعه…" : "طبّق الكود"}</button>
                      <p id="coupon-problem" className="error" role="alert">{summary?.coupon?.problem ?? ""}</p>
                    </form>
                  )}
                </details>
              )}

              <div className="cart-total" aria-live="polite">
                <span>{lines.length === 1 ? "بند واحد" : lines.length === 2 ? "بندين" : `${lines.length} ${lines.length <= 10 ? "بنود" : "بند"}`}</span>
                {(discount || shipping) && total > 0 && (
                  <dl className="cart-parts">
                    <div><dt>المطبوعات</dt><dd><bdi>{egp(total)}</bdi></dd></div>
                    {discount && <div><dt>خصم كود <bdi dir="ltr">{discount.code}</bdi></dt><dd><bdi>{egpOff(discount.discount)}</bdi></dd></div>}
                    {shipping && <div><dt>شحن {shipping.name}</dt><dd>{Number(shipping.fee) > 0 ? <bdi>{egp(shipping.fee)}</bdi> : "مجاني"}</dd></div>}
                  </dl>
                )}
                <strong>
                  {checking || adding ? "بنراجع الإجمالي…" : total > 0
                    ? <>{preliminary ? "إجمالي مبدئي" : shipping ? "الإجمالي شامل الشحن" : "إجمالي الطباعة"}: <bdi>{egp(due)}</bdi></>
                    : "الإجمالي بيتأكد على واتساب"}
                </strong>
                {!checking && hasQuote && total > 0 && (
                  <small className="muted">من غير البنود اللي سعرها بيتأكد على واتساب.</small>
                )}
                {!checking && total > 0 && (
                  <small className="muted">{shipping ? "التأكيد النهائي على واتساب." : "إجمالي الطباعة قبل الشحن — التأكيد النهائي على واتساب."}</small>
                )}
                {!shipping && <small className="muted">الشحن يتم تأكيده حسب المحافظة والعنوان على واتساب.</small>}
              </div>

              {!orderUrl ? (
                <Link className="button" href="/contact">تواصل مع مطبعتي</Link>
              ) : checking || adding ? (
                <button type="button" className="button whatsapp cart-order" disabled>
                  <WhatsAppIcon size={22} /> أكد على واتساب
                </button>
              ) : (
                <WhatsAppLeadLink className="button whatsapp cart-order" href={orderUrl}
                  onClick={(code) => { rememberOrder(lines); whatNext.opened(code, lines.some(comesLater)); }}
                  lead={cartLead}>
                  <WhatsAppIcon size={22} /> أكد على واتساب
                  {/* A preliminary or partial total never sits on the
                      confirm button; the labelled total is above it. */}
                  {total > 0 && !preliminary && !hasQuote && <span aria-hidden="true">· {egp(due)}</span>}
                </WhatsAppLeadLink>
              )}
              <p className="order-promise"><ShieldCheck size={20} aria-hidden="true" /> <span>بنراجع ملفك، ومش بنطبع غير لما تعتمد.</span></p>
              {whatNext.panel}
              <small className="muted">
                الرسالة هتتفتح في واتساب وانت اللي بتبعتها. السلة هتفضل محفوظة لحد ما تمسحها،
                والطلب بيتأكد لما نرد عليك. <Link className="text-link" href="/policies#pay">إزاي هتدفع وهتستلم؟</Link>
              </small>
            </aside>
          </div>
        )}
        <RecentOrders />
      </section>
    </StoreFrame>
  );
}
