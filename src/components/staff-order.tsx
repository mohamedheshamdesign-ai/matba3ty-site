"use client";

// Writing down what was agreed with a customer: an order at the agreed price,
// from an accepted quote, a WhatsApp chat or nothing at all, or a quote that
// still waits for its price. No catalogue price is read or changed here.
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { DesignFileLinks } from "./design-file-links";
import { api, egp, normalizePhone, uploadFile, UnconfirmedResponse } from "@/lib/client";
import { customerSources, type CustomerSource } from "@/lib/customer-source";
import { shopDay } from "@/lib/books";
import { GOVERNORATES } from "@/lib/governorates";
import { plainNumber } from "@/lib/number-input";
import { leadAmountNote } from "@/lib/lead-status";
import { deliveryWays, designStates, type DeliveryWay, type DesignState } from "@/lib/order-status";
import { privateLink } from "@/lib/private-link";
import { whatsappUrl } from "@/lib/whatsapp-order";
import type { StaffOrderInput, StaffQuoteInput } from "@/lib/staff-orders";
import type { Data } from "./admin";
import { waLink } from "./lead-list";
import { MoneyInput, Picks } from "./money";
import { QuoteSummary } from "./quote-summary";
import { SearchAdd } from "./search-add";
import { PrivateLinkButton } from "./private-link-button";
import { CopyButton } from "./tracking";
import { WhatsAppIcon } from "./v2/icons";

type Quote = Data["quotations"][number];
type Lead = Data["whatsappLeads"][number];
type Order = Data["orders"][number];
export type StaffStart = { kind: "order" | "quote"; quote?: Quote; lead?: Lead; repeat?: Order };
type Line = { id: string; product: string; title: string; options: string; quantity: string; price: string; file?: { id: string; name: string } };
type Saved = { number: string; id?: string; total?: string; token?: string };

const cents = (value: string) => Math.round(Number(value || 0) * 100);
const newLine = (line: Partial<Line> = {}): Line => ({ id: crypto.randomUUID(), product: "", title: "", options: "", quantity: "", price: "", ...line });

/** The quantity has its own field; an old number left in the words prints wrong. */
const withoutQuantity = (options: string) =>
  options.split(" · ").filter((part) => !/^الكمية\s*:/.test(part.trim())).join(" · ");

function firstLines({ quote, lead, repeat }: StaffStart): Line[] {
  if (quote) return quote.items.map((item, index) => newLine({
    product: item.product, title: item.title, quantity: String(item.quantity),
    price: quote.offerAmounts?.[index] ?? (quote.items.length === 1 ? quote.offer?.total ?? "" : ""),
  }));
  if (repeat) return repeat.lines.map((line) => newLine({
    title: line.productName, options: withoutQuantity(line.options), quantity: String(line.quantity), price: line.price,
  }));
  if (!lead) return [];
  if (lead.lines?.length) return lead.lines.map((line) => newLine({
    title: line.name, options: withoutQuantity(line.options), quantity: String(line.quantity ?? ""), price: line.price ?? "",
  }));
  return lead.productName ? [newLine({
    product: lead.productId ?? "", title: lead.productName, options: withoutQuantity(lead.choices ?? ""),
    quantity: String(lead.quantity ?? ""), price: lead.printPrice ?? lead.shownPrice ?? "",
  })] : [];
}

export function StaffOrder({ start, products, phones, refresh, close, done, openOrder, openQuote }: {
  start: StaffStart;
  products: { id: string; name: string }[];
  /** Customers who ordered before, so the source starts as «عميل رجع». */
  phones: string[];
  refresh: () => Promise<unknown>;
  /** Leaves this form empty again. */
  close: () => void;
  /** The order is written down: nothing here is waiting to be saved. */
  done: () => void;
  openOrder: (saved: { number: string; id?: string }) => void;
  openQuote: (number: string) => void;
}) {
  const { quote, lead, repeat } = start;
  const asQuote = start.kind === "quote";
  const [key] = useState(() => crypto.randomUUID());
  const [name, setName] = useState(quote?.name ?? lead?.customerName ?? repeat?.customer?.name ?? "");
  const [phone, setPhone] = useState(quote?.phone ?? lead?.customerPhone ?? repeat?.customer?.phone ?? "");
  const place = quote?.destination ?? lead?.destination ?? repeat?.shippingName ?? "";
  const known = GOVERNORATES.find((item) => place.includes(item)) ?? "";
  const [governorate, setGovernorate] = useState(known);
  const [address, setAddress] = useState(repeat?.customer?.address ?? (place === known ? "" : place));
  const [lines, setLines] = useState<Line[]>(() => firstLines(start));
  const freight = quote?.offerAmounts?.[quote.items.length] ?? "";
  // The delivery and the code the customer saw in the cart come along; staff
  // can still change both.
  const promised = Number(freight) > 0 ? freight : Number(lead?.shipping?.fee) > 0 ? lead!.shipping!.fee : "";
  const [delivery, setDelivery] = useState<DeliveryWay>(promised ? "paid" : "shop");
  const [shipping, setShipping] = useState(promised);
  const [discount, setDiscount] = useState(lead?.coupon?.discount ?? "");
  const [deposit, setDeposit] = useState(quote?.offer?.deposit ?? "");
  const [design, setDesign] = useState<DesignState | "">(quote?.items.some((item) => item.files.length) || lead?.files?.length ? "received" : "");
  const [due, setDue] = useState("");
  const [notes, setNotes] = useState(lead?.notes ?? "");
  const [source, setSource] = useState<CustomerSource | "">(lead?.cameFrom ?? "");
  const before = !source && !!phone && phones.some((item) => normalizePhone(item) === normalizePhone(phone));
  const cameFrom = source || (before ? "returning" : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Saved>();

  const paidDelivery = delivery === "paid" ? cents(shipping) : 0;
  // One accepted item takes whatever the offer leaves after delivery.
  const single = quote && !quote.offerAmounts && lines.length === 1;
  const prices = single ? [String((cents(quote.offer!.total) - paidDelivery) / 100)] : lines.map((line) => line.price);
  const total = prices.reduce((sum, price) => sum + cents(price), paidDelivery) - cents(discount);
  const discountTooBig = cents(discount) > 0 && total - paidDelivery <= 0;
  const deliveryTooBig = Boolean(single && paidDelivery >= cents(quote.offer!.total));
  const gap = quote?.offer ? cents(quote.offer.total) - total : 0;
  const change = (id: string, next: Partial<Line>) => setLines((list) => list.map((line) => (line.id === id ? { ...line, ...next } : line)));

  async function attach(id: string, file: File | undefined) {
    if (!file) return;
    setError(""); setBusy(true);
    try {
      const { id: uploadId } = await uploadFile(file, "design", () => undefined);
      change(id, { file: { id: uploadId, name: file.name } });
      setDesign("received");
    } catch (cause) { setError((cause as Error).message); } finally { setBusy(false); }
  }
  async function save() {
    setError("");
    if (!lines.length) return setError("ضيف اللي العميل طالبه الأول.");
    if (!asQuote && !design) return setError("اختار حالة التصميم.");
    setBusy(true);
    const items = lines.map((line, index) => ({
      product: line.product, title: quote ? "" : line.title, options: quote ? "" : line.options,
      quantity: Number(plainNumber(line.quantity)), price: prices[index], uploadId: line.file?.id,
    }));
    try {
      if (asQuote) {
        const body: StaffQuoteInput = {
          key, leadId: lead?.id, customer: { name, phone }, governorate, notes,
          total: total ? String(total / 100) : "",
          lines: items.map(({ product, title, options, quantity }) => ({ product, title, options, quantity })),
        };
        const result = await api<Saved>("admin/quotations", body);
        await refresh().catch(() => undefined);
        openQuote(result.number);
        return;
      }
      const body: StaffOrderInput = {
        key, leadId: lead?.id, quote: quote && { number: quote.number, version: quote.version },
        customer: { name, phone, address: delivery === "pickup" ? "" : address }, governorate,
        delivery, shipping: delivery === "paid" ? shipping || "0" : "0", discount: discount || "0", deposit, due, design: design as DesignState, cameFrom: cameFrom || undefined, notes, lines: items,
      };
      const result = await api<Saved>("admin/orders/staff", body);
      done();
      // The list has the order before the button that opens it appears.
      await refresh().catch(() => setError("الطلب اتسجّل، بس القايمة محتاجة تحديث."));
      setSaved(result);
    } catch (cause) {
      setError(cause instanceof UnconfirmedResponse
        ? "النت قطع ومش متأكدين إنه اتسجّل. اضغط الزرار تاني، ومش هيتسجّل مرتين."
        : (cause as Error).message);
    } finally { setBusy(false); }
  }

  if (saved) {
    const link = saved.token && privateLink(window.location.origin, "order", saved.number, saved.token);
    const chat = waLink(phone);
    return (
      <section className="panel stack" role="status" aria-label="الطلب اتسجّل">
        <h2>الطلب اتسجّل <bdi dir="ltr">{saved.number}</bdi></h2>
        <p>الإجمالي <strong><bdi>{egp(saved.total ?? "0")}</bdi></strong>{Number(deposit) > 0 && <> · العربون المتفق عليه <bdi>{egp(deposit)}</bdi></>}</p>
        {!link && <PrivateLinkButton kind="order" number={saved.number} phone={phone} message={`أهلًا ${name}، سجّلنا طلبك ${saved.number}. تابعه من هنا:`} />}
        {link && <p>رابط المتابعة الخاص بالعميل. بيشوف منه المعاينة ويوافق عليها. <CopyButton value={link} label="نسخ رابط المتابعة" /></p>}
        <div className="job-actions">
          <button type="button" className="button" onClick={() => openOrder(saved)}>افتح الطلب</button>
          {chat && link && <a className="button secondary" target="_blank" rel="noreferrer"
            href={whatsappUrl(chat.split("/").at(-1)!, `أهلًا ${name}، سجّلنا طلبك ${saved.number} بإجمالي ${egp(saved.total ?? "0")}.\nتابعه ووافق على المعاينة من هنا:\n${link}`)}>
            <WhatsAppIcon size={18} />ابعته للعميل على واتساب</a>}
          <button type="button" className="text-link" onClick={close}>سجّل طلب تاني</button>
        </div>
        {error && <p role="alert" className="error">{error}</p>}
      </section>
    );
  }
  return (
    <form className="stack staff-order" aria-label={asQuote ? "عرض سعر جديد" : "طلب جديد"} onSubmit={(event) => { event.preventDefault(); void save(); }}>
      {(quote || lead || repeat) && <section className="panel stack">
        <div className="row between">
          <h2>{quote ? "حوّل العرض المقبول لطلب" : repeat ? <>كرّر الطلب <bdi dir="ltr">{repeat.number}</bdi></> : asQuote ? "عرض سعر من طلب واتساب" : "طلب من واتساب"}</h2>
          <button type="button" className="text-link" disabled={busy} onClick={close}>سيبه وابدأ من الأول</button>
        </div>
        {quote && <QuoteSummary quote={quote} />}
        {lead && <p className="muted">{lead.code && <>كود الطلب <bdi dir="ltr">{lead.code}</bdi> · </>}راجع الكلام اللي اتفقتوا عليه في الشات، وكمّل الناقص.{lead.preliminaryPrice && " السعر المكتوب مبدئي، راجعه قبل ما تسجّل."}</p>}
        <DesignFileLinks files={lead?.files} missing={lead?.filesMissing} names={lead?.lines?.map((line) => line.name)} />
        {repeat && <p className="muted">دي بيانات المرة اللي فاتت بسعرها. راجع السعر قبل ما تسجّل.</p>}
      </section>}

      <fieldset className="panel stack" disabled={busy}>
        <legend className="sr-only">العميل</legend>
        <h2 aria-hidden>العميل</h2>
        <div className="editor-grid">
          <label className="field">اسم العميل<input required minLength={2} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label className="field">رقم الموبايل<input required dir="ltr" type="tel" inputMode="tel" placeholder="01xxxxxxxxx" value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
          <label className="field">المحافظة
            <select required={asQuote} value={governorate} onChange={(event) => setGovernorate(event.target.value)}>
              <option value="">اختار المحافظة</option>
              {GOVERNORATES.map((item) => <option key={item}>{item}</option>)}
            </select></label>
          {!asQuote && delivery !== "pickup" && <label className="field">العنوان بالتفصيل
            <input required minLength={10} maxLength={500} placeholder="المنطقة، الشارع، رقم العمارة والدور" value={address} onChange={(event) => setAddress(event.target.value)} /></label>}
          {!asQuote && <label className="field">عرفنا منين؟
            <select value={cameFrom} onChange={(event) => setSource(event.target.value as CustomerSource)}>
              {!cameFrom && <option value="">اختار لو تعرف</option>}
              {Object.entries(customerSources).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select></label>}
        </div>
      </fieldset>

      {!quote && <fieldset className="panel stack" disabled={busy}>
        <legend className="sr-only">المطلوب</legend>
        <h2 aria-hidden>طالب إيه؟</h2>
        {lines.map((line, index) => (
          <div className="staff-line" key={line.id} role="group" aria-label={`البند ${index + 1}`}>
            <label className="field staff-line-name">البند<input required minLength={2} maxLength={120} placeholder="مثلًا: يافطة محل" value={line.title} onChange={(event) => change(line.id, { title: event.target.value })} /></label>
            <label className="field staff-line-name">المواصفات<input maxLength={4000} placeholder="المقاس والخامة والتشطيب" value={line.options} onChange={(event) => change(line.id, { options: event.target.value })} /></label>
            <label className="field">الكمية<input required dir="ltr" inputMode="numeric" value={line.quantity}
              onChange={(event) => { const value = plainNumber(event.target.value); if (/^\d{0,8}$/.test(value)) change(line.id, { quantity: value }); }} /></label>
            <label className="field">{asQuote ? "السعر (لو معروف)" : "السعر كله"}<MoneyInput required={!asQuote} value={line.price} onChange={(price) => change(line.id, { price })} /></label>
            <button type="button" className="admin-icon-button" aria-label={`شيل ${line.title || `البند ${index + 1}`}`} onClick={() => setLines(lines.filter((item) => item.id !== line.id))}><Trash2 size={18} aria-hidden /></button>
          </div>
        ))}
        {lines.length < (asQuote ? 8 : 20) && <>
          <SearchAdd title={lines.length ? "ضيف منتج تاني" : "اختار المنتج"} items={products.map(({ id, name: label }) => ({ id, label }))} placeholder="ابحث عن منتج…"
            missing="اكتبه بإيدك من الزرار اللي تحت."
            onAdd={(id) => setLines([...lines, newLine({ product: id, title: products.find((item) => item.id === id)?.name ?? "" })])} />
          <button type="button" className="chip-button staff-custom" onClick={() => setLines([...lines, newLine()])}>اكتب حاجة مش في القايمة</button>
        </>}
      </fieldset>}

      {!asQuote && <fieldset className="panel stack" disabled={busy}>
        <legend className="sr-only">الفلوس والتوصيل</legend>
        <h2 aria-hidden>الفلوس والتوصيل</h2>
        {quote && !quote.offerAmounts && lines.length > 1 && <div className="editor-grid">
          {lines.map((line) => <label className="field" key={line.id}>سعر {line.title} × {line.quantity}<MoneyInput required value={line.price} onChange={(price) => change(line.id, { price })} /></label>)}
        </div>}
        <div className="editor-grid">
          <label className="field">التوصيل على مين؟
            <select value={delivery} disabled={Number(freight) > 0} onChange={(event) => setDelivery(event.target.value as DeliveryWay)}>
              {Object.entries(deliveryWays).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
          {delivery === "paid" && <label className="field">مبلغ التوصيل<MoneyInput required readOnly={Number(freight) > 0} value={shipping} onChange={setShipping} /></label>}
          {lead?.coupon && <label className="field">خصم كود {lead.coupon.code}<MoneyInput value={discount} onChange={setDiscount} /></label>}
          <label className="field">العربون المتفق عليه<MoneyInput placeholder="سيبه فاضي لو مفيش" value={deposit} onChange={setDeposit} /></label>
        </div>
        <p className="staff-total">الإجمالي <strong><bdi>{egp(total / 100)}</bdi></strong>
          {Number(deposit) > 0 && total >= cents(deposit) && <small>الباقي بعد العربون <bdi>{egp((total - cents(deposit)) / 100)}</bdi></small>}</p>
        {discountTooBig && <p className="error" role="status">الخصم لازم يكون أقل من سعر المطبوعات.</p>}
        {deliveryTooBig && <p className="error" role="status">مبلغ التوصيل لازم يكون أقل من إجمالي العرض.</p>}
        {gap !== 0 && <p className="error" role="status">العميل وافق على {egp(quote!.offer!.total)}. المبالغ هنا {gap > 0 ? "أقل" : "أكتر"} بـ {egp(Math.abs(gap) / 100)}.</p>}
      </fieldset>}

      <fieldset className="panel stack" disabled={busy}>
        <legend className="sr-only">{asQuote ? "ملاحظات" : "التنفيذ"}</legend>
        <h2 aria-hidden>{asQuote ? "ملاحظات" : "التنفيذ"}</h2>
        {!asQuote && <Picks legend="التصميم" name={`design-${key}`} options={designStates} value={design} onChange={setDesign} />}
        {!asQuote && lines.map((line) => (
          <label className="upload-box staff-file" key={line.id}>
            <span>ملف {line.title || "التصميم"} <small>اختياري</small></span>
            <input type="file" className="picker-input" accept=".pdf,.ai,.psd,.png,.jpg,.jpeg" onChange={(event) => { void attach(line.id, event.target.files?.[0]); event.target.value = ""; }} />
            <span className="picker-action">{line.file ? "غيّر الملف" : "اختار الملف"}</span>
            {line.file && <small role="status"><bdi>{line.file.name}</bdi></small>}
          </label>
        ))}
        <div className="editor-grid">
          {!asQuote && <label className="field">يجهز إمتى؟<input type="date" min={shopDay()} value={due} onChange={(event) => setDue(event.target.value)} /></label>}
          <label className="field">{asQuote ? "شروط العرض" : "ملاحظات للفريق"}<textarea rows={2} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
        </div>
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      {asQuote && total > 0 && <p className="staff-total">الإجمالي <strong><bdi>{egp(total / 100)}</bdi></strong>{lead && leadAmountNote(lead) && <small className="muted"> {leadAmountNote(lead)}</small>}</p>}
      <div className="job-actions">
        <button className="button" disabled={busy || gap !== 0 || deliveryTooBig || discountTooBig}>{busy ? "بنسجّل…" : asQuote ? "افتح العرض وسعّره" : `سجّل الطلب${total ? ` — ${egp(total / 100)}` : ""}`}</button>
      </div>
    </form>
  );
}
