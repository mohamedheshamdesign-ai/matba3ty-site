"use client";

// «الإعلانات والتتبّع»: the numbers of each ad platform, what is reported to
// them, and proof that it arrives. Every change saves itself. A token goes in
// and never comes back: the page only knows that one is saved.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { api, counted, egp } from "@/lib/client";
import { campaignKinds, campaignLink, campaignProblem, campaignSources, cleanCampaign } from "@/lib/tracking/campaigns";
import { ownVisits, saveOwnVisits } from "@/lib/tracking/consent";
import {
  cleanId, hasServer, idPatterns, manyIds, verificationToken,
  type ConsentMode, type LabelEvent, type PlatformId, type SaleMoment, type ServerPlatform, type TrackEvent, type TrackingSettings, type VerifySite,
} from "@/lib/tracking/settings";
import type { TrackingAdminData } from "@/lib/tracking/admin";
import { qrPath } from "@/lib/qr";
import { ask } from "./confirm-dialog";
import { CopyButton } from "./tracking";

type Change = (edit: (settings: TrackingSettings) => TrackingSettings) => void;
type Help = { name: string; number: string; example: string; where: string; link: string; token?: string; tokenWhere?: string };
const help: Record<PlatformId, Help> = {
  meta: { name: "فيسبوك وإنستجرام (Meta)", number: "رقم البيكسل", example: "1234567890123456", link: "https://business.facebook.com/events_manager2",
    where: "افتح Events Manager، اختار مصدر البيانات بتاع الموقع، والرقم مكتوب تحت اسمه.",
    token: "توكن Conversions API", tokenWhere: "من نفس المكان: Settings، وبعدها Conversions API، وبعدها Generate access token." },
  ga4: { name: "Google Analytics 4", number: "رقم القياس", example: "G-ABC1234567", link: "https://analytics.google.com/",
    where: "افتح Admin، وبعدها Data streams، ودوس على موقعك. الرقم بيبدأ بـ G-.",
    token: "سر Measurement Protocol", tokenWhere: "من نفس صفحة الـ Data stream: Measurement Protocol API secrets، وبعدها Create." },
  google_ads: { name: "إعلانات جوجل (Google Ads)", number: "رقم التحويل", example: "AW-123456789", link: "https://ads.google.com/aw/conversions",
    where: "افتح Goals، وبعدها Conversions، وافتح التحويل، وبعدها Tag setup. الرقم بيبدأ بـ AW-." },
  tiktok: { name: "تيك توك", number: "كود البيكسل", example: "C4ABCDEFGHIJKLMNOPQR", link: "https://ads.tiktok.com/i18n/events_manager",
    where: "افتح Tools، وبعدها Events، واختار الموقع. الكود مكتوب تحت اسم البيكسل.",
    token: "توكن Events API", tokenWhere: "من صفحة البيكسل نفسها: Settings، وبعدها Generate access token." },
  snapchat: { name: "سناب شات", number: "رقم البيكسل", example: "12345678-abcd-1234-abcd-1234567890ab", link: "https://ads.snapchat.com/",
    where: "افتح Events Manager، ودوس على البيكسل. الرقم في أول الصفحة.",
    token: "توكن Conversions API", tokenWhere: "افتح Business Details، وفي Conversions API Tokens دوس Generate token." },
  gtm: { name: "Google Tag Manager", number: "رقم الكونتينر", example: "GTM-ABC1234", link: "https://tagmanager.google.com/",
    where: "الرقم مكتوب فوق جنب اسم الموقع، وبيبدأ بـ GTM-." },
  clarity: { name: "Microsoft Clarity", number: "رقم المشروع", example: "abcd1234ef", link: "https://clarity.microsoft.com/projects",
    where: "افتح المشروع، وبعدها Settings، وبعدها Overview، وانسخ Project ID." },
  pinterest: { name: "بنترست", number: "رقم التاج", example: "2612345678901", link: "https://ads.pinterest.com/", where: "افتح Ads، وبعدها Conversions، والرقم اسمه Tag ID." },
  linkedin: { name: "لينكدإن", number: "Partner ID", example: "1234567", link: "https://www.linkedin.com/campaignmanager/", where: "افتح Analyze، وبعدها Insight Tag." },
  x: { name: "إكس (تويتر)", number: "Pixel ID", example: "o1abc", link: "https://ads.x.com/", where: "افتح Tools، وبعدها Events Manager." },
  microsoft: { name: "إعلانات مايكروسوفت (Bing)", number: "Tag ID", example: "12345678", link: "https://ads.microsoft.com/", where: "افتح Tools، وبعدها UET tag." },
};
const mainPlatforms: PlatformId[] = ["meta", "ga4", "google_ads", "tiktok", "snapchat", "clarity"];
const otherPlatforms: PlatformId[] = ["pinterest", "linkedin", "x", "microsoft"];

const events: { key: TrackEvent; name: string; when: string }[] = [
  { key: "page_view", name: "فتح صفحة", when: "أي صفحة عامة في المتجر. جوجل وClarity ولينكدإن وإكس بيعدّوا الصفحات لوحدهم، والزرار ده مش بيقفلهم" },
  { key: "view_list", name: "شاف قايمة منتجات", when: "فتح تصنيف أو نتيجة بحث" },
  { key: "view_product", name: "شاف منتج", when: "فتح صفحة منتج" },
  { key: "customize", name: "غيّر اختيار", when: "أول مرة يغيّر اختيار في المنتج" },
  { key: "search", name: "بحث", when: "كلمة البحث، من غير أرقام موبايل" },
  { key: "add_to_cart", name: "أضاف للسلة", when: "داس «أضف إلى السلة»" },
  { key: "begin_checkout", name: "بدأ يكمّل الطلب", when: "كتب أول حاجة في بيانات السلة" },
  { key: "lead", name: "بعت طلب على واتساب", when: "داس «أكد على واتساب» ومعاه طلب" },
  { key: "contact", name: "سأل على واتساب", when: "فتح واتساب بسؤال من غير طلب" },
  { key: "quote_request", name: "طلب عرض سعر", when: "بعت نموذج عرض السعر" },
  { key: "purchase", name: "بيعة", when: "مرة واحدة لكل طلب، من السيرفر بس. لإعلانات جوجل: اربطها بـ Analytics من عند جوجل، واستورد منه purchase" },
  { key: "refund", name: "بيعة اتلغت", when: "طلب اتلغى بعد ما اتحسب بيعة" },
];
const eventName = (key: string) => events.find((item) => item.key === key)?.name ?? key;
const labelNames: Record<LabelEvent, string> = {
  lead: "طلب على واتساب", quote_request: "طلب عرض سعر", add_to_cart: "أضاف للسلة", begin_checkout: "بدأ يكمّل الطلب", contact: "سؤال على واتساب",
};
const sites: { key: VerifySite; name: string; hint: string }[] = [
  { key: "meta", name: "Meta", hint: "Business Settings، وبعدها Domains" },
  { key: "google", name: "Google Search Console", hint: "اختار HTML tag" },
  { key: "bing", name: "Bing Webmaster", hint: "اختار HTML Meta Tag" },
  { key: "pinterest", name: "Pinterest", hint: "Settings، وبعدها Claimed accounts" },
  { key: "tiktok", name: "TikTok", hint: "Business Center، وبعدها Domains. لو اداك سجل TXT، ده بيتحط عند شركة الدومين مش هنا" },
];

const ago = (iso: string) => {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "دلوقتي";
  if (minutes < 60) return `من ${counted(minutes, "دقيقة", "دقيقتين", "دقايق", "دقيقة")}`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `من ${counted(hours, "ساعة", "ساعتين", "ساعات", "ساعة")}`;
  return `من ${counted(Math.round(hours / 24), "يوم", "يومين", "أيام", "يوم")}`;
};
function useNow() {
  // Times are read on this device, so the server never writes its own.
  return useSyncExternalStore(() => () => undefined, () => true, () => false);
}

const tabs = [
  ["platforms", "المنصات"], ["events", "الأحداث"], ["domains", "إثبات الدومين"], ["feeds", "كتالوج المنتجات"],
  ["privacy", "الخصوصية"], ["log", "السجل"], ["links", "روابط الحملات"],
] as const;
type TabKey = (typeof tabs)[number][0];

export function AdsTracking() {
  const [data, setData] = useState<TrackingAdminData>();
  const [settings, setSettings] = useState<TrackingSettings>();
  const [tab, setTab] = useState<TabKey>("platforms");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<"" | "saving" | "saved">("");
  const version = useRef(""), latest = useRef<TrackingSettings>(undefined), queue = useRef(Promise.resolve());

  const load = useCallback(async (keepTyped = false) => {
    try {
      const fresh = await api<TrackingAdminData>("admin/tracking", undefined, "GET");
      setData(fresh);
      if (keepTyped) return;
      version.current = fresh.version;
      latest.current = fresh.settings;
      setSettings(fresh.settings);
      setError("");
    } catch (cause) { setError((cause as Error).message); }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const change: Change = useCallback((edit) => {
    if (!latest.current) return;
    const next = edit(latest.current);
    latest.current = next;
    setSettings(next);
    setSaved("saving");
    // One save at a time, always with the newest version of the page.
    queue.current = queue.current.then(async () => {
      if (latest.current !== next) return;
      try {
        const answer = await api<{ settings: TrackingSettings; version: string }>("admin/tracking", { settings: next, version: version.current }, "PATCH");
        version.current = answer.version;
        if (latest.current === next) { setSaved("saved"); setError(""); }
      } catch (cause) {
        setSaved("");
        await load();
        setError((cause as Error).message);
      }
    });
  }, [load]);

  if (!data || !settings) return error
    ? <div className="stack"><p className="error" role="alert">{error}</p><button type="button" className="button secondary" onClick={() => void load()}>جرّب تاني</button></div>
    : <p className="muted" role="status">بنحمّل الإعدادات…</p>;
  const part = { data, settings, change, reload: load };
  return (
    <div className="stack ads">
      <nav className="admin-tabs" aria-label="أجزاء الإعلانات والتتبّع">
        {tabs.map(([key, name]) => <button type="button" key={key} aria-current={tab === key ? "page" : undefined} onClick={() => { setTab(key); if (key === "log" || key === "platforms") void load(true); }}>{name}</button>)}
      </nav>
      <p className="ads-saved" role="status">{saved === "saving" ? "بيتحفظ…" : saved === "saved" ? "اتحفظ. هيظهر في المتجر خلال دقيقة." : "كل تغيير بيتحفظ لوحده."}</p>
      {error && <p className="error" role="alert">{error}</p>}
      {tab === "platforms" && <Platforms {...part} />}
      {tab === "events" && <Events {...part} />}
      {tab === "domains" && <Domains {...part} />}
      {tab === "feeds" && <Feeds data={data} />}
      {tab === "privacy" && <Privacy {...part} />}
      {tab === "log" && <Log data={data} reload={load} />}
      {tab === "links" && <Links data={data} />}
    </div>
  );
}
type Part = { data: TrackingAdminData; settings: TrackingSettings; change: Change; reload: (keepTyped?: boolean) => Promise<void> };

/** A field that saves when you leave it, and says at once what is wrong. */
function Field({ label, hint, value, example, check, save, ltr = true }: {
  label: ReactNode; hint?: ReactNode; value: string; example?: string; ltr?: boolean;
  /** The clean text to save, or the reason it cannot be. */
  check?: (text: string) => { value: string } | { problem: string }; save: (value: string) => void;
}) {
  const [typed, setTyped] = useState<string>();
  const [problem, setProblem] = useState("");
  const leave = () => {
    if (typed === undefined || typed === value) { setTyped(undefined); return setProblem(""); }
    const answer = check ? check(typed) : { value: typed.trim() };
    if ("problem" in answer) return setProblem(answer.problem);
    setProblem("");
    setTyped(undefined);
    if (answer.value !== value) save(answer.value);
  };
  return (
    <label className="field">{label}
      <input type="text" dir={ltr ? "ltr" : undefined} value={typed ?? value} placeholder={example} autoComplete="off" spellCheck={false} aria-invalid={problem ? true : undefined}
        onChange={(event) => setTyped(event.target.value)} onBlur={leave} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
      {problem ? <small className="ads-problem" role="alert">{problem}</small> : hint && <small>{hint}</small>}
    </label>
  );
}

function Platforms({ data, settings, change, reload }: Part) {
  const gtmOnly = settings.route === "gtm";
  const shown = gtmOnly ? (["gtm"] as PlatformId[]) : mainPlatforms;
  const tokens = Object.values(settings.platforms).some((item) => item.enabled);
  return (
    <>
      <div className="panel">
        <h2>المتجر يكلّم المنصات إزاي؟</h2>
        <div className="queue-links" role="group" aria-label="طريقة الربط">
          <button type="button" aria-pressed={!gtmOnly} disabled={!data.owner} onClick={() => change((now) => ({ ...now, route: "direct" }))}>ربط مباشر</button>
          <button type="button" aria-pressed={gtmOnly} disabled={!data.owner} onClick={() => change((now) => ({ ...now, route: "gtm" }))}>GTM بس</button>
        </div>
        <p className="muted">{gtmOnly
          ? "كل المنصات لازم تتركّب جوه GTM نفسه، والسيرفر مش هيبعت حاجة، يعني «بيعة» مش هتوصل للمنصات. لو مش متعود على GTM اختار «ربط مباشر»."
          : "حط رقم كل منصة هنا وخلاص. GTM مقفول في الوضع ده، عشان نفس الزيارة ما تتحسبش مرتين."}{!data.owner && " الاختيار ده بيغيّره صاحب المطبعة بس."}</p>
      </div>
      {tokens && !gtmOnly && (!data.keyReady || !data.tablesReady) && <div className="notice">
        <strong>قياس المتصفح شغّال، وقياس السيرفر لسه.</strong>{" "}
        {!data.tablesReady && "جداول التتبّع لسه مش متضافة في قاعدة البيانات. "}{!data.keyReady && "مفتاح قفل التوكنات لسه مش متضاف في الاستضافة. "}
        من غيرهم التوكنات والسجل و«بيعة» مش هيشتغلوا.
      </div>}
      {shown.map((id) => <Platform key={id} id={id} data={data} settings={settings} change={change} reload={reload} />)}
      {!gtmOnly && <details className="ads-more"><summary>منصات تانية</summary>
        <div className="stack">{otherPlatforms.map((id) => <Platform key={id} id={id} data={data} settings={settings} change={change} reload={reload} />)}</div>
      </details>}
    </>
  );
}
function Status({ id, data, settings }: { id: PlatformId } & Pick<Part, "data" | "settings">) {
  const now = useNow(), item = settings.platforms[id], state = data.states[id];
  if (!item.ids.length) return <span className="ads-state">مش مربوط</span>;
  if (!item.enabled) return <span className="ads-state">مقفول</span>;
  if (state?.problem) return <span className="ads-state bad">فيه مشكلة: {state.problem}</span>;
  if (state?.last && now) return <span className="ads-state good">شغّال، آخر حدث {ago(state.last)}</span>;
  // These three tell us nothing back, so «no event yet» would never change.
  if (id === "linkedin" || id === "x") return <span className="ads-state">مربوط. النتيجة بتظهر في المنصة نفسها</span>;
  if (id === "google_ads" && !Object.values(settings.labels).some(Boolean)) return <span className="ads-state wait">مربوط. حط Label عشان جوجل يحسب التحويلات</span>;
  return <span className="ads-state wait">مربوط، لسه مفيش حدث</span>;
}
function Platform({ id, data, settings, change, reload }: { id: PlatformId } & Part) {
  const item = settings.platforms[id], about = help[id], many = manyIds.includes(id);
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const set = (next: Partial<typeof item>) => change((now) => ({ ...now, platforms: { ...now.platforms, [id]: { ...now.platforms[id], ...next } } }));
  const check = (at: number) => (text: string) => {
    const clean = cleanId(id, text);
    if (!clean) return { value: "" };
    if (!idPatterns[id].test(clean)) return { problem: `الرقم ده شكله مش مظبوط. المفروض يبقى زي ${about.example}.` };
    return item.ids.some((other, index) => index !== at && other === clean) ? { problem: "الرقم ده متضاف قبل كده." } : { value: clean };
  };
  const save = (at: number) => (value: string) => {
    const ids = [...item.ids];
    if (value) ids[at] = value; else ids.splice(at, 1);
    setMore(false);
    // The first number typed means «use it»; removing the last one stops it.
    set({ ids, enabled: ids.length ? item.enabled || !item.ids.length : false });
  };
  const locked = (id === "gtm" || id === "clarity") && !data.owner;
  const slots = item.ids.length && !(many && more) ? item.ids : [...item.ids, ""];
  const show = open || item.enabled;
  return (
    <section className="panel ads-platform" aria-label={about.name}>
      <header>
        <div><h2>{about.name}</h2><Status id={id} data={data} settings={settings} /></div>
        {item.ids.length
          ? <input type="checkbox" role="switch" aria-label={`تشغيل ${about.name}`} disabled={locked} checked={item.enabled} onChange={(event) => { setOpen(true); set({ enabled: event.target.checked }); }} />
          : <button type="button" className="button secondary" disabled={locked} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "إخفاء" : "اربط"}</button>}
      </header>
      {locked && <p className="muted">{id === "gtm" ? "GTM بيغيّره صاحب المطبعة بس، لأن أي كود بيتكتب جواه بيشتغل في المتجر."
        : "Clarity بيغيّره صاحب المطبعة بس، لأنه بيسجّل شكل الشاشة عند الزائر."}</p>}
      {!locked && (show || (item.ids.length > 0 && open)) && <div className="ads-fields">
        {slots.map((value, at) => <div className="ads-number" key={at}>
          <Field label={at ? `${about.number} (${at + 1})` : about.number} value={value} example={about.example} check={check(at)} save={save(at)}
            hint={at ? undefined : <>{about.where} <a className="text-link" href={about.link} target="_blank" rel="noreferrer">افتح الصفحة</a></>} />
          {hasServer(id) && about.token && value && <Token id={id} account={value} about={about} data={data} reload={reload} />}
        </div>)}
        {many && item.ids.length > 0 && item.ids.length < 5 && !more && <button type="button" className="text-link" onClick={() => setMore(true)}>ضيف رقم تاني</button>}
        {(id === "meta" || id === "tiktok") && item.ids.length > 0 && <Field label="كود الاختبار (اختياري)" value={settings.testCodes[id]} example="TEST12345"
          hint="لزرار «اختبر» بس، عشان التجربة تظهر في شاشة الاختبار وما تتحسبش. الأحداث الحقيقية مش بتستخدمه."
          check={(text) => /^$|^[A-Za-z0-9]{4,30}$/.test(text.trim()) ? { value: text.trim() } : { problem: "حروف إنجليزي وأرقام بس." }}
          save={(value) => change((now) => ({ ...now, testCodes: { ...now.testCodes, [id]: value } }))} />}
        {id === "google_ads" && item.ids.length > 0 && <div className="ads-labels">
          <p className="muted">كل تحويل في جوجل له «Label». حط بتاع اللحظات اللي عايز جوجل يحسبها، والباقي سيبه فاضي.</p>
          {(Object.keys(labelNames) as LabelEvent[]).map((key) => <Field key={key} label={labelNames[key]} value={settings.labels[key]} example="AbC-D_efG-h12"
            check={(text) => /^$|^[A-Za-z0-9_-]{6,40}$/.test(text.trim()) ? { value: text.trim() } : { problem: "انسخ الـ Label زي ما هو، من غير AW-." }}
            save={(value) => change((now) => ({ ...now, labels: { ...now.labels, [key]: value } }))} />)}
        </div>}
        {!hasServer(id) && item.ids.length > 0 && <p className="muted">المنصة دي بتقيس من متصفح الزائر بس. عشان تجربها: افتح المتجر، ووافق على القياس، وبعدها بص في موقع المنصة نفسه.</p>}
        {id === "clarity" && item.ids.length > 0 && <p className="muted">Clarity بيسجّل شكل استخدام الصفحات. خلّي «Masking» على Strict في إعداداته، عشان ما يصوّرش اللي العميل بيكتبه.</p>}
        {id === "ga4" && item.ids.length > 0 && <p className="muted">في الـ Data stream سيب «Page changes based on browser history events» شغّالة، هي اللي بتعدّ الصفحات.</p>}
      </div>}
    </section>
  );
}

function Token({ id, account, about, data, reload }: { id: ServerPlatform; account: string; about: Help; data: TrackingAdminData; reload: Part["reload"] }) {
  const now = useNow(), saved = data.secrets.find((item) => item.platform === id && item.account === account);
  const [writing, setWriting] = useState(false);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<{ ok: boolean; message: string }>();
  const run = async (work: () => Promise<{ ok: boolean; message: string }>) => {
    setBusy(true);
    try { setAnswer(await work()); } catch (cause) { setAnswer({ ok: false, message: (cause as Error).message }); }
    await reload(true);
    setBusy(false);
  };
  if (!data.owner) return <p className="muted">{about.token}: {saved ? "محفوظ" : "مش محفوظ"}. بيغيّره صاحب المطبعة بس.</p>;
  const ready = data.keyReady && data.tablesReady;
  return (
    <div className="ads-token">
      {saved && !writing ? <p>
        <strong>{about.token}</strong> محفوظ، آخره <bdi dir="ltr">…{saved.last4}</bdi>{now && <> · {ago(saved.updatedAt)}</>}
        {!saved.opens && <span className="ads-problem"> المفتاح اتغيّر ومش قادرين نفتحه. حط التوكن تاني.</span>}
      </p> : (writing || !saved) && <label className="field">{about.token}
        <input type="password" dir="ltr" autoComplete="off" value={token} disabled={!ready || busy} onChange={(event) => setToken(event.target.value)} />
        <small>{ready ? <>{about.tokenWhere} بعد الحفظ مش هيظهر تاني لأي حد.</> : "هيتفتح بعد إضافة جداول التتبّع ومفتاح القفل."}</small>
      </label>}
      <div className="row">
        {(writing || !saved) && <button type="button" className="button" disabled={!ready || busy || token.trim().length < 8} onClick={() => void run(async () => {
          await api("admin/tracking/secret", { platform: id, account, token: token.trim() }, "PUT");
          setToken(""); setWriting(false);
          return { ok: true, message: "التوكن اتحفظ، ومش هيظهر تاني." };
        })}>احفظ التوكن</button>}
        {writing && <button type="button" className="text-link" onClick={() => { setWriting(false); setToken(""); }}>إلغاء</button>}
        {saved && !writing && <>
          <button type="button" className="button secondary" disabled={busy} onClick={() => void run(() => api("admin/tracking/test", { platform: id, account }))}>اختبر</button>
          <button type="button" className="text-link" disabled={busy} onClick={() => { setAnswer(undefined); setWriting(true); }}>غيّره</button>
          <button type="button" className="text-link" disabled={busy} onClick={async () => {
            if (!(await ask({ title: `تشيل توكن ${about.name}؟`, effect: "السيرفر هيبطّل يبعت له، وعشان يرجع لازم تحط توكن جديد.", yes: "شيل التوكن", danger: true }))) return;
            void run(async () => { await api("admin/tracking/secret", { platform: id, account }, "DELETE"); return { ok: true, message: "التوكن اتشال." }; });
          }}>شيله</button>
        </>}
      </div>
      {answer && <p className={answer.ok ? "ads-state good" : "ads-problem"} role="status">{answer.message}</p>}
    </div>
  );
}

const moments: { key: SaleMoment; name: string; when: string }[] = [
  { key: "confirmed", name: "لما نأكده", when: "الطلب اتسجّل من فريقك أو اتحرّك بعد «جديد»" },
  { key: "production", name: "لما يدخل الطباعة", when: "أول ما حالته تبقى «طباعة»" },
  { key: "delivered", name: "لما يتسلّم", when: "أدق رقم، بس بيوصل للإعلان متأخر" },
];
function Events({ settings, change }: Part) {
  return (
    <>
      <fieldset className="panel ads-choice"><legend>إمتى نعتبر الطلب بيعة؟</legend>
        {moments.map(({ key, name, when }) => <label key={key}><input type="radio" name="sale-moment" checked={settings.saleMoment === key} onChange={() => change((now) => ({ ...now, saleMoment: key }))} /><span><strong>{name}</strong><small>{when}</small></span></label>)}
      </fieldset>
      <div className="panel"><label className="ads-line"><span><strong>ابعت قيمة الأسعار المبدئية للإعلانات</strong><small>مقفول: المنصات بتعرف إن فيه طلب من غير قيمته، لحد ما تعتمد سعر المنتج.</small></span>
        <input type="checkbox" role="switch" checked={settings.sendPreliminaryValue} onChange={(event) => change((now) => ({ ...now, sendPreliminaryValue: event.target.checked }))} /></label></div>
      <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr><th>اللحظة</th><th>بتتبعت إمتى</th><th>بيتبعت؟</th></tr></thead>
        <tbody>{events.map(({ key, name, when }) => <tr key={key}>
          <td data-label="اللحظة"><strong>{name}</strong></td><td data-label="بتتبعت إمتى">{when}</td>
          <td data-label="بيتبعت؟"><input type="checkbox" role="switch" aria-label={`ابعت ${name}`} checked={settings.events[key]} onChange={(event) => change((now) => ({ ...now, events: { ...now.events, [key]: event.target.checked } }))} /></td>
        </tr>)}</tbody>
      </table></div>
    </>
  );
}

function Domains({ settings, change }: Part) {
  return <div className="panel">
    <p className="muted">كل موقع بيطلب منك تثبت إن matba3ty.store بتاعك. الصق الكود، أو الصق سطر الـ meta كله وهناخد منه الكود بس.</p>
    {sites.map(({ key, name, hint }) => <Field key={key} label={name} hint={hint} value={settings.verify[key]} example="<meta name=… content=… />"
      check={(text) => { const token = verificationToken(key, text); return token === null ? { problem: "ده مش كود الموقع ده. انسخ سطر الـ meta بتاعه زي ما هو." } : { value: token }; }}
      save={(value) => change((now) => ({ ...now, verify: { ...now.verify, [key]: value } }))} />)}
  </div>;
}

const SHOWN = 20;
function Feeds({ data }: { data: TrackingAdminData }) {
  const [reason, setReason] = useState(""), [find, setFind] = useState("");
  const base = window.location.origin, { included, left } = data.feed;
  const listed = left.filter((item) => (!reason || item.reason === reason) && item.name.includes(find.trim()));
  const groups = [...new Set(left.map((item) => item.reason))].map((name) => ({ name, count: left.filter((item) => item.reason === name).length }));
  return (
    <>
      <div className="panel">
        <h2>{included ? `${counted(included, "منتج واحد", "منتجين", "منتجات", "منتج")} جوه الكتالوج` : "لسه مفيش ولا منتج جوه الكتالوج"}</h2>
        <p className="muted">المنتج بيدخل لوحده لما يبقى ظاهر في المتجر، وسعره معتمد، وصورته صح ومش متكررة. بيتحدّث خلال خمس دقايق من أي تغيير.</p>
        {([["Meta", "meta.csv"], ["TikTok", "tiktok.csv"], ["Google", "google.xml"]] as const).map(([name, file]) => <div className="ads-copy" key={file}>
          <strong>{name}</strong><bdi dir="ltr">{`${base}/feeds/${file}`}</bdi><CopyButton value={`${base}/feeds/${file}`} label={`انسخ رابط ${name}`} />
        </div>)}
        <p className="notice"><strong>قبل ما تبدأ مع جوجل:</strong> سياسة Google Merchant Center بتطلب إن الطلب يخلص جوه الموقع نفسه، وعندنا بيخلص على واتساب، فالأغلب هيرفض المتجر. ابدأ بميتا وتيك توك. <a className="text-link" href="https://support.google.com/merchants/answer/10249082" target="_blank" rel="noreferrer">سياسة جوجل</a></p>
      </div>
      {left.length > 0 && <>
        <h2>{counted(left.length, "منتج واحد", "منتجين", "منتجات", "منتج")} برّه، وده السبب</h2>
        <div className="queue-links" role="group" aria-label="السبب">
          <button type="button" aria-pressed={!reason} onClick={() => setReason("")}>الكل <strong>{left.length}</strong></button>
          {groups.map(({ name, count }) => <button type="button" key={name} aria-pressed={reason === name} onClick={() => setReason(name)}>{name} <strong>{count}</strong></button>)}
        </div>
        <label className="field">ابحث عن منتج<input type="search" value={find} onChange={(event) => setFind(event.target.value)} /></label>
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>المنتج</th><th>السبب</th></tr></thead>
          <tbody>{listed.slice(0, SHOWN).map((item) => <tr key={item.id}><td data-label="المنتج"><strong>{item.name}</strong></td><td data-label="السبب">{item.reason}</td></tr>)}</tbody></table></div>
        {listed.length > SHOWN && <p className="muted">ظاهر أول {SHOWN} من {listed.length}. ابحث أو اختار سبب.</p>}
        {!listed.length && <p className="admin-empty">مفيش منتج بالاسم ده هنا.</p>}
      </>}
    </>
  );
}

const consents: { key: ConsentMode; name: string; when: string }[] = [
  { key: "ask", name: "اسأل الزائر", when: "شريط صغير فيه «موافق» و«لأ شكرًا». مفيش حاجة بتتحمّل قبل الموافقة." },
  { key: "always", name: "شغّال من غير سؤال", when: "القياس بيبدأ على طول، والزائر يقدر يقفله من آخر الصفحة." },
  { key: "off", name: "مقفول", when: "مفيش أي قياس، ومفيش سؤال." },
];
function Privacy({ data, settings, change }: Part) {
  const mine = useSyncExternalStore(() => () => undefined, () => ownVisits(document.cookie), () => false);
  const [own, setOwn] = useState<boolean>();
  return (
    <>
      <fieldset className="panel ads-choice" disabled={!data.owner}><legend>القياس يبدأ إزاي؟</legend>
        {!data.owner && <p className="muted">الاختيار ده بيغيّره صاحب المطبعة بس.</p>}
        {consents.map(({ key, name, when }) => <label key={key}><input type="radio" name="consent" checked={settings.consent.mode === key} onChange={async () => {
          if (key === "always" && !(await ask({ title: "تقيس من غير ما الزائر يوافق؟", effect: "بيانات الزيارة هتروح لمنصات الإعلانات من غير موافقة. الالتزام بقوانين الخصوصية وشروط المنصات بيبقى مسؤوليتك.", yes: "كمّل" }))) return;
          change((now) => ({ ...now, consent: { ...now.consent, mode: key } }));
        }} /><span><strong>{name}</strong><small>{when}</small></span></label>)}
      </fieldset>
      <div className="panel">
        <Field ltr={false} label="كلام الشريط" value={settings.consent.text} check={(text) => text.trim().length >= 10 && text.trim().length <= 200 ? { value: text.trim() } : { problem: "من 10 لـ 200 حرف." }}
          save={(text) => change((now) => ({ ...now, consent: { ...now.consent, text } }))} />
        <label className="field">نحتفظ برقم الضغطة على الإعلان قد إيه؟
          <select value={settings.consent.keepDays} onChange={(event) => change((now) => ({ ...now, consent: { ...now.consent, keepDays: Number(event.target.value) } }))}>
            {[...new Set([30, 60, 90, 180, settings.consent.keepDays])].sort((a, b) => a - b).map((days) => <option key={days} value={days}>{days} يوم</option>)}
          </select>
          <small>الرقم ده هو اللي بيربط البيعة بالإعلان اللي جابها. بيتمسح لوحده بعد المدة.</small>
        </label>
      </div>
      <div className="panel"><label className="ads-line"><span><strong>متحسبش زياراتي</strong><small>على المتصفح ده بس. شغّله على موبايلك وجهازك عشان ما تلخبطش الأرقام.</small></span>
        <input type="checkbox" role="switch" checked={own ?? mine} onChange={(event) => { saveOwnVisits(event.target.checked); setOwn(event.target.checked); }} /></label></div>
      <p className="muted">صفحة «الشحن وسياسة الطلبات» بتكتب أسماء المنصات الشغّالة لوحدها. الأحسن محامي يراجع الكلام على قانون حماية البيانات المصري. ده مش رأي قانوني.</p>
    </>
  );
}

const results: Record<string, { name: string; tone: string }> = {
  sent: { name: "وصل", tone: "good" }, failed: { name: "فشل", tone: "bad" }, queued: { name: "مستني يتبعت", tone: "wait" },
  sending: { name: "بيتبعت", tone: "wait" }, skipped: { name: "ما اتبعتش", tone: "" },
};
function Log({ data, reload }: { data: TrackingAdminData; reload: Part["reload"] }) {
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState("");
  const bad = data.log.filter((row) => row.status === "failed"), rows = failed ? bad : data.log;
  if (!data.tablesReady) return <p className="admin-empty">السجل هيبدأ بعد إضافة جداول التتبّع في قاعدة البيانات.</p>;
  if (!data.log.length) return <p className="admin-empty">لسه مفيش أحداث. اربط منصة، وافتح المتجر من متصفح تاني، ووافق على القياس، وضيف منتج للسلة.</p>;
  return (
    <>
      <div className="queue-links" role="group" aria-label="نتيجة الحدث">
        <button type="button" aria-pressed={!failed} onClick={() => setFailed(false)}>الكل <strong>{data.log.length}</strong></button>
        <button type="button" aria-pressed={failed} onClick={() => setFailed(true)}>فشل <strong>{bad.length}</strong></button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="admin-table-wrap"><table className="admin-table ads-log">
        <thead><tr><th>الوقت</th><th>الحدث</th><th>المنصة</th><th>من فين</th><th>النتيجة</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id}>
          <td data-label="الوقت"><bdi>{new Date(row.created_at).toLocaleString("ar-EG-u-nu-latn", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</bdi></td>
          <td data-label="الحدث">{eventName(row.event)}</td>
          <td data-label="المنصة">{help[row.platform as PlatformId]?.name ?? row.platform}</td>
          <td data-label="من فين">{row.channel === "server" ? "السيرفر" : "المتصفح"}</td>
          <td data-label="النتيجة"><span className={`ads-state ${results[row.status].tone}`}>{results[row.status].name}</span>{row.reason && <small>{row.reason}</small>}
            {row.status === "failed" && row.channel === "server" && <button type="button" className="text-link" disabled={busy === row.id} onClick={async () => {
              setBusy(row.id); setError("");
              try { await api("admin/tracking/retry", { id: row.id }); } catch (cause) { setError((cause as Error).message); }
              await reload(true); setBusy(0);
            }}>جرّب تاني</button>}</td>
        </tr>)}</tbody>
      </table></div>
      <p className="muted">آخر 200 حدث، من غير أي بيانات عملاء. هنا الإضافة للسلة والطلبات والبيع بس. فتح الصفحات والمنتجات والبحث تلاقيهم في المنصة نفسها.</p>
    </>
  );
}

function Links({ data }: { data: TrackingAdminData }) {
  const [source, setSource] = useState<string>("facebook"), [kind, setKind] = useState<string>("paid"), [typed, setTyped] = useState(""), [page, setPage] = useState("");
  const campaign = cleanCampaign(typed), problem = campaignProblem(campaign);
  const product = data.products.find((item) => item.name === page.trim());
  const path = !page.trim() ? "/" : product ? `/products/${product.slug}` : undefined;
  const link = problem || path === undefined ? "" : campaignLink(new URL(path, window.location.origin).href, { source, kind, campaign });
  const qr = useMemo(() => link ? qrPath(link) : null, [link]);
  return (
    <>
      <div className="panel">
        <h2>اعمل رابط لحملتك</h2>
        <div className="editor-grid">
          <label className="field">هينزل فين؟<select value={source} onChange={(event) => setSource(event.target.value)}>{campaignSources.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="field">نوعه إيه؟<select value={kind} onChange={(event) => setKind(event.target.value)}>{campaignKinds.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="field">اسم الحملة<input type="text" dir="ltr" value={typed} placeholder="ramadan-cards" onChange={(event) => setTyped(event.target.value)} />
            {typed && problem ? <small className="ads-problem" role="alert">{problem}</small> : <small>حروف إنجليزي وأرقام. ده اللي هتشوفه في الجدول تحت.</small>}</label>
          <label className="field">هيفتح إيه؟<input type="search" list="ads-pages" value={page} placeholder="الرئيسية، أو ابحث عن منتج" onChange={(event) => setPage(event.target.value)} />
            <datalist id="ads-pages">{data.products.map((item) => <option key={item.slug} value={item.name} />)}</datalist>
            {path === undefined ? <small className="ads-problem">اختار منتج من القايمة، أو سيبها فاضية للرئيسية.</small> : <small>سيبها فاضية عشان يفتح الرئيسية.</small>}</label>
        </div>
        {link && <div className="ads-link">
          {qr && <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="كود QR للرابط" shapeRendering="crispEdges"><rect width={qr.size} height={qr.size} fill="#fff" /><path d={qr.path} fill="#000" /></svg>}
          <div className="stack"><bdi dir="ltr">{link}</bdi><div className="row"><CopyButton value={link} label="انسخ رابط الحملة" />
            {qr && <a className="button secondary" download={`qr-${campaign}.svg`} href={`data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${qr.size} ${qr.size}" shape-rendering="crispEdges"><rect width="${qr.size}" height="${qr.size}" fill="#fff"/><path d="${qr.path}"/></svg>`)}`}>نزّل كود QR للطباعة</a>}</div></div>
        </div>}
      </div>
      <h2>كل مصدر جاب إيه</h2>
      {data.campaigns.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>المصدر</th><th>كل الطلبات</th><th>بقت طلبات</th><th>قيمة البيع</th></tr></thead>
        <tbody>{data.campaigns.map((row) => <tr key={row.source}><td data-label="المصدر"><strong><bdi>{row.source}</bdi></strong></td><td data-label="كل الطلبات">{row.leads}</td><td data-label="بقت طلبات">{row.orders}</td><td data-label="قيمة البيع">{Number(row.sales) ? egp(row.sales) : "—"}</td></tr>)}</tbody></table></div>
        : <p className="admin-empty">لسه مفيش طلبات متسجّلة.</p>}
    </>
  );
}
