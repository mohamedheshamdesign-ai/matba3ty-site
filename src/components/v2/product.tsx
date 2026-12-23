"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ClipboardList, Clock3, FileCheck, ShoppingBag } from "lucide-react";
import type { PublicCatalog } from "@/lib/pricing";
import { description, saleModeLabel, startingPriceInfo, type Listing } from "@/lib/discovery";
import { categoryPath } from "@/lib/categories";
import { egp, uploadFile } from "@/lib/client";
import { quoteLink } from "@/lib/quote-handoff";
import { whatsappProductUrl, DESIGN_PLACEHOLDER } from "@/lib/whatsapp-order";
import { recordWhatsAppClick } from "@/lib/record-whatsapp";
import { storedAttributionRef, withAttributionRef } from "@/lib/attribution";
import { turnaroundFor, turnaroundLabel } from "@/lib/turnaround";
import { isPrelaunch } from "@/lib/prelaunch";
import { debugEvent } from "@/lib/staging";
import { trackConversion } from "@/lib/analytics-events";
import {
  choiceLabels, defaultSelections, deriveLineFields, firstLine,
  normalizeSelections, resolvedChoices, saleModeOf, selectionDelta,
  type ChoiceLine, type CustomerChoiceGroup, type SelectedChoice,
} from "../options";
import { CustomerChoices, DesignQuestion, DESIGN_STATES, type DesignStateId } from "./choices";
import { isolateRanges, ProductPhotos, RelatedProducts, StoreFrame, WhatsAppIcon } from "./storefront";
import { updateCart } from "./cart";
import { ArtworkCheck } from "../artwork-check";
import { ProductDetailsSection } from "../product-details";

// Product configurator v2. Pricing authority is unchanged: instant display
// uses the same combination + delta formula as before and the server
// /api/v1/quote revalidates (priceLine). Every WhatsApp entry point here
// (primary, sticky bar, escape link) records the full lead first.

type PublicQuote = {
  price: string | null;
  unitPrice: string | null;
  options: string;
  quantity?: number;
  priceState?: "quote" | "confirmed";
};

function quoteHrefFor(line: ChoiceLine): string {
  const href = quoteLink(line);
  const picks = line.selectedChoices ?? [];
  if (!picks.length || href.includes("choice=")) return href;
  const extra = picks
    .map((pick) => `choice=${encodeURIComponent(`${pick.groupId}:${pick.valueId}`)}`)
    .join("&");
  return `${href}${href.includes("?") ? "&" : "?"}${extra}`;
}

function whatsappHref(catalog: PublicCatalog, text: string): string | undefined {
  return catalog.settings.whatsapp
    ? `https://wa.me/${catalog.settings.whatsapp}?text=${encodeURIComponent(text)}`
    : undefined;
}

/** Ready WhatsApp order carrying the customer's actual design answer
 * (the shared message builder asks the question generically; here the
 * customer already answered it in the configurator). */
function productOrderUrl(
  catalog: PublicCatalog,
  order: Parameters<typeof whatsappProductUrl>[1],
  design: DesignStateId,
): string | undefined {
  if (!catalog.settings.whatsapp) return undefined;
  const url = new URL(whatsappProductUrl(catalog.settings.whatsapp, order));
  const answer = DESIGN_STATES.find((state) => state.id === design)?.message ?? "";
  const text = (url.searchParams.get("text") ?? "").replace(
    DESIGN_PLACEHOLDER,
    `التصميم: ${answer}.`,
  );
  url.searchParams.set("text", text);
  return url.toString();
}

function designNote(design: DesignStateId, note: string): string {
  const answer = DESIGN_STATES.find((state) => state.id === design)?.message ?? "";
  return [note.trim(), `التصميم: ${answer}`].filter(Boolean).join(" · ");
}

/** Mobile sticky order bar: live total + the one next step. Appears only
 * when the price panel is out of view, so WhatsApp never competes with
 * itself (and the floating button hides while it is visible). */
function StickyOrderBar({ priceText, unitText, href, hrefLabel, external, onOrderClick, panelRef }: {
  priceText: string;
  unitText?: string;
  href: string;
  hrefLabel: string;
  external?: boolean;
  onOrderClick?: () => void;
  panelRef: React.RefObject<HTMLElement | null>;
}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { threshold: 0 },
    );
    observer.observe(panel);
    return () => observer.disconnect();
  }, [panelRef]);
  return (
    <div className={`sticky-order-bar${visible ? " visible" : ""}`} role="region" aria-label="ملخص الطلب" aria-hidden={!visible} {...(!visible ? { inert: true } as Record<string, unknown> : {})}>
      <span className="sticky-price">
        <strong aria-live="polite"><bdi>{priceText}</bdi></strong>
        {unitText && <small>{unitText}</small>}
      </span>
      {external ? (
        <a className="button" href={href} target="_blank" rel="noreferrer" onClick={onOrderClick}>
          <WhatsAppIcon size={20} /> {hrefLabel}
        </a>
      ) : (
        <Link className="button" href={href}>{hrefLabel}</Link>
      )}
    </div>
  );
}

/** Quantity ladder with the real price, per-piece price and computed
 * saving for each rung (from the same combination table the server
 * prices from — never a marketing number). */
function QuantityTable({
  group, picks, priceFor, onPick, step,
}: {
  group: CustomerChoiceGroup;
  picks: SelectedChoice[];
  priceFor: (valueId: string) => number | null;
  onPick: (valueId: string) => void;
  step: number;
}) {
  const current = picks.find((pick) => pick.groupId === group.groupId)?.valueId;
  const rows = group.values
    .filter((value) => value.quantity)
    .map((value) => {
      const price = priceFor(value.id);
      return { value, price, unit: price !== null ? price / value.quantity! : null };
    });
  const baseUnit = rows.find((row) => row.unit !== null)?.unit ?? null;
  if (!rows.length) return null;
  return (
    <fieldset className="choice-group">
      <legend>
        <span className="choice-step" aria-hidden="true">{step}</span>
        {group.name}
      </legend>
      {group.description && <p className="choice-description">{group.description}</p>}
      <div className="quantity-table">
        <table>
          <thead>
            <tr><th>الكمية</th><th>الإجمالي</th><th>سعر القطعة</th></tr>
          </thead>
          <tbody>
            {rows.map(({ value, price, unit }) => {
              const saving = baseUnit && unit !== null && unit < baseUnit
                ? Math.round((1 - unit / baseUnit) * 100)
                : 0;
              const selected = value.id === current;
              return (
                <tr key={value.id} className={selected ? "selected" : ""}
                  aria-selected={selected} onClick={() => onPick(value.id)}>
                  <td>
                    <button type="button" aria-pressed={selected}
                      aria-label={`اختيار كمية ${value.label}`}
                      onClick={(event) => { event.stopPropagation(); onPick(value.id); }}>
                      {selected ? "✓ " : ""}{value.label}
                    </button>
                  </td>
                  <td>{price !== null ? <bdi>{egp(price)}</bdi> : "يُأكد على واتساب"}</td>
                  <td>
                    {unit !== null ? <><bdi>{egp(unit)}</bdi> للقطعة</> : "—"}
                    {saving > 0 && <span className="save"> · وفّر <bdi dir="ltr">{saving}%</bdi> في سعر القطعة</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </fieldset>
  );
}

function combinationPriceFor(
  product: { combinationPrices?: { selections: SelectedChoice[]; price: string }[]; priceMatrixGroupIds?: string[] },
  groups: CustomerChoiceGroup[],
  picks: SelectedChoice[],
): number | null {
  const matrixIds = new Set(product.priceMatrixGroupIds ?? []);
  const key = (list: SelectedChoice[]) =>
    list.map((sel) => `${sel.groupId}:${sel.valueId}`).sort().join("|");
  const combination = (product.combinationPrices ?? []).find(
    (entry) => key(entry.selections) === key(picks.filter((pick) => matrixIds.has(pick.groupId))),
  );
  const outsideDelta = selectionDelta(
    groups.filter((group) => !matrixIds.has(group.groupId)),
    picks,
  );
  return combination?.price && Number(combination.price) > 0 && outsideDelta !== null
    ? Number(combination.price) + outsideDelta
    : null;
}

export function ProductBuilder({
  catalog, product, quantity,
}: {
  catalog: PublicCatalog;
  product: PublicCatalog["products"][number];
  quantity?: number;
}) {
  const groups = resolvedChoices(product);
  const hasChoices = groups.length > 0;
  const quoteMode = saleModeOf(product) === "quote";
  const [line, setLine] = useState<ChoiceLine>(() => {
    const initial = firstLine(product);
    return quantity ? { ...initial, quantity } : initial;
  });
  const [quote, setQuote] = useState<PublicQuote | null>(null);
  const [updating, setUpdating] = useState(!quoteMode);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState("");
  const [uploadId, setUploadId] = useState<string>();
  const [file, setFile] = useState<File>();
  const [failedFile, setFailedFile] = useState<File>();
  const [invalidDrop, setInvalidDrop] = useState(false);
  const [priceError, setPriceError] = useState("");
  const [qtyNotice, setQtyNotice] = useState("");
  const [note, setNote] = useState("");
  const [design, setDesign] = useState<DesignStateId>("ready");
  const [percent, setPercent] = useState(0);
  const [added, setAdded] = useState(false);
  // Optional quick-order customer details: never block the WhatsApp button,
  // but when filled they travel in the message and the recorded lead.
  const [customer, setCustomer] = useState({ name: "", phone: "", governorate: "", address: "" });
  const panelRef = useRef<HTMLElement | null>(null);
  const size = catalog.sizes.find((s) => s.id === line.sizeId);
  const category = catalog.categories.find((c) => c.id === product.categoryId);
  const turnaround = turnaroundFor(product, category);

  // The product page is ISR-cached, so a ?qty= deep link is applied here
  // after mount instead of forcing the whole page dynamic per request.
  useEffect(() => {
    if (quantity !== undefined || product.listed) return;
    const raw = new URLSearchParams(window.location.search).get("qty");
    if (!raw) return;
    const wanted = /^\d+$/.test(raw) ? Number(raw) : NaN;
    const timer = window.setTimeout(() => {
      if (product.quantities.includes(wanted)) {
        setLine((current) =>
          current.quantity === wanted ? current : { ...current, quantity: wanted },
        );
      } else {
        setQtyNotice("الكمية المطلوبة مش متاحة. راجع الكمية قبل الطلب.");
      }
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const picks = normalizeSelections(groups, line.selectedChoices);
  const delta = selectionDelta(groups, line.selectedChoices);
  const unpriced = delta === null;
  const pack = product.packs?.find((item) => item.id === line.packId);
  const packPrice =
    pack && "price" in pack && pack.price !== null && pack.price !== undefined && pack.price !== ""
      ? Number(pack.price)
      : null;
  const localPrice =
    !quoteMode && product.listed && packPrice !== null && Number.isFinite(packPrice) && delta !== null
      ? packPrice * Math.max(1, line.quantity) + delta
      : null;
  const serverPrice =
    quote && quote.price !== null && quote.priceState !== "quote" ? Number(quote.price) : null;
  const priceOnWhatsApp =
    quoteMode || unpriced || quote?.priceState === "quote" || (quote !== null && quote.price === null);
  const displayPrice = priceOnWhatsApp ? null : localPrice ?? serverPrice;
  const optionsText = quote?.options || choiceLabels(groups, line.selectedChoices).join(" · ");
  const quantityGroup = groups.find((group) => group.values.some((value) => value.quantity));

  function change(next: ChoiceLine) {
    const before = selectionDelta(groups, line.selectedChoices);
    const after = selectionDelta(groups, next.selectedChoices);
    if (
      !quoteMode && before !== null && after !== null && after !== before &&
      quote && quote.price !== null && quote.priceState !== "quote"
    ) {
      const adjusted = Number(quote.price) + (after - before);
      setQuote({
        ...quote,
        price: String(adjusted),
        unitPrice: next.quantity ? String(adjusted / next.quantity) : quote.unitPrice,
        options: hasChoices ? choiceLabels(groups, next.selectedChoices).join(" · ") : quote.options,
      });
    }
    setLine(next);
    setAdded(false);
    setPriceError("");
    if (!quoteMode) setUpdating(true);
  }
  function pickChoices(selectedChoices: SelectedChoice[]) {
    change({ ...line, ...deriveLineFields(groups, selectedChoices), selectedChoices });
  }
  function calculate() {
    setPriceError("");
    setUpdating(true);
    setRefresh((previous) => previous + 1);
  }
  useEffect(() => {
    if (quoteMode) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/v1/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(line),
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        if (!controller.signal.aborted) {
          setQuote(result);
          setUpdating(false);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setQuote(null);
          setUpdating(false);
          setPriceError(
            error instanceof TypeError
              ? "تعذّر الاتصال. جرّب تاني."
              : (error as Error).message,
          );
        }
      }
    }, 150);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [line, refresh, quoteMode]);

  async function upload(file?: File) {
    if (!file || busy) return;
    setInvalidDrop(false);
    setFailedFile(undefined);
    setBusy(true);
    setError("");
    try {
      setAdded(false);
      setPercent(0);
      const result = await uploadFile(file, "design", setPercent);
      setUploadId(result.id);
      setFile(file);
      setFileName(result.name);
    } catch (error) {
      setFailedFile(file);
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const sourceRef = typeof window !== "undefined" ? storedAttributionRef() : undefined;
  const escapeWhatsApp = whatsappHref(
    catalog,
    withAttributionRef(
      `أهلًا مطبعتي، عايز ${product.name} بمواصفات مختلفة عن الاختيارات المعروضة.`,
      sourceRef,
    ),
  );
  const orderWhatsApp = !quoteMode
    ? productOrderUrl(catalog, {
        productName: product.name,
        options: optionsText,
        quantity: line.quantity,
        price: displayPrice,
        preliminary: !catalog.settings.pricesVerified,
        sourceRef,
        customer,
      }, design)
    : undefined;
  const recordOrder = () => recordWhatsAppClick({
    origin: "product", productId: product.id, productName: product.name,
    choices: optionsText, quantity: line.quantity, shownPrice: displayPrice,
    preliminaryPrice: !catalog.settings.pricesVerified, notes: designNote(design, note),
    customerName: customer.name, customerPhone: customer.phone,
    destination: [customer.governorate, customer.address].filter(Boolean).join(" — "),
  });
  // WhatsApp cart: adding never waits for a design upload or shipping
  // setup — the design answer travels with the line instead.
  const canAdd =
    !quoteMode && !priceOnWhatsApp && serverPrice !== null && !updating;
  const handleAddToCart = async () => {
    setBusy(true);
    try {
      await updateCart(current => {
        if (current.length >= 20) throw new RangeError();
        return [...current, {
          ...line,
          selectedChoices: hasChoices
            ? normalizeSelections(groups, line.selectedChoices)
            : line.selectedChoices,
          uploadId, artworkNote: note, key: crypto.randomUUID(),
          name: product.name, fileName,
          options: quote!.options || optionsText,
          price: quote!.price!,
          packs: 1,
          baseQuantity: line.quantity,
          basePrice: quote!.price!,
          design: DESIGN_STATES.find((state) => state.id === design)?.message ?? "",
          priceState: quote!.priceState ?? "confirmed",
        }];
      });
    } catch (error) {
      if (error instanceof RangeError) return setError("السلة فيها ٢٠ بند. راجع السلة الأول.");
      setError("تعذّر حفظ السلة. اسمح بالتخزين في المتصفح أو وفّر مساحة، وجرّب إضافة المنتج تاني.");
      return;
    } finally {
      setBusy(false);
    }
    setError("");
    setAdded(true);
    debugEvent("add_to_cart");
    trackConversion("add_to_cart", { product_id: product.id, product_name: product.name });
    setFile(undefined);
    setNote("");
    setUploadId(undefined);
    setFileName("");
  };
  const choiceStepCount = groups.filter(
    (group) => !group.values.some((value) => value.quantity),
  ).length + (quantityGroup ? 1 : 0);

  return (
    <StoreFrame catalog={catalog} hideFloating activeCategory={product.categoryId}>
      <StickyOrderBar
        panelRef={panelRef}
        priceText={priceOnWhatsApp
          ? quoteMode ? "السعر يُأكد على واتساب" : "سعر التركيبة على واتساب"
          : displayPrice !== null ? egp(displayPrice) : "جاري الحساب…"}
        unitText={displayPrice !== null && line.quantity > 1
          ? `${egp(displayPrice / line.quantity)} للقطعة · ${line.quantity} قطعة`
          : `${line.quantity} قطعة`}
        href={orderWhatsApp ?? (quoteMode ? quoteHrefFor(line) : "#order-form")}
        hrefLabel={orderWhatsApp ? "أكد على واتساب" : quoteMode ? "طلب عرض سعر" : "كمّل الطلب"}
        external={!!orderWhatsApp}
        onOrderClick={recordOrder}
      />
      <nav className="breadcrumb" aria-label="مسار التنقل">
        <Link href="/">الرئيسية</Link> <span aria-hidden="true">/</span>{" "}
        <Link href="/products">المطبوعات</Link>
        {category && (
          <> <span aria-hidden="true">/</span> <Link href={categoryPath(category.id)}>{category.name}</Link></>
        )}{" "}
        <span aria-hidden="true">/</span> <span aria-current="page">{product.name}</span>
        {product.englishName && product.englishDescription && (
          <> · <Link lang="en" dir="ltr" href={`/en/products/${product.slug}`}>English</Link></>
        )}
      </nav>
      {qtyNotice && <p className="notice" role="status" style={{ marginTop: 16 }}>{qtyNotice}</p>}
      <div className="product-layout">
        <div className="product-media">
          <ProductPhotos product={product} />
        </div>
        <div className="config" id="order-form">
          <div className="config-head">
            <span className="eyebrow">{saleModeLabel(product)}</span>
            <h1 className="page-title">{product.name}</h1>
            {description(product, catalog) && <p className="lead">{description(product, catalog)}</p>}
            <p className="config-meta">
              <span><Clock3 size={17} aria-hidden="true" /> {isolateRanges(turnaroundLabel(turnaround))}</span>
              <span>الطلب والتأكيد على واتساب</span>
            </p>
          </div>

          {hasChoices && (
            <CustomerChoices
              groups={groups}
              selected={line.selectedChoices}
              onChange={pickChoices}
              numbered
              hideQuantityGroup={Boolean(quantityGroup)}
            />
          )}
          {quantityGroup && (
            <QuantityTable
              group={quantityGroup}
              picks={picks}
              step={choiceStepCount}
              priceFor={(valueId) => combinationPriceFor(
                product, groups,
                picks.map((pick) => pick.groupId === quantityGroup.groupId ? { ...pick, valueId } : pick),
              )}
              onPick={(valueId) => pickChoices(
                picks.map((pick) => pick.groupId === quantityGroup.groupId ? { ...pick, valueId } : pick),
              )}
            />
          )}

          {product.listed && (
            <label className="field">
              اختار الباقة
              <select value={line.packId} onChange={(e) => change({ ...line, packId: e.target.value })}>
                {product.packs.map((p) => (
                  <option value={p.id} key={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
          )}
          {!product.listed && !hasChoices && (
            <>
              <div className="grid two">
                {(
                  [
                    ["sizeId", "المقاس", catalog.sizes.filter((item) => product.sizeIds.includes(item.id))],
                    ["paperId", "الخامة", catalog.papers.filter((item) => product.paperIds.includes(item.id))],
                  ] as const
                ).map(([key, label, items]) => (
                  <label className="field" key={key}>
                    {label}
                    <select value={line[key]} onChange={(event) => change({ ...line, [key]: event.target.value })}>
                      {items.map((item) => (
                        <option value={item.id} key={item.id}>
                          {item.name}{"gsm" in item ? ` · ${item.gsm} جم/م²` : ""}
                        </option>
                      ))}
                    </select>
                    {key === "paperId" && <small>الجرام وزن المتر المربع، مش سُمك الورق.</small>}
                  </label>
                ))}
                <label className="field">
                  الطباعة
                  <select
                    value={line.sides}
                    onChange={(event) => change({ ...line, sides: Number(event.target.value) as 1 | 2 })}
                  >
                    {product.sides.map((value) => (
                      <option value={value} key={value}>{value === 2 ? "وش وضهر" : "وش واحد"}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  الكمية
                  <select value={line.quantity} onChange={(event) => change({ ...line, quantity: Number(event.target.value) })}>
                    {product.quantities.map((value) => (
                      <option key={value} value={value}>{value} قطعة</option>
                    ))}
                  </select>
                </label>
              </div>
              {product.finishingIds.length > 0 && (
                <fieldset className="choice-group">
                  <legend>اللمسة الأخيرة</legend>
                  <div className="choice-options">
                    {catalog.finishing
                      .filter((item) => product.finishingIds.includes(item.id))
                      .map((item) => {
                        const checked = line.finishingIds.includes(item.id);
                        return (
                          <label key={item.id} className={`choice-option${checked ? " selected" : ""}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(event) => change({
                                ...line,
                                finishingIds: event.target.checked
                                  ? [...line.finishingIds, item.id]
                                  : line.finishingIds.filter((value) => value !== item.id),
                              })}
                            />
                            <span className="choice-label">{item.name}</span>
                          </label>
                        );
                      })}
                  </div>
                </fieldset>
              )}
            </>
          )}
          {!hasChoices && (product.colors?.length || product.turnaround?.length) ? (
            <div className="grid two">
              {([["ink", "الألوان", product.colors], ["turnaround", "مدة التجهيز", product.turnaround]] as const).map(
                ([key, label, choices]) =>
                  choices?.length === 1 ? (
                    <p key={key} className="field"><span>{label}</span><strong>{choices[0]}</strong></p>
                  ) : choices?.length ? (
                    <label key={key} className="field">
                      {label}
                      <select value={line[key]} onChange={(e) => change({ ...line, [key]: e.target.value })}>
                        {choices.map((x) => <option key={x}>{x}</option>)}
                      </select>
                    </label>
                  ) : null,
              )}
            </div>
          ) : null}

          <DesignQuestion value={design} onChange={setDesign} step={choiceStepCount + 1} />

          <section className="price-panel" ref={panelRef} aria-label="ملخص السعر والطلب">
            <div aria-live="polite" aria-atomic="true" className="stack" style={{ gap: 8 }}>
              {optionsText && <p className="price-summary-line">{optionsText}</p>}
              {priceOnWhatsApp ? (
                <>
                  <div className="price-row">
                    <strong>{quoteMode ? "طلب عرض سعر" : "سعر التركيبة دي على واتساب"}</strong>
                    <bdi className="price">يُأكد على واتساب</bdi>
                  </div>
                  <p className="muted">
                    {quoteMode
                      ? "اختار اللي يناسبك وابعت طلب عرض سعر، وهنأكد السعر والتنفيذ معاك على واتساب."
                      : "التركيبة دي سعرها لسه ما اتعتمدش — ابعتها على واتساب وهنأكد سعرها، أو اختار تركيبة تانية."}
                  </p>
                </>
              ) : displayPrice !== null ? (
                <>
                  <div className="price-row">
                    <strong>{isPrelaunch() ? `التقدير · ${line.quantity} قطعة` : product.listed ? "إجمالي الباقة" : `إجمالي ${line.quantity} قطعة`}</strong>
                    <bdi className="price">{egp(displayPrice)}</bdi>
                  </div>
                  <p className="price-per-piece">
                    {line.quantity > 1 && <><bdi>{egp(displayPrice / line.quantity)}</bdi> للقطعة · </>}
                    الشحن يُتفق عليه على واتساب حسب المحافظة
                  </p>
                  {updating && <p className="muted" role="status">جاري تحديث السعر…</p>}
                </>
              ) : (
                <p>{priceError || "جاري حساب السعر…"}</p>
              )}
            </div>
            {priceError && !priceOnWhatsApp && (
              <button className="button secondary" onClick={calculate}>إعادة حساب السعر</button>
            )}
            {quoteMode ? (
              <Link className="button" href={quoteHrefFor(line)}>
                <ClipboardList size={20} aria-hidden="true" /> طلب عرض سعر
              </Link>
            ) : orderWhatsApp ? (
              <a className="button" href={orderWhatsApp} target="_blank" rel="noreferrer" onClick={recordOrder}>
                <WhatsAppIcon size={22} /> أكد على واتساب
                {displayPrice !== null && <span aria-hidden="true">· {egp(displayPrice)}</span>}
              </a>
            ) : (
              <Link className="button" href="/contact">تواصل مع مطبعتي</Link>
            )}
            {!quoteMode && catalog.cartOpen && !priceOnWhatsApp && (
              <button className={`button secondary${added ? " add-to-cart-added" : ""}`} disabled={busy || added || !canAdd}
                onClick={handleAddToCart}>
                <ShoppingBag size={20} aria-hidden="true" /> {added ? "اتضاف إلى السلة" : "أضف إلى السلة"}
              </button>
            )}
            <small>
              هنبعت رسالة جاهزة فيها المنتج واختياراتك والكمية والسعر الظاهر،
              والتأكيد النهائي على واتساب قبل التنفيذ. مفيش دفع أونلاين أو دفع عند الاستلام.
            </small>
            {!quoteMode && (
              <details className="customer-details">
                <summary>ضيف اسمك وعنوان التسليم (اختياري — يسرّع التأكيد)</summary>
                <div className="stack" style={{ marginTop: 12 }}>
                  <label className="field">الاسم
                    <input autoComplete="name" maxLength={80} value={customer.name}
                      onChange={(e) => setCustomer({ ...customer, name: e.target.value })} />
                  </label>
                  <label className="field">رقم الموبايل
                    <input autoComplete="tel" inputMode="tel" dir="ltr" maxLength={15} value={customer.phone}
                      onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} />
                  </label>
                  <label className="field">المحافظة
                    <input maxLength={40} value={customer.governorate}
                      onChange={(e) => setCustomer({ ...customer, governorate: e.target.value })} />
                  </label>
                  <label className="field">عنوان التسليم بالتفصيل
                    <textarea rows={2} maxLength={300} value={customer.address}
                      onChange={(e) => setCustomer({ ...customer, address: e.target.value })}
                      placeholder="المدينة / الحي، الشارع، علامة مميزة" />
                  </label>
                </div>
              </details>
            )}
            {(hasChoices || quoteMode) && escapeWhatsApp && (
              <small>
                عايز مواصفات مختلفة؟{" "}
                <a className="text-link" href={escapeWhatsApp} target="_blank" rel="noreferrer" onClick={recordOrder}>
                  كلمنا واتساب
                </a>{" "}
                وهنظبطهالك.
              </small>
            )}
          </section>

          {!quoteMode && catalog.cartOpen && (
            <section className="panel stack" aria-label="إضافة للسلة">
              <h2 style={{ fontSize: 19 }}>عايز تطلب أكتر من منتج مع بعض؟</h2>
              <p className="muted">
                ضيف المنتج للسلة وكمّل تسوّق، أو أكد على واتساب على طول من الزرار اللي فوق. رفع التصميم اختياري دلوقتي.
                بنراجع الملف قبل الطباعة — <Link href="/guide" className="text-link">إرشادات تجهيز الملف ↖</Link>
              </p>
              <label
                className="upload-box"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (busy) return;
                  if (e.dataTransfer.files.length !== 1) {
                    setFailedFile(undefined);
                    setInvalidDrop(true);
                    setError("اختار ملف واحد للبند. للوجهين اجمع الصفحتين في PDF واحد.");
                  } else void upload(e.dataTransfer.files[0]);
                }}
              >
                {fileName ? "استبدال التصميم" : "ارفع تصميمك (اختياري)"}
                {size && !hasChoices && (
                  <small>
                    مقاس القص <bdi dir="ltr">{size.width} × {size.height}</bdi> مم · سيب ٣ مم زيادة من كل ناحية.
                    {line.sides === 2 && " اجمع الوجهين في ملف واحد."}
                  </small>
                )}
                <input
                  className="picker-input"
                  type="file"
                  accept=".pdf,.ai,.psd,.png,.jpg,.jpeg"
                  disabled={busy}
                  onChange={(event) => {
                    upload(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
                <span className="picker-action">{fileName ? "اختار ملف بديل" : "اختار ملف"}</span>
                {busy && <progress aria-label="تقدم رفع التصميم" max={100} value={percent}>{percent}%</progress>}
                <small>
                  {fileName
                    ? <>تم الرفع · <bdi>{fileName}</bdi> · في انتظار المراجعة</>
                    : "PDF / AI / PSD / PNG / JPG — بحد أقصى ٢٠ ميجا"}
                </small>
              </label>
              {fileName && file && /\.pdf$/i.test(file.name) && (
                <ArtworkCheck key={uploadId} file={file} size={size} sides={line.sides} />
              )}
              {fileName && !failedFile && !invalidDrop && (
                <button disabled={busy} className="text-link"
                  onClick={() => { setFile(undefined); setFileName(""); setUploadId(undefined); }}>
                  إزالة الملف
                </button>
              )}
              {(failedFile || invalidDrop) && (
                <div className="stack notice">
                  <p role="alert">
                    {failedFile && <><bdi>{failedFile.name}</bdi> · </>}
                    {error}
                  </p>
                  {fileName && (
                    <button className="button" onClick={() => { setFailedFile(undefined); setInvalidDrop(false); setError(""); }}>
                      استخدم الملف السابق <bdi>{fileName}</bdi>
                    </button>
                  )}
                  {failedFile && (
                    <button className="button secondary" onClick={() => upload(failedFile)}>
                      إعادة محاولة الرفع
                    </button>
                  )}
                </div>
              )}
              <label className="field">
                ملاحظات على التصميم (اختياري)
                <textarea maxLength={500} rows={2} disabled={busy} value={note}
                  onChange={(e) => setNote(e.target.value)} />
              </label>
              {error && !failedFile && !invalidDrop && <p role="alert" className="error">{error}</p>}
              {priceOnWhatsApp ? (
                <>
                  <button className="button secondary" disabled>سعر التركيبة لسه بيتظبط</button>
                  <small className="muted">اختار تركيبة تانية أو كلمنا واتساب، والمنتج مش هيتضاف للسلة بسعر صفر.</small>
                </>
              ) : (
                <button
                  className="button secondary"
                  disabled={busy || !!failedFile || invalidDrop || added || !canAdd}
                  onClick={handleAddToCart}
                >
                  أضف إلى السلة
                  {displayPrice !== null && <span aria-hidden="true"> · {egp(displayPrice)}{isPrelaunch() ? " (تقديري)" : ""}</span>}
                  <ShoppingBag size={19} aria-hidden="true" />
                </button>
              )}
              {!catalog.shipping.length && <p className="notice">الشحن يُتفق عليه على واتساب.</p>}
              {added && (
                <p role="status" className="notice">
                  اتضاف للسلة. <Link className="text-link" href="/cart">كمّل الطلب ↖</Link>
                </p>
              )}
              <p className="muted" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <FileCheck size={18} aria-hidden="true" /> بنراجع الملف قبل الطباعة.
              </p>
            </section>
          )}
        </div>
      </div>
      <ProductDetailsSection product={product} />
      <RelatedProducts catalog={catalog} product={product} />
    </StoreFrame>
  );
}

/** Quote-mode (or checkout-closed detailed) product body: assigned choices
 * + quantity carried into /quote, with an equal WhatsApp alternative.
 * The starting price stays in its own labelled box — it is never presented
 * as the price of the customer's current selection. */
export function InquiryBuilder({
  catalog, product, note,
}: {
  catalog: PublicCatalog;
  product: Listing;
  note?: string;
}) {
  const groups = resolvedChoices(product);
  const quantities = (product as { quantities?: unknown }).quantities;
  const quantityOptions = Array.isArray(quantities)
    ? quantities.filter((value): value is number => typeof value === "number" && value > 0)
    : [];
  const packs = (product as { packs?: { id: string; name: string }[] }).packs ?? [];
  const openingInfo = startingPriceInfo(product);
  const [selected, setSelected] = useState<SelectedChoice[]>(() =>
    openingInfo?.selections?.length
      ? normalizeSelections(groups, [
          ...defaultSelections(groups).filter(
            (pick) => !openingInfo.selections!.some((sel) => sel.groupId === pick.groupId),
          ),
          ...openingInfo.selections,
        ])
      : defaultSelections(groups));
  const [quantity, setQuantity] = useState(openingInfo?.quantity ?? quantityOptions[0] ?? 1);
  const [packId, setPackId] = useState(packs[0]?.id ?? "");
  const [design, setDesign] = useState<DesignStateId>("ready");
  const panelRef = useRef<HTMLElement | null>(null);
  const picks = normalizeSelections(groups, selected);
  const choiceQuantity = picks
    .map((pick) => groups.find((g) => g.groupId === pick.groupId)?.values.find((v) => v.id === pick.valueId)?.quantity)
    .find((value) => value);
  const query = new URLSearchParams({ product: product.id, qty: String(choiceQuantity ?? quantity) });
  if (packId) query.set("pack", packId);
  for (const pick of picks) query.append("choice", `${pick.groupId}:${pick.valueId}`);
  const detailed = saleModeOf(product) === "detailed";
  const combinationPrice = detailed ? combinationPriceFor(product, groups, picks) : null;
  const packName = packs.find((pack) => pack.id === packId)?.name;
  const orderQuantity = choiceQuantity ?? quantity;
  const sourceRef = typeof window !== "undefined" ? storedAttributionRef() : undefined;
  const optionsText = choiceLabels(groups, picks).join(" · ");
  const orderWhatsApp = productOrderUrl(catalog, {
    productName: product.name,
    options: optionsText,
    quantity: packs.length ? undefined : orderQuantity,
    quantityLabel: packs.length ? packName : undefined,
    price: detailed ? combinationPrice : null,
    preliminary: !catalog.settings.pricesVerified,
    sourceRef,
  }, design);
  const escapeWhatsApp = whatsappHref(
    catalog,
    withAttributionRef(
      `أهلًا مطبعتي، عايز ${product.name} بمواصفات مختلفة عن الاختيارات المعروضة.`,
      sourceRef,
    ),
  );
  const startInfo = startingPriceInfo(product);
  const category = catalog.categories.find((c) => c.id === product.categoryId);
  const turnaround = turnaroundFor(product, category);
  const quantityGroup = groups.find((group) => group.values.some((value) => value.quantity));
  const choiceStepCount = groups.filter(
    (group) => !group.values.some((value) => value.quantity),
  ).length + (quantityGroup ? 1 : 0);
  const recordOrder = () => recordWhatsAppClick({
    origin: "product", productId: product.id, productName: product.name,
    choices: optionsText, quantity: orderQuantity,
    shownPrice: detailed ? combinationPrice : startInfo?.price ?? null,
    preliminaryPrice: !catalog.settings.pricesVerified,
    notes: designNote(design, ""),
  });
  const [added, setAdded] = useState(false);
  const [addError, setAddError] = useState("");
  const canAddToCart = detailed && catalog.cartOpen && combinationPrice !== null;
  const handleAddToCart = async () => {
    if (combinationPrice === null) return;
    try {
      await updateCart(current => {
        if (current.length >= 20) throw new RangeError();
        return [...current, {
          productId: product.id, sizeId: "pack", paperId: "pack",
          sides: deriveLineFields(groups, picks).sides ?? 1,
          quantity: orderQuantity, finishingIds: [],
          selectedChoices: picks,
          key: crypto.randomUUID(), name: product.name, fileName: "",
          options: optionsText, price: String(combinationPrice),
          packs: 1, baseQuantity: orderQuantity, basePrice: String(combinationPrice),
          design: DESIGN_STATES.find((state) => state.id === design)?.message ?? "",
          priceState: "confirmed" as const,
        }];
      });
    } catch (error) {
      setAddError(error instanceof RangeError
        ? "السلة فيها ٢٠ بند. راجع السلة الأول."
        : "تعذّر حفظ السلة. اسمح بالتخزين في المتصفح وجرّب تاني.");
      return;
    }
    setAddError("");
    setAdded(true);
    debugEvent("add_to_cart");
    trackConversion("add_to_cart", { product_id: product.id, product_name: product.name });
  };
  const primaryIsWhatsApp = detailed || !catalog.requestsOpen;

  return (
    <div className="config" id="order-form">
      <StickyOrderBar
        panelRef={panelRef}
        priceText={detailed
          ? combinationPrice !== null ? egp(combinationPrice) : "السعر على واتساب"
          : "السعر حسب المقاس والكمية"}
        unitText={detailed && combinationPrice !== null && orderQuantity > 1
          ? `${egp(combinationPrice / orderQuantity)} للقطعة · ${orderQuantity} قطعة`
          : !detailed ? "عرض سعر لاختيارك على واتساب" : `${orderQuantity} قطعة`}
        href={primaryIsWhatsApp ? orderWhatsApp ?? "#order-form" : `/quote?${query}`}
        hrefLabel={primaryIsWhatsApp ? "أكد على واتساب" : "اطلب عرض سعر"}
        external={primaryIsWhatsApp}
        onOrderClick={recordOrder}
      />
      {note && <p className="notice" role="status">{note}</p>}
      <p className="config-meta">
        <span><Clock3 size={17} aria-hidden="true" /> {isolateRanges(turnaroundLabel(turnaround))}</span>
        <span>{detailed ? "سعر حسب المواصفات" : "عرض سعر حسب اختيارك"}</span>
      </p>

      {groups.length > 0 && (
        <CustomerChoices
          groups={groups}
          selected={selected}
          onChange={(next) => { setSelected(next); setAdded(false); }}
          numbered
          hideQuantityGroup={Boolean(quantityGroup && detailed)}
        />
      )}
      {quantityGroup && detailed && (
        <QuantityTable
          group={quantityGroup}
          picks={picks}
          step={choiceStepCount}
          priceFor={(valueId) => combinationPriceFor(
            product, groups,
            picks.map((pick) => pick.groupId === quantityGroup.groupId ? { ...pick, valueId } : pick),
          )}
          onPick={(valueId) => { setAdded(false); setSelected(
            picks.map((pick) => pick.groupId === quantityGroup.groupId ? { ...pick, valueId } : pick),
          ); }}
        />
      )}
      {packs.length > 0 && (
        <label className="field">
          اختار الباقة
          <select value={packId} onChange={(event) => setPackId(event.target.value)}>
            {packs.map((pack) => (
              <option key={pack.id} value={pack.id}>{pack.name}</option>
            ))}
          </select>
        </label>
      )}
      {!choiceQuantity && !packs.length && (
        <label className="field">
          الكمية
          {quantityOptions.length ? (
            <select value={quantity} onChange={(event) => setQuantity(Number(event.target.value))}>
              {quantityOptions.map((value) => (
                <option key={value} value={value}>{value} قطعة</option>
              ))}
            </select>
          ) : (
            <input
              type="number" inputMode="numeric" min="1" max="100000" value={quantity}
              onChange={(event) => setQuantity(Math.max(1, Number(event.target.value) || 1))}
            />
          )}
        </label>
      )}

      <DesignQuestion value={design} onChange={setDesign} step={choiceStepCount + 1} />

      <section className="price-panel" ref={panelRef} aria-label="ملخص السعر والطلب">
        <div aria-live="polite" aria-atomic="true" className="stack" style={{ gap: 8 }}>
          {optionsText && <p className="price-summary-line">{optionsText}</p>}
          {detailed ? (
            <>
              <div className="price-row">
                <strong>إجمالي {orderQuantity} قطعة</strong>
                <bdi className="price">{combinationPrice !== null ? egp(combinationPrice) : "يُأكد على واتساب"}</bdi>
              </div>
              {combinationPrice !== null && orderQuantity > 1 && (
                <p className="price-per-piece"><bdi>{egp(combinationPrice / orderQuantity)}</bdi> للقطعة · الشحن يُتفق عليه على واتساب</p>
              )}
              {combinationPrice === null && (
                <p className="muted">التركيبة دي سعرها لسه ما اتعتمدش — ابعتها على واتساب وهنأكد سعرها.</p>
              )}
            </>
          ) : startInfo ? (
            <>
              <div className="price-row">
                <strong>سعر اختيارك</strong>
                <bdi className="price">عرض سعر</bdi>
              </div>
              <p className="muted">
                التكلفة بتتحدد حسب المقاس والخامة والكمية اللي اخترتها، وبنبعتهالك على واتساب قبل التنفيذ.
              </p>
              <p className="price-per-piece">
                للاسترشاد فقط: الأسعار بتبدأ من <bdi>{egp(startInfo.price)}</bdi> ({startInfo.basis}) — مش بالضرورة سعر اختيارك.
              </p>
            </>
          ) : (
            <>
              <div className="price-row">
                <strong>السعر بعد مراجعة التفاصيل</strong>
                <bdi className="price">يُأكد على واتساب</bdi>
              </div>
              <p className="muted">ابعت اختياراتك والكمية، وهنأكد السعر والتنفيذ معاك قبل ما نبدأ.</p>
            </>
          )}
        </div>
        {detailed ? (
          orderWhatsApp ? (
            <a className="button" href={orderWhatsApp} target="_blank" rel="noreferrer" onClick={recordOrder}>
              <WhatsAppIcon size={22} /> أكد على واتساب
              {combinationPrice !== null && <span aria-hidden="true">· {egp(combinationPrice)}</span>}
            </a>
          ) : (
            <Link className="button" href="/contact">تواصل مع مطبعتي</Link>
          )
        ) : catalog.requestsOpen ? (
          <div className="quote-actions">
            <Link href={`/quote?${query}`} className="button">
              <ClipboardList size={20} aria-hidden="true" /> اطلب عرض سعر
            </Link>
            {orderWhatsApp && (
              <a className="button whatsapp" href={orderWhatsApp} target="_blank" rel="noreferrer" onClick={recordOrder}>
                <WhatsAppIcon size={20} /> أو ابعت على واتساب
              </a>
            )}
          </div>
        ) : orderWhatsApp ? (
          <a className="button" href={orderWhatsApp} target="_blank" rel="noreferrer" onClick={recordOrder}>
            <WhatsAppIcon size={22} /> أكد على واتساب
          </a>
        ) : (
          <Link className="button" href="/contact">تواصل مع مطبعتي</Link>
        )}
        {canAddToCart && (
          <button className="button secondary" disabled={added} onClick={handleAddToCart}>
            <ShoppingBag size={20} aria-hidden="true" /> {added ? "اتضاف إلى السلة" : "أضف إلى السلة"}
          </button>
        )}
        {added && (
          <small>اتضاف. <Link className="text-link" href="/cart">شوف السلة</Link> أو كمّل واختار منتجات تانية.</small>
        )}
        {addError && <p className="notice" role="alert">{addError}</p>}
        <small>
          هنجهز رسالة فيها كل اختياراتك. فريق مطبعتي بيأكد معاك السعر النهائي
          وطريقة الدفع على واتساب قبل التنفيذ.
          {escapeWhatsApp && (
            <> عايز مواصفات مختلفة؟{" "}
              <a className="text-link" href={escapeWhatsApp} target="_blank" rel="noreferrer" onClick={recordOrder}>
                كلمنا واتساب
              </a>.
            </>
          )}
        </small>
        {!catalog.requestsOpen && (
          <small><Link className="text-link" href="/track">تابع طلب سابق</Link></small>
        )}
      </section>
    </div>
  );
}
