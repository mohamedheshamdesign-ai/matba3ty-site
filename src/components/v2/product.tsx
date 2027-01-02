"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ClipboardList, ShieldCheck, ShoppingBag } from "lucide-react";
import type { PublicCatalog } from "@/lib/pricing";
import type { CartSummary } from "@/lib/cart-summary";
import type { LinePrice } from "@/lib/line-prices";
import { saleModeLabel, startingPriceInfo, type Listing } from "@/lib/discovery";
import { sizeOption } from "@/lib/size-text";
import { approvedLine } from "@/lib/approved-prices";
import { egp } from "@/lib/client";
import { contentSpecs, offerText, type OfferContent } from "@/lib/offers";
import { imagePath } from "@/lib/product-image";
import { combinationPriceFor } from "@/lib/combination-price";
import { emptyCustomer, phoneNote, readCustomer, saveCustomer, type CustomerDraft } from "@/lib/customer-draft";
import { fetchLinePrices } from "@/lib/fetch-line-prices";
import { GOVERNORATES } from "@/lib/governorates";
import { priceOf } from "@/lib/money";
import { quoteLink } from "@/lib/quote-handoff";
import { recordLateDesign, type WhatsAppLeadClick } from "@/lib/record-whatsapp";
import { countUnit, whatsappProductUrl, whatsappUrl } from "@/lib/whatsapp-order";
import { designLine, LATE_FILE, type DesignFile } from "@/lib/design-files";
import { debugEvent } from "@/lib/staging";
import { tellServer, track } from "@/lib/tracking/track";
import {
  choiceLabels, deriveLineFields, firstLine, normalizeSelections, resolvedChoices,
  type ChoiceLine, type CustomerChoiceGroup, type SelectedChoice,
} from "../options";
import { WhatsAppLeadLink } from "../whatsapp-lead-link";
import { CustomerChoices, DesignQuestion, DESIGN_STATES, type DesignStateId } from "./choices";
import { DesignUpload } from "./design-upload";
import { WhatsAppIcon } from "./storefront";
import { CART_LIMIT, readCart, updateCart } from "./cart";
import { rememberOrder } from "./recent";
import { LeadTime, PayAndDeliver } from "./trust";
import { CountingPrice, flyToCart, useWhatNext } from "./motion";
import { SizeGuide } from "./size-guide";
import { isSizeGroup, readPrintSize, sizeReader } from "@/lib/size-guide";

// One configurator for every product. The combination table in the page
// gives an instant price while the customer picks; the server then prices
// the same line from the current dashboard data and its answer always wins.
// A price is only ever shown, sent or saved for the exact line on screen.

type FullProduct = PublicCatalog["products"][number];
/** Technical fields exist only on direct-priced products. */
type ConfigProduct = Listing & Partial<Pick<FullProduct,
  "sizeIds" | "paperIds" | "finishingIds" | "sides" | "quantities">>;

const designText = (design: DesignStateId) =>
  DESIGN_STATES.find((state) => state.id === design)?.message ?? "";

/** Mobile order bar: the running total and the one next step, visible
 * whenever the price panel itself is not, so the customer sees the price
 * move while choosing. */
function StickyOrderBar({ price, priceText, unitText, panelRef, children }: {
  price: number | null;
  priceText: string;
  unitText: string;
  panelRef: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(!entry.isIntersecting),
      { threshold: 0 },
    );
    observer.observe(panel);
    return () => observer.disconnect();
  }, [panelRef]);
  return (
    <div className={`sticky-order-bar${visible ? " visible" : ""}`} role="region"
      aria-label="ملخص الطلب" inert={!visible}>
      <span className="sticky-price">
        <strong><bdi><CountingPrice amount={price} text={priceText} /></bdi></strong>
        <small>{unitText}</small>
      </span>
      {children}
    </div>
  );
}

/** Quantity ladder with the real total, the per-piece price and the
 * computed saving for each rung. Every number comes from the product's own
 * price table; none is a marketing figure. */
function QuantityTable({ group, current, priceFor, outdated, onPick }: {
  group: CustomerChoiceGroup;
  current?: string;
  priceFor: (valueId: string) => number | null;
  /** The shop answered with a newer price than this table holds. */
  outdated: boolean;
  onPick: (valueId: string) => void;
}) {
  const rows = group.values
    .filter((value) => value.quantity)
    .map((value) => {
      const price = priceFor(value.id);
      return { value, price, unit: price !== null ? price / value.quantity! : null };
    });
  const baseUnit = rows.find((row) => row.unit !== null)?.unit ?? null;
  const savingOf = (unit: number | null) =>
    baseUnit && unit !== null && unit < baseUnit ? Math.round((1 - unit / baseUnit) * 100) : 0;
  return (
    <fieldset className="choice-group">
      <legend>{group.name}</legend>
      {group.description && <p className="choice-description">{group.description}</p>}
      <div className="quantity-table">
        <table>
          <thead>
            <tr><th scope="col">الكمية</th><th scope="col">الإجمالي</th><th scope="col">سعر القطعة</th></tr>
          </thead>
          <tbody>
            {rows.map(({ value, price, unit }) => {
              const selected = value.id === current;
              const saving = savingOf(unit);
              return (
                <tr key={value.id} className={selected ? "selected" : ""} onClick={() => onPick(value.id)}>
                  <td>
                    <button type="button" aria-pressed={selected}
                      aria-label={`اختيار كمية ${value.label}`}
                      onClick={(event) => { event.stopPropagation(); onPick(value.id); }}>
                      <span className="quantity-mark" aria-hidden="true">{selected ? "✓" : ""}</span>
                      {value.label}
                    </button>
                  </td>
                  <td>{price !== null ? <bdi>{egp(price)}</bdi> : outdated ? "بيتحدّث…" : "على واتساب"}</td>
                  <td>
                    {unit !== null ? <bdi>{egp(unit)}</bdi> : "—"}
                    {saving > 0 && <span className="save">أوفر <bdi>{saving}٪</bdi></span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.some((row) => savingOf(row.unit) > 0) && (
        <p className="choice-description">سعر القطعة بيقل كل ما الكمية تكبر.</p>
      )}
    </fieldset>
  );
}

/** Size, paper, sides, quantity and finishing for products sold by
 * technical specs instead of customer choices. */
function TechnicalFields({ catalog, product, line, change }: {
  catalog: PublicCatalog;
  product: ConfigProduct;
  line: ChoiceLine;
  change: (line: ChoiceLine) => void;
}) {
  const sizes = catalog.sizes.filter((item) => product.sizeIds?.includes(item.id));
  const papers = catalog.papers.filter((item) => product.paperIds?.includes(item.id));
  const finishing = catalog.finishing.filter((item) => product.finishingIds?.includes(item.id));
  return (
    <>
      <div className="grid two">
        <label className="field">
          المقاس
          <select value={line.sizeId} onChange={(event) => change({ ...line, sizeId: event.target.value })}>
            {sizes.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className="field">
          الخامة
          <select value={line.paperId} onChange={(event) => change({ ...line, paperId: event.target.value })}>
            {papers.map((item) => (
              <option value={item.id} key={item.id}>{item.name}{item.gsm ? ` · ${item.gsm} جم/م²` : ""}</option>
            ))}
          </select>
          <small>الجرام وزن المتر المربع، مش سُمك الورق.</small>
        </label>
        <label className="field">
          الطباعة
          <select value={line.sides} onChange={(event) => change({ ...line, sides: Number(event.target.value) as 1 | 2 })}>
            {product.sides?.map((value) => (
              <option value={value} key={value}>{value === 2 ? "وش وضهر" : "وش واحد"}</option>
            ))}
          </select>
        </label>
        <label className="field">
          الكمية
          <select value={line.quantity} onChange={(event) => change({ ...line, quantity: Number(event.target.value) })}>
            {product.quantities?.map((value) => <option key={value} value={value}>{value} قطعة</option>)}
          </select>
        </label>
        {product.colors && product.colors.length > 1 && (
          <label className="field">
            الألوان
            <select value={line.ink} onChange={(event) => change({ ...line, ink: event.target.value })}>
              {product.colors.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
        )}
      </div>
      {finishing.length > 0 && (
        <fieldset className="choice-group">
          <legend>اللمسة الأخيرة</legend>
          <div className="choice-options">
            {finishing.map((item) => {
              const checked = line.finishingIds.includes(item.id);
              return (
                <label key={item.id} className={`choice-option${checked ? " selected" : ""}`}>
                  <input type="checkbox" checked={checked}
                    onChange={() => change({
                      ...line,
                      finishingIds: checked
                        ? line.finishingIds.filter((value) => value !== item.id)
                        : [...line.finishingIds, item.id],
                    })} />
                  <span className="choice-label">{item.name}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
    </>
  );
}

/** Optional contact details. They never block WhatsApp; when filled they
 * travel in the message and in the dashboard record. */
function CustomerFields({ customer, onChange }: {
  customer: CustomerDraft;
  onChange: (customer: CustomerDraft) => void;
}) {
  const set = (field: keyof CustomerDraft) =>
    (event: { target: { value: string } }) => onChange({ ...customer, [field]: event.target.value });
  return (
    <details className="customer-details">
      <summary>ضيف اسمك وعنوان التسليم (اختياري — يسرّع التأكيد)</summary>
      <div className="stack">
        <label className="field">الاسم
          <input autoComplete="name" maxLength={80} value={customer.name} onChange={set("name")} />
        </label>
        <label className="field">رقم الموبايل
          <input type="tel" autoComplete="tel" inputMode="tel" dir="ltr" maxLength={15}
            value={customer.phone} onChange={set("phone")} />
          {phoneNote(customer.phone) && <small role="status">{phoneNote(customer.phone)}</small>}
        </label>
        <label className="field">المحافظة
          <select value={customer.governorate} onChange={set("governorate")}>
            <option value="">اختار المحافظة</option>
            {GOVERNORATES.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="field">عنوان التسليم بالتفصيل
          <textarea rows={2} maxLength={300} value={customer.address} onChange={set("address")}
            placeholder="المدينة / الحي، الشارع، علامة مميزة" />
        </label>
      </div>
    </details>
  );
}

/** What the customer gets for the one price of an offer. */
function OfferContents({ contents }: { contents: OfferContent[] }) {
  return (
    <section className="choice-group" aria-labelledby="offer-contents">
      <h2 className="choice-title" id="offer-contents">جوه العرض</h2>
      <ul className="offer-contents">
        {contents.map((item, index) => (
          <li key={index}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {item.image && <img src={imagePath(item.image)} alt="" width={72} height={54} loading="lazy" />}
            <div>
              {item.slug ? <Link href={`/products/${item.slug}`}>{item.name}</Link> : <strong>{item.name}</strong>}
              {contentSpecs(item) && <p>{contentSpecs(item)}</p>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Priced = { key: string; place: string; result?: LinePrice; summary?: CartSummary; failed?: boolean };

export function ProductConfigurator({ catalog, product }: {
  catalog: PublicCatalog;
  product: ConfigProduct;
}) {
  const groups = resolvedChoices(product);
  const quantityGroup = groups.find((group) => group.values.some((value) => value.quantity));
  const technical = !groups.length && !product.listed && Boolean(product.sizeIds?.length);
  // Without choices, packs or specs there is nothing the shop can price.
  const { offer } = product;
  const quoteMode = product.saleMode === "quote" ||
    (!offer && !groups.length && !product.listed && !technical);

  const [line, setLine] = useState<ChoiceLine>(() => firstLine(product));
  const [priced, setPriced] = useState<Priced | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [oldPage, setOldPage] = useState<{ product: ConfigProduct; line: string } | null>(null);
  const [notice, setNotice] = useState("");
  const [design, setDesign] = useState<DesignStateId>("ready");
  const [files, setFiles] = useState<DesignFile[]>([]);
  const [customer, setCustomer] = useState<CustomerDraft>(emptyCustomer);
  const [editingKey, setEditingKey] = useState("");
  const [cartState, setCartState] = useState<"idle" | "busy" | "saved">("idle");
  const [error, setError] = useState("");
  const panelRef = useRef<HTMLElement | null>(null);
  const whatNext = useWhatNext({
    replyTime: catalog.settings.replyTime,
  });
  const [lateFile, setLateFile] = useState("");

  const picks = normalizeSelections(groups, line.selectedChoices);
  const lineKey = JSON.stringify(line);
  const answer = priced?.key === lineKey ? priced : null;
  const tablePrice = offer ? priceOf(product.startingPrice) : quoteMode || !quantityGroup ? null : combinationPriceFor(product, picks);
  const { governorate } = customer;
  // The fee belongs to the governorate on screen, not to the last answer.
  const summary = answer?.place === governorate ? answer.summary : undefined;
  const shipping = summary?.shipping;
  // A page kept from before a price change shows one price, never two: the
  // table waits while the page brings its new numbers, for every quantity
  // picked meanwhile.
  const asked = answer?.result?.status === "priced" ? priceOf(answer.result.price) : null;
  const differs = tablePrice !== null && asked !== null && asked !== tablePrice;
  const known = oldPage?.product === product ? oldPage : null;
  if (differs && !known) setOldPage({ product, line: lineKey });
  else if (known && known.line === lineKey && asked !== null && !differs) setOldPage(null);
  const outdated = differs || known !== null;
  const price = quoteMode ? null
    : answer?.result ? priceOf(answer.result.price)
    : outdated ? null : tablePrice;
  const stale = answer?.result?.status === "changed" || answer?.result?.status === "unavailable";
  const checking = !quoteMode && !answer;
  const unreachable = Boolean(answer?.failed) && price === null;
  const priceOnWhatsApp = quoteMode || (price === null && !checking && !unreachable && !stale);
  // The server says whether this exact line is approved. Before it answers, only
  // the approved starting line itself is known to be, so the first message and
  // the one a second later use the same words.
  const preliminary = answer?.result?.status === "priced" ? answer.result.preliminary
    : answer?.failed ? true : !offer && !approvedLine(product, catalog.settings.pricesVerified, price, line.quantity);
  const quantity = answer?.result?.quantity ?? line.quantity;
  // One pack that only says "as you ask" is not a choice: the size and the
  // quantity above already carry the answer.
  const openPack = product.packs?.length === 1 && /حسب طلبك/.test(product.packs[0].name);
  const pack = openPack ? undefined : product.packs?.find((item) => item.id === line.packId);
  const optionsText = answer?.result?.options || (offer ? offerText(offer) : "") ||
    [sizeOption(product), ...choiceLabels(groups, picks), product.listed ? pack?.name : ""].filter(Boolean).join(" · ");
  const unit = countUnit(optionsText);
  const quantityText = offer ? "العرض" : product.listed && pack ? pack.name : `${quantity} ${unit}`;
  const pricedSize = sizeReader([product.pricedSize ?? ""], product.slug)(product.pricedSize);
  // Only a size written in numbers can be compared with the uploaded page.
  const printSize = pricedSize ?? groups.flatMap((group) => {
    const chosen = group.values.find((value) => value.id === picks.find((item) => item.groupId === group.groupId)?.valueId);
    return (isSizeGroup(group.name) ? sizeReader(group.values.map((value) => value.label), product.slug)(chosen?.label) : readPrintSize(chosen?.label)) ?? [];
  })[0];
  const artwork = printSize ? { width: Math.round(printSize.width * 10), height: Math.round(printSize.height * 10) } : undefined;
  const printedSides = technical ? line.sides
    : picks.some((item) => item.valueId === "two-sides") ? 2 : picks.some((item) => item.valueId === "one-side") ? 1 : undefined;
  const hasQuantity = Boolean(quantityGroup) || technical || product.listed;

  const tracked = { id: product.id, name: product.name, category: product.categoryId, quantity: 1 };
  const customized = useRef(false);
  function change(next: ChoiceLine) {
    if (!customized.current) {
      customized.current = true;
      track("customize", { items: [tracked] });
    }
    setLine(next);
    whatNext.closed();
    setCartState("idle");
    setError("");
  }
  const pick = (selectedChoices: SelectedChoice[]) =>
    change({ ...line, ...deriveLineFields(groups, selectedChoices), selectedChoices });
  const withQuantity = (valueId: string) =>
    picks.map((item) => item.groupId === quantityGroup?.groupId ? { ...item, valueId } : item);

  // The page is cached for everyone, so what belongs to this visitor is
  // applied after mount: an edited cart line, a searched quantity, and the
  // contact details they typed before.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setCustomer(readCustomer());
      const params = new URLSearchParams(window.location.search);
      const edited = readCart().find((item) =>
        item.key === params.get("edit") && item.productId === product.id);
      if (edited) {
        const selectedChoices = normalizeSelections(groups, edited.selectedChoices);
        setEditingKey(edited.key);
        setDesign(DESIGN_STATES.find((state) => state.message === edited.design)?.id ?? "ready");
        setFiles(edited.files ?? []);
        setLine((current) => ({
          ...current,
          ...(groups.length
            ? { ...deriveLineFields(groups, selectedChoices), selectedChoices }
            : { sizeId: edited.sizeId, paperId: edited.paperId, sides: edited.sides,
                quantity: edited.quantity, finishingIds: edited.finishingIds,
                packId: edited.packId, ink: edited.ink }),
        }));
        return;
      }
      const wanted = Number(params.get("qty"));
      if (!Number.isInteger(wanted) || wanted < 1) return;
      const value = quantityGroup?.values.find((item) => item.quantity === wanted);
      if (value)
        setLine((current) => {
          const selectedChoices = normalizeSelections(groups, current.selectedChoices).map((item) =>
            item.groupId === quantityGroup!.groupId ? { ...item, valueId: value.id } : item);
          return { ...current, ...deriveLineFields(groups, selectedChoices), selectedChoices };
        });
      else if (technical && product.quantities?.includes(wanted))
        setLine((current) => ({ ...current, quantity: wanted }));
      else if (hasQuantity)
        setNotice("الكمية المطلوبة مش متاحة. راجع الكمية قبل الطلب.");
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (quoteMode) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetchLinePrices([{ key: "line", line: JSON.parse(lineKey) as ChoiceLine }], { governorate }, controller.signal)
        .then(({ prices, summary: total }) => setPriced({ key: lineKey, place: governorate, result: prices.get("line"), summary: total }))
        .catch(() => {
          if (!controller.signal.aborted) setPriced({ key: lineKey, place: governorate, failed: true });
        });
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // New numbers on the page ask again: either side may be the older one.
  }, [lineKey, governorate, attempt, quoteMode, product.combinationPrices]);

  // One view per opened product, said once its checked price is known.
  const viewed = useRef(false);
  const settled = quoteMode || Boolean(priced);
  useEffect(() => {
    if (!settled || viewed.current) return;
    viewed.current = true;
    track("view_product", { items: [tracked], value: price ?? undefined, preliminary: preliminary || undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled]);

  const router = useRouter();
  const refreshes = useRef(0);
  useEffect(() => {
    if (!outdated) { refreshes.current = 0; return; }
    const timer = window.setInterval(() => {
      if (refreshes.current >= 5) return window.clearInterval(timer);
      refreshes.current += 1;
      router.refresh();
    }, 1500);
    refreshes.current += 1;
    router.refresh();
    return () => window.clearInterval(timer);
  }, [outdated, router]);

  const whatsapp = catalog.settings.whatsapp;
  // Another answer to the design question leaves its files out of the order.
  const sentFiles = design === "ready" ? files : [];
  const startInfo = quoteMode ? startingPriceInfo(product) : null;
  const orderHref = whatsapp ? whatsappProductUrl(whatsapp, {
    productName: product.name,
    options: optionsText,
    quantity: hasQuantity && !product.listed ? quantity : undefined,
    quantityLabel: product.listed ? pack?.name : undefined,
    price,
    priceFrom: startInfo ? `يبدأ من ${startInfo.price.toLocaleString("en-US")} جنيه ${startInfo.basis}` : undefined,
    preliminary,
    customer,
    summary,
    design: designLine(designText(design), sentFiles),
  }) : undefined;
  const orderLead = (designs = sentFiles): WhatsAppLeadClick => ({
    origin: "product",
    productId: product.id,
    productName: product.name,
    choices: optionsText,
    quantity: hasQuantity ? quantity : undefined,
    shownPrice: price !== null && summary ? summary.total : price,
    // Priced with the delivery only when the message says it too.
    governorate: summary ? governorate : "",
    preliminaryPrice: price !== null && preliminary,
    lines: quoteMode ? undefined : [{ key: "line", line }],
    files: designs.map(({ id }) => ({ id, line: 0 })),
    notes: `التصميم: ${designLine(designText(design), designs)}`,
    customerName: customer.name,
    customerPhone: customer.phone,
    destination: [customer.governorate, customer.address].filter(Boolean).join(" — "),
  });

  /** The button was already pressed: the file has to reach that same order. */
  async function changeFiles(next: DesignFile[]) {
    setFiles(next);
    setCartState("idle");
    setLateFile("");
    const { code } = whatNext;
    if (!code) return;
    if (await recordLateDesign({ ...orderLead(next), code })) whatNext.designChanged(!next.length);
    else { whatNext.closed(); setLateFile(LATE_FILE); }
  }

  const cartItem = () => ({
    ...line,
    selectedChoices: groups.length ? picks : line.selectedChoices,
    name: product.name,
    fileName: "",
    options: optionsText,
    price: String(price ?? 0),
    packs: 1,
    design: designText(design),
    files: sentFiles.length ? sentFiles : undefined,
    priceState: price === null ? "quote" as const : "confirmed" as const,
  });

  async function saveToCart(button: Element) {
    setCartState("busy");
    setError("");
    const item = cartItem();
    try {
      await updateCart((current) => {
        if (editingKey && current.some((entry) => entry.key === editingKey))
          return current.map((entry) => entry.key === editingKey
            ? { ...item, key: entry.key, uploadId: entry.uploadId, artworkNote: entry.artworkNote, fileName: entry.fileName }
            : entry);
        if (current.length >= CART_LIMIT) throw new RangeError();
        return [...current, { ...item, key: crypto.randomUUID() }];
      });
    } catch (cause) {
      setCartState("idle");
      setError(cause instanceof RangeError
        ? "السلة فيها 20 بند. راجع السلة الأول."
        : "تعذّر حفظ السلة. اسمح بالتخزين في المتصفح أو وفّر مساحة، وجرّب إضافة المنتج تاني.");
      return;
    }
    setCartState("saved");
    if (!editingKey) {
      flyToCart(button);
      debugEvent("add_to_cart");
      const added = track("add_to_cart", { items: [tracked], value: price ?? undefined, preliminary: preliminary || undefined });
      tellServer("add_to_cart", added, { productId: product.id, lines: quoteMode ? undefined : [{ key: "line", line }] });
    }
  }

  const priceText = price !== null ? egp(price)
    : checking ? "جاري الحساب…"
    : quoteMode ? "عرض سعر حسب طلبك" : "السعر على واتساب";
  const confirmLink = orderHref ? (
    <WhatsAppLeadLink className="button whatsapp" href={orderHref} lead={orderLead}
      onClick={(code) => { rememberOrder([{ ...cartItem(), key: "line" }]); setLateFile(""); whatNext.opened(code, design === "ready" && !sentFiles.length); }}>
      <WhatsAppIcon size={22} /> أكد على واتساب
    </WhatsAppLeadLink>
  ) : <Link className="button" href="/contact">تواصل مع مطبعتي</Link>;
  const quoteForm = quoteMode && catalog.requestsOpen ? (
    <Link className="button" href={quoteLink(line)}>
      <ClipboardList size={20} aria-hidden="true" /> اطلب عرض سعر
    </Link>
  ) : null;

  return (
    <div className="configurator" id="order-form">
      <StickyOrderBar panelRef={panelRef} price={price} priceText={priceText}
        unitText={price !== null && quantity > 1 && !product.listed
          ? `${egp(price / quantity)} لل${unit} · ${quantity} ${unit}`
          : offer ? "للعرض كله" : hasQuantity ? quantityText : saleModeLabel(product)}>
        {quoteForm ?? confirmLink}
      </StickyOrderBar>
      {notice && <p className="notice" role="status">{notice}</p>}
      {editingKey && <p className="notice" role="status">بتعدّل بند موجود في السلة. غيّر اللي محتاجه واحفظ التعديل.</p>}

      {offer && <OfferContents contents={offer} />}
      {groups.length > 0 && (
        <CustomerChoices productSlug={product.slug} sizeBeside={product.sizeBeside} groups={groups} selected={picks} onChange={pick}
          hideQuantityGroup={Boolean(quantityGroup) && !quoteMode}
          pricedGroupIds={quoteMode ? groups.map((group) => group.groupId) : product.priceMatrixGroupIds} />
      )}
      {pricedSize && (
        <div className="choice-group"><p className="choice-title">المقاس: {product.pricedSize}</p><SizeGuide size={pricedSize} compare={product.sizeBeside} /></div>
      )}
      {quantityGroup && !quoteMode && (
        <QuantityTable group={quantityGroup}
          current={picks.find((item) => item.groupId === quantityGroup.groupId)?.valueId}
          outdated={outdated}
          priceFor={(valueId) => !outdated ? combinationPriceFor(product, withQuantity(valueId))
            : valueId === picks.find((item) => item.groupId === quantityGroup.groupId)?.valueId ? price : null}
          onPick={(valueId) => pick(withQuantity(valueId))} />
      )}
      {product.listed && product.packs && !openPack && (
        <label className="field">
          اختار الباقة
          <select value={line.packId} onChange={(event) => change({ ...line, packId: event.target.value })}>
            {product.packs.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select>
        </label>
      )}
      {technical && <TechnicalFields catalog={catalog} product={product} line={line} change={change} />}

      <DesignQuestion value={design}
        onChange={(next) => { setDesign(next); setCartState("idle"); whatNext.closed(); }} />
      {design === "ready" && catalog.requestsOpen && !quoteForm && (
        <DesignUpload files={files} size={artwork} sides={printedSides}
          onChange={(next) => void changeFiles(next)} />
      )}
      {lateFile && <p role="alert" className="error">{lateFile}</p>}

      <section className="price-panel" ref={panelRef} aria-label="ملخص السعر والطلب">
        <div aria-live="polite" className="stack">
          {optionsText && (
            <dl className="price-summary">
              {/* The offer's own list is right above this panel. */}
              {(offer ? [] : optionsText.split(" · ")).map((part) => {
                const [name, ...value] = part.split(": ");
                return <div key={part}><dt>{value.length ? name : "الاختيار"}</dt><dd>{value.join(": ") || name}</dd></div>;
              })}
              <div><dt>التصميم</dt><dd>{sentFiles.length ? "مرفوع" : designText(design)}</dd></div>
            </dl>
          )}
          <div className="price-row">
            <strong>{quoteMode ? "السعر" : `إجمالي ${quantityText}`}</strong>
            <bdi className="price"><CountingPrice amount={price} text={priceText} /></bdi>
          </div>
          {price !== null && preliminary && !answer?.failed && <p className="price-note">سعر مبدئي، بنأكده معاك قبل الطباعة</p>}
          <LeadTime product={product} categories={catalog.categories} />
          {price !== null && (
            <>
              <p className="price-per-piece">
                {quantity > 1 && !product.listed && <><bdi>{egp(price / quantity)}</bdi> لل{unit} · </>}
                {shipping
                  ? <>قبل الشحن. شحن {shipping.name}: {Number(shipping.fee) > 0 ? <><bdi>{egp(shipping.fee)}</bdi>، والإجمالي شامل الشحن <bdi>{egp(summary!.total)}</bdi></> : "مجاني"}.</>
                  : "قبل الشحن. الشحن بيتأكد على واتساب حسب عنوانك."}
              </p>
            </>
          )}
          {answer?.failed && price !== null && (
            <p className="muted">تعذّر مراجعة السعر مع المطبعة دلوقتي. السعر المعروض هيتأكد على واتساب.</p>
          )}
          {unreachable && <p role="alert">تعذّر حساب السعر. راجع اتصالك وجرّب تاني، أو أكد على واتساب.</p>}
          {stale && <p role="alert">اختيارات المنتج اتحدّثت. حدّث الصفحة عشان تشوف الاختيارات والسعر الجديد.</p>}
          {priceOnWhatsApp && !quoteMode && (
            <p className="muted">التركيبة دي سعرها لسه ما اتحددش — ابعتها على واتساب وهنأكد سعرها، أو اختار تركيبة تانية.</p>
          )}
          {quoteMode && (
            <p className="muted">
              التكلفة بتتحدد حسب المقاس والخامة والكمية، وبنبعتهالك قبل التنفيذ.
              {startInfo && <> للاسترشاد: الأسعار بتبدأ من <bdi>{egp(startInfo.price)}</bdi> ({startInfo.basis})، ومش بالضرورة سعر اختيارك.</>}
            </p>
          )}
        </div>
        {unreachable && (
          <button type="button" className="button secondary" onClick={() => { setPriced(null); setAttempt((value) => value + 1); }}>
            إعادة حساب السعر
          </button>
        )}
        {stale && (
          <button type="button" className="button secondary" onClick={() => window.location.reload()}>حدّث الصفحة</button>
        )}
        {quoteForm}
        {!stale && confirmLink}
        {!stale && <p className="order-promise"><ShieldCheck size={20} aria-hidden="true" /> <span>{price !== null && "السعر باين قدامك، و"}بنراجع ملفك، ومش بنطبع غير لما تعتمد.</span></p>}
        {whatNext.panel}
        {!quoteMode && catalog.cartOpen && (
          <button type="button" className="button secondary" onClick={(event) => { if (cartState === "idle") void saveToCart(event.currentTarget); }}
            // Not `disabled` after the press: that would drop the keyboard's place on the page.
            aria-disabled={cartState !== "idle" || undefined} disabled={checking || stale || unreachable}>
            <ShoppingBag size={20} aria-hidden="true" />{" "}
            {editingKey
              ? cartState === "saved" ? "اتحفظ التعديل" : "احفظ التعديل"
              : cartState === "saved" ? "اتضاف إلى السلة" : "أضف إلى السلة"}
          </button>
        )}
        {error && <p role="alert" className="error">{error}</p>}
        {cartState === "saved" && (
          <p role="status" className="notice">
            {editingKey ? "اتحفظ التعديل." : "اتضاف للسلة."}{" "}
            <Link className="text-link" href="/cart">شوف السلة</Link>
          </p>
        )}
        <CustomerFields customer={customer}
          onChange={(next) => { setCustomer(next); saveCustomer(next); }} />
        {whatsapp && (groups.length > 0 || offer) && (
          <small>
            عايز مواصفات مختلفة؟{" "}
            <WhatsAppLeadLink className="text-link"
              href={whatsappUrl(whatsapp, `أهلًا مطبعتي، عايز ${product.name} بمواصفات مختلفة عن الاختيارات المعروضة.`)}
              lead={{
                origin: "product", productId: product.id, productName: product.name,
                notes: "طالب مواصفات مختلفة عن الاختيارات المعروضة",
              }}>
              كلمنا واتساب
            </WhatsAppLeadLink>{" "}
            وهنظبطهالك.
          </small>
        )}
      </section>
      <PayAndDeliver catalog={catalog} />
    </div>
  );
}
