"use client";

import { askedCounts } from "@/lib/product-size";
import { Fragment, useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, egp, uploadFile, productsCount } from "@/lib/client";
import { countUnit } from "@/lib/whatsapp-order";
import dynamic from "next/dynamic";
// Heavy editors load on first use of their tab instead of with the whole
// admin bundle, so opening the dashboard stays light.
const editorLoading = () => <p role="status">جاري فتح القسم…</p>;
const QuickOrder = dynamic(() => import("./sales").then((m) => m.QuickOrder), { loading: editorLoading });
const StaffOrder = dynamic(() => import("./staff-order").then((m) => m.StaffOrder), { loading: editorLoading });
const PrintOrder = dynamic(() => import("./sales").then((m) => m.PrintOrder), { loading: editorLoading });
const ResourceEditor = dynamic(() => import("./resource-editor").then((m) => m.ResourceEditor), { loading: editorLoading });
const HomeEditor = dynamic(() => import("./home-editor").then((m) => m.HomeEditor), { loading: editorLoading });
const ProductManager = dynamic(() => import("./product-manager").then((m) => m.ProductManager), { loading: editorLoading });
const JobEditor = dynamic(() => import("./job-editor").then((m) => m.JobEditor), { loading: editorLoading });
const PriceCalculator = dynamic(() => import("./price-calculator").then((m) => m.PriceCalculator), { loading: editorLoading });
const QuoteDesk = dynamic(() => import("./quote-desk").then((m) => m.QuoteDesk), { loading: editorLoading });
const MoneyMonth = dynamic(() => import("./money").then((m) => m.MoneyMonth), { loading: editorLoading });
const OrderMoney = dynamic(() => import("./money").then((m) => m.OrderMoney), { loading: editorLoading });
const Stock = dynamic(() => import("./stock").then((m) => m.Stock), { loading: editorLoading });
const RollCalculator = dynamic(() => import("./roll-calculator").then((m) => m.RollCalculator), { loading: editorLoading });
const CustomerList = dynamic(() => import("./customer-list").then((m) => m.CustomerList), { loading: editorLoading });
const ChoiceLibraryEditor = dynamic(() => import("./customer-choices-editor").then((m) => m.ChoiceLibraryEditor), { loading: editorLoading });
import {
  BadgePercent,
  ArrowRight, ExternalLink, House, LogOut, Menu, MessageCircle, Package, RefreshCw, Settings, Store, Users, Wallet, X,
} from "lucide-react";
import Image from "next/image";
import {
  statusLabels,
  type ShopConfig,
  type Staff,
  type OrderStatus,
} from "@/lib/schema";
import type { adminState } from "@/lib/admin";
import { isStaging } from "@/lib/staging";
import { deliveryWays, designStates, moveName, statusName, type DesignState } from "@/lib/order-status";
import { adminPath, readAdminPath, type AdminPlace, type AdminTab } from "@/lib/admin-links";
import { AdminLink } from "./admin-link";
import { AdminSearch } from "./admin-search";
import { Alerts } from "./alerts";
import { AccountSecurity } from "./account-security";
import type { AdminHit } from "@/lib/admin-search";
import { RecordMissing } from "./record-missing";
import { ask, ConfirmDialog, type Question } from "./confirm-dialog";
import { leadStageName, whatsappLeadStatuses, type WhatsAppLeadStatus } from "@/lib/lead-status";
import { isPrelaunch } from "@/lib/prelaunch";
import { PriceCenter } from "./price-center";
import { allowedMoves, ProductionBoard } from "./production-board";
import { RowMenu, EditPage } from "./row-menu";
import type { ResourceSection } from "./resource-editor";
import { LeadList } from "./lead-list";
import { OrderFacts } from "./order-run";
import { SetupHome, setupHints } from "./setup-home";
import { AdsTracking } from "./ads-tracking";
import { PriceTablesEditor } from "./price-tables";
import { SalesReadiness, WorkQueue, nextStep, type QueueTarget } from "./work-queue";
import { DesignFileLinks } from "./design-file-links";
import { PrivateLinkButton } from "./private-link-button";
import type { UnsentOffers } from "./quote-desk";
import type { StaffStart } from "./staff-order";
import { StagingPaymentResult } from "./staging-controls";
import { PasswordChange, requestStaffSignOut } from "./password-change";
import { PasswordInput } from "./password-input";
import { StaffAccounts, accountDisplayName, accountJob } from "./staff-accounts";

export type Data = Awaited<ReturnType<typeof adminState>>;
type AuthGate = "checking" | "login" | "password" | "ready" | "unavailable" | "recovery";
const sessionEndedNotice = "جلسة الدخول انتهت، وتعديلاتك لسه محفوظة هنا في الصفحة. سجّل الدخول من تبويب جديد وارجع كمّل من نفس المكان.";
const changedSessionNotice = "الحساب أو صلاحيات الجلسة اتغيّرت. سجّل الدخول تاني عشان نفتح بيانات الحساب الحالي.";
async function staffDataScope(person: Staff): Promise<string> {
  if (!person || typeof person.id !== "string" ||
      !["owner", "sales", "accountant"].includes(person.role) || person.active !== true ||
      !Array.isArray(person.permissions) || !person.permissions.every((value) => typeof value === "string"))
    throw new Error("Unknown staff data scope");
  const bytes = new TextEncoder().encode(JSON.stringify([
    person.id, person.role, person.permissions, person.active,
  ]));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (value) => value.toString(16).padStart(2, "0")).join("");
}
export type EditorGuard = {
  /** The homepage editor has its own version; the others share one. */
  section?: "products" | "storefront" | "choiceGroups";
  version: string;
  changed: () => boolean;
};
/** Focus a heading and jump to it. A smooth scroll would still be running while
 * the page under it changes, and stop in the wrong place. */
function showHeading(heading: HTMLElement | null | undefined) {
  heading?.focus({ preventScroll: true });
  heading?.scrollIntoView({ block: "start", behavior: "instant" });
}

const loseEdits: Question = { title: "تخرج من غير ما تحفظ؟", effect: "فيه تعديلات لسه ما اتحفظتش، وهتضيع.", yes: "اخرج من غير حفظ", no: "كمّل التعديل", danger: true };
const loseWriting: Question = { title: "تخرج من غير ما تحفظ؟", effect: "فيه طلب أو عرض سعر بتكتبه لسه ما اتسجّلش، واللي كتبته هيضيع.", yes: "اخرج من غير حفظ", no: "كمّل الكتابة", danger: true };
const loseSale: Question = { title: "تسيب الطلب السريع المفتوح؟", effect: "ممكن تفقد نتيجة التسجيل أو رمز التتبّع.", yes: "سيبه", no: "كمّل الطلب", danger: true };
async function canLeaveEditor(editor: EditorGuard | null) {
  return !editor?.changed() || ask(loseEdits);
}
const sectionNames = {
  papers: "الورق",
  sizes: "مقاسات الطباعة",
  machines: "الماكينات",
  finishing: "التشطيب",
  categories: "التصنيفات",
  products: "المنتجات",
  choiceGroups: "اختيارات العميل",
  shipping: "الشحن",
  discounts: "أكواد الخصم",
  settings: "الرئيسية والتواصل",
  priceTables: "أسعار ملف الإكسل",
  work: "من شغلنا",
  reviews: "آراء العملاء",
  starters: "إنت بتبدأ إيه؟",
  offers: "العروض",
};
type Section = keyof typeof sectionNames;
type Tab = AdminTab;
/** Eight places in the side list (owner, 2026-12-28: twenty names were too
 * many; 2026-12-31: offers get a place of their own). Sections of one place sit side by side as tabs above the page; the
 * settings place opens a page that explains each of its sections. */
const places: { label: string; icon: typeof House; keys: Tab[] }[] = [
  { label: "الرئيسية", icon: House, keys: ["overview"] },
  { label: "الطلبات", icon: MessageCircle, keys: ["leads", "orders", "quotations", "production", "pos"] },
  { label: "العملاء", icon: Users, keys: ["customers"] },
  { label: "المنتجات", icon: Package, keys: ["products", "prices", "simulator", "choiceGroups", "categories", "starters"] },
  { label: "العروض", icon: BadgePercent, keys: ["offers"] },
  { label: "شكل المتجر", icon: Store, keys: ["storefront", "work", "reviews"] },
  { label: "الفلوس", icon: Wallet, keys: ["money", "stock", "reports"] },
  { label: "الإعدادات", icon: Settings, keys: ["setup", "settings", "shipping", "discounts", "ads", "alerts", "staff", "papers", "finishing", "sizes", "machines", "priceTables", "history", "audit", "security"] },
];
export function Admin({ demo, start = { tab: "overview" } }: { demo: boolean; start?: AdminPlace }) {
  const router = useRouter();
  const [data, setData] = useState<Data>();
  const [gate, setGate] = useState<AuthGate>("checking");
  const gateState = useRef<AuthGate>("checking");
  const [authError, setAuthError] = useState("");
  const authVersion = useRef(0);
  const lifecycle = useRef<AbortController | null>(null);
  const accessVersion = useRef(0);
  const [accessEpoch, setAccessEpoch] = useState(0);
  const authController = useRef<AbortController | null>(null);
  const refreshController = useRef<AbortController | null>(null);
  const hasData = useRef(false);
  const authorizedScope = useRef("");
  const loadedScope = useRef("");
  const passwordPending = useRef(false);
  const logoutPending = useRef(false);
  const setPasswordPending = useCallback((pending: boolean) => { passwordPending.current = pending; }, []);
  const gateHeading = useRef<HTMLHeadingElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const [tab, setTab] = useState<Tab>(start.tab);
  /** The order, quote, lead or product the address names. */
  const [record, setRecord] = useState(start.record);
  const [uncertain, setUncertain] = useState<Record<string, { total: string; message: string }>>({});
  const [repeated,setRepeated] = useState<Data['orders'][number]>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [askCode, setAskCode] = useState(false);
  const [menu,setMenu] = useState(false);
  const [pendingSale,setPendingSale] = useState(false);
  // The order or quote being written down. It stays open behind other pages
  // until it is saved or left on purpose.
  const [written, setWritten] = useState<{ key: number; start: StaffStart; touched?: boolean; done?: boolean; chosen?: boolean }>({ key: 0, start: { kind: "order" } });
  /** Something is typed in the catalogue order; it stays open like the other. */
  const [quickTouched, setQuickTouched] = useState(false);
  const leaveWritten = async () => {
    if ((!written.touched || written.done) && !quickTouched) return true;
    const yes = await ask({ title: "تسيب الطلب المفتوح وتبدأ غيره؟", effect: "الطلب اللي بتكتبه لسه ما اتسجّلش، واللي كتبته هيضيع.", yes: "سيبه وابدأ غيره", no: "كمّل الطلب", danger: true });
    if (yes) setQuickTouched(false);
    return yes;
  };
  const writeDown = async (start: StaffStart) => {
    if (pendingSale || repeated) { setError("فيه طلب جديد مفتوح. كمّله أو ابدأ غيره الأول."); return; }
    if (!(await leaveWritten())) return;
    setWritten(({ key }) => ({ key: key + 1, start, touched: true, chosen: true }));
    open("pos");
  };
  const clearWritten = () => setWritten(({ key, chosen }) => ({ key: key + 1, start: { kind: "order" }, chosen }));
  const quickReady = !!data?.salesCatalog?.products.length && !!data.salesCatalog.shipping.length;
  /** Offers typed but not published yet; they survive a look at another page. */
  const [unsentOffers] = useState<UnsentOffers>(() => new Map());
  const [boardView,setBoardView] = useState(true);
  const [rollView,setRollView] = useState(false);
  const [queueReturn,setQueueReturn] = useState<{tab:'overview'|'production'; id:string; scroll:number}>();
  const menuButton = useRef<HTMLButtonElement>(null);
  const [target, setTarget] = useState<QueueTarget>();
  /** Asking for the same customer twice opens them twice. */
  const [arrivals, setArrivals] = useState(0);
  const [refreshWarning, setRefreshWarning] = useState("");
  const refreshVersion = useRef(0);
  const permissionScope = useRef('');
  const editorGuard = useRef<EditorGuard>(null);
  const [editorReset, setEditorReset] = useState(0);

  /** What leaving would lose, or nothing. Work in the quick order and typed
   * orders stays open behind other dashboard pages. */
  function wouldLose(leavesAdmin: boolean): Question | undefined {
    if (editorGuard.current?.changed()) return loseEdits;
    if (!leavesAdmin) return;
    if (pendingSale) return loseSale;
    const offer = data?.quotations.some((quote) => quote.status === "pending" && unsentOffers.has(`${data.person.id}:${quote.number}:${quote.version}`));
    if ((written.touched && !written.done) || quickTouched || offer) return loseWriting;
  }
  const losing = useEffectEvent(wouldLose);
  /** Set once the person said yes, so the same move is not asked about twice. */
  const agreed = useRef(false);
  useEffect(() => {
    function beforeUnload(event: BeforeUnloadEvent) {
      if (!losing(true)) return;
      event.preventDefault();
      event.returnValue = true;
    }
    // Back and Forward between App Router pages can stay in the same document.
    const navigation = (window as Window & { navigation?: EventTarget & { traverseTo?: (key: string) => { finished: Promise<unknown> } } }).navigation;
    function traverse(event: Event) {
      const { navigationType, destination, hashChange } = event as Event & {
        navigationType: string; destination: { sameDocument: boolean; url: string; key: string }; hashChange: boolean;
      };
      if (agreed.current || !event.cancelable || navigationType !== "traverse" || !destination.sameDocument || hashChange) return;
      const question = losing(!readAdminPath(new URL(destination.url).pathname));
      if (!question) return;
      event.preventDefault();
      void ask(question).then((yes) => {
        if (!yes) return;
        agreed.current = true;
        // The move can report «finished» before popstate reaches goBack below.
        const done = () => { window.setTimeout(() => { agreed.current = false; }, 300); };
        navigation?.traverseTo?.(destination.key).finished.then(done, done);
      });
    }
    window.addEventListener("beforeunload", beforeUnload);
    navigation?.addEventListener("navigate", traverse);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      navigation?.removeEventListener("navigate", traverse);
    };
  }, []);

  // The address follows the page and the page follows the address.
  const arrive = useCallback((place: AdminPlace, selection?: QueueTarget) => {
    setTarget(selection);
    setTab(place.tab);
    setRecord(place.record);
    setMenu(false);
    setNotice("");
    setError("");
    requestAnimationFrame(() => showHeading(place.record && document.querySelector<HTMLElement>(".invoice h2") || document.querySelector<HTMLElement>(".admin-main h1")));
  }, []);
  const goBack = useEffectEvent(() => {
    const place = readAdminPath(window.location.pathname);
    if (!place || (place.tab === tab && place.record === record)) return;
    // A browser that cannot stop the move is taken back until the answer.
    if (!agreed.current && editorGuard.current?.changed()) {
      window.history.pushState(null, "", adminPath({ tab, record }));
      void ask(loseEdits).then((yes) => { if (yes) { window.history.pushState(null, "", adminPath(place)); arrive(place); } });
      return;
    }
    setQueueReturn(undefined);
    arrive(place);
  });
  useEffect(() => {
    const back = () => goBack();
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  // Several open tabs are told apart by their page and record.
  useEffect(() => {
    const page = data && document.querySelector(".admin-title h1")?.textContent;
    if (page) document.title = [record, page, "مطبعتي"].filter(Boolean).join(" · ");
  }, [data, tab, record]);
  /** The record a link names, when it is one that has an address. */
  function recordOf(section: Tab, selection?: QueueTarget) {
    if (section === "products") return selection?.id;
    if (section === "leads") return data?.whatsappLeads.find((lead) => lead.code && lead.code === selection?.search)?.code;
    if (section === "orders") return data?.orders.find((order) => selection?.id ? order.id === selection.id : order.number === selection?.search)?.number;
    if (section === "quotations") return data?.quotations.find((quote) => quote.number === selection?.search)?.number;
  }
  function setAddress(place: AdminPlace) {
    const path = adminPath(place);
    if (path !== window.location.pathname) window.history.pushState(null, "", path);
  }
  /** Opens or closes one record of the section on screen. */
  function showRecord(next?: string) {
    setRecord(next);
    setAddress({ tab, record: next });
  }
  const publishedQuotes = useRef(new Map<string, Data["quotations"][number]>());
  function open(section: Tab, selection?: QueueTarget) {
    // Nothing to lose opens at once; only unsaved work is asked about.
    if ((section !== tab || recordOf(section, selection) !== record) && editorGuard.current?.changed()) {
      void ask(loseEdits).then((yes) => {
        if (yes) return go(section, selection);
        // Staying means back to the page: on a phone the open menu covers it.
        if (!menu) return;
        setMenu(false);
        requestAnimationFrame(() => menuButton.current?.focus());
      });
      return;
    }
    go(section, selection);
  }
  function go(section: Tab, selection?: QueueTarget) {
    if ((tab==='overview'||tab==='production') && selection?.id && section==='orders') {
      setQueueReturn({tab,id:selection.id,scroll:window.scrollY});
    } else setQueueReturn(undefined);
    const place = { tab: section, record: recordOf(section, selection) };
    setAddress(place);
    setArrivals((count) => count + 1);
    arrive(place, selection);
  }
  const setAccess = useCallback((next: AuthGate) => {
    gateState.current = next;
    setGate(next);
  }, []);
  const clearAccess = useCallback((next: AuthGate) => {
    ++authVersion.current;
    ++refreshVersion.current;
    ++accessVersion.current;
    setAccessEpoch(accessVersion.current);
    authController.current?.abort();
    refreshController.current?.abort();
    publishedQuotes.current.clear();
    permissionScope.current = "";
    editorGuard.current = null;
    hasData.current = false;
    authorizedScope.current = "";
    loadedScope.current = "";
    restoreFocus.current = null;
    setUncertain({});
    setPendingSale(false);
    setQuickTouched(false);
    setRepeated(undefined);
    setWritten({ key: 0, start: { kind: "order" } });
    setQueueReturn(undefined);
    setData(undefined);
    setTarget(undefined);
    setRefreshWarning("");
    // The address stays, so signing in opens the page that was asked for.
    const place = readAdminPath(window.location.pathname);
    setTab(place?.tab ?? "overview");
    setRecord(place?.record);
    setMenu(false);
    setError("");
    setAuthError("");
    setNotice("");
    setBusy(false);
    setAccess(next);
  }, [setAccess]);

  // The session ended while something is unsaved: hide the dashboard, but
  // keep it in place so the work is still there after signing in again.
  const holdForSignIn = useCallback(() => {
    if (!hasData.current || !editorGuard.current?.changed()) return false;
    authorizedScope.current = "";
    setAuthError(sessionEndedNotice);
    setAccess("unavailable");
    return true;
  }, [setAccess]);

  const checkAuth = useCallback(async (silent = false) => {
    const lifetime = lifecycle.current;
    if (!lifetime || lifetime.signal.aborted) return false;
    const version = ++authVersion.current;
    // A silent background recheck keeps the current scope (and screen)
    // until the server answers; only its verdict can lock the dashboard.
    if (!silent) authorizedScope.current = "";
    authController.current?.abort();
    const controller = new AbortController();
    const cancel = () => controller.abort();
    lifetime.signal.addEventListener("abort", cancel, { once: true });
    authController.current = controller;
    if (!silent && document.activeElement instanceof HTMLElement &&
        document.activeElement.closest(".admin-shell"))
      restoreFocus.current = document.activeElement;
    if (!silent) setAuthError("");
    if (!silent && gateState.current !== "password") setAccess("checking");
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch("/api/v1/auth", {
        credentials: "same-origin", cache: "no-store", signal: controller.signal,
      });
      if (lifetime.signal.aborted || version !== authVersion.current) return false;
      if (response.status === 401 && holdForSignIn()) return false;
      if (response.status === 401 || response.status === 403) {
        clearAccess("login");
        return false;
      }
      if (response.status === 428) {
        clearAccess("password");
        return false;
      }
      if (!response.ok) throw new Error("Authentication status unavailable");
      const result: unknown = await response.json();
      if (lifetime.signal.aborted || version !== authVersion.current) return false;
      if (!result || typeof result !== "object" ||
          !("passwordChangeRequired" in result) || typeof result.passwordChangeRequired !== "boolean" ||
          ("accountRecoveryRequired" in result && typeof result.accountRecoveryRequired !== "boolean"))
        throw new Error("Unknown authentication status");
      if ("accountRecoveryRequired" in result && result.accountRecoveryRequired === true) {
        clearAccess("recovery");
        return false;
      }
      if (result.passwordChangeRequired) {
        clearAccess("password");
        return false;
      }
      if (!("scope" in result) || typeof result.scope !== "string" || !/^[a-f0-9]{64}$/.test(result.scope))
        throw new Error("Unknown authentication scope");
      if (hasData.current && loadedScope.current !== result.scope) {
        clearAccess("login");
        setNotice(changedSessionNotice);
        return false;
      }
      authorizedScope.current = result.scope;
      // Initial data remains hidden until its staff fields match this status.
      if (hasData.current && document.visibilityState === "visible") setAccess("ready");
      return result.scope;
    } catch {
      if (lifetime.signal.aborted || version !== authVersion.current) return false;
      setAuthError("تعذّر التأكد من حالة الدخول. الإدارة مقفولة لحد ما نقدر نتأكد. حاول التحقق تاني.");
      setAccess("unavailable");
      return false;
    } finally {
      window.clearTimeout(timeout);
      lifetime.signal.removeEventListener("abort", cancel);
      if (authController.current === controller) authController.current = null;
    }
  }, [clearAccess, holdForSignIn, setAccess]);

  const refresh = useCallback(async (discard?: EditorGuard) => {
    const lifetime = lifecycle.current;
    if (!lifetime || lifetime.signal.aborted) return;
    const requestVersion = ++refreshVersion.current;
    // Each caller must await its own response. Cancelling an older refresh can
    // settle an unrelated order action before the newer request has completed.
    // A ready dashboard already has a verified scope; bind the next response to
    // it below without an extra auth round trip that reorders concurrent reads.
    const currentScope = authorizedScope.current;
    const statusScope = gateState.current === "ready" && hasData.current &&
      loadedScope.current === currentScope && /^[a-f0-9]{64}$/.test(currentScope)
      ? currentScope : await checkAuth();
    if (!statusScope || lifetime.signal.aborted || requestVersion !== refreshVersion.current) return;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    lifetime.signal.addEventListener("abort", cancel, { once: true });
    refreshController.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
    const response = await fetch("/api/v1/admin", {
      credentials: "same-origin", cache: "no-store", signal: controller.signal,
    });
    if (lifetime.signal.aborted) return;
    if (response.status === 428) {
      if (gateState.current !== "password") clearAccess("password");
      return;
    }
    if (lifetime.signal.aborted || requestVersion !== refreshVersion.current) return;
    if (response.status === 401 && holdForSignIn()) return;
    if (response.status === 401 || response.status === 403) {
      clearAccess("login");
      return;
    }
    const result = await response.json();
    if (lifetime.signal.aborted || requestVersion !== refreshVersion.current) return;
    if (!response.ok) throw new Error(result.error);
    if (typeof result.authScope !== "string" || !/^[a-f0-9]{64}$/.test(result.authScope))
      throw new Error("Unknown admin authentication scope");
    const resultScope = await staffDataScope(result.person);
    if (lifetime.signal.aborted || requestVersion !== refreshVersion.current) return;
    if (result.authScope !== statusScope || resultScope !== result.authScope ||
        (hasData.current && loadedScope.current !== resultScope) ||
        (authorizedScope.current && authorizedScope.current !== result.authScope)) {
      clearAccess("login");
      setNotice(changedSessionNotice);
      return;
    }
    if (authorizedScope.current !== statusScope) return;
    const scope=`${result.person.id}:${result.permissions.join()}`;
    if (permissionScope.current && permissionScope.current!==scope) {
      publishedQuotes.current.clear();setUncertain({});setPendingSale(false);setRepeated(undefined);setWritten({ key: 0, start: { kind: "order" } });
      setTarget(undefined);setQueueReturn(undefined);setTab('overview');setRecord(undefined);editorGuard.current=null;
      window.history.replaceState(null, "", "/admin");
    }
    permissionScope.current=scope;
    // A slow response must not discard work started after the confirmation.
    const editor = editorGuard.current;
    const version = editor?.section === "storefront" ? result.storefront?.version
      : result.permissions.includes("catalog") ? result.version : undefined;
    if (editor && editor !== discard && version && editor.version !== version && !(await canLeaveEditor(editor)))
      throw new Error("التحديث اتلغى. تعديلاتك لسه موجودة.");
    const quotations = result.quotations.map((quote: Data["quotations"][number]) => {
      const published = publishedQuotes.current.get(quote.number);
      if (!published) return quote;
      if (quote.version >= published.version) {
        publishedQuotes.current.delete(quote.number);
        return quote;
      }
      return published;
    });
    if (editor && editor === discard) setEditorReset((current) => current + 1);
    hasData.current = true;
    loadedScope.current = resultScope;
    setData({ ...result, quotations });
    setRefreshWarning("");
    setAccess(document.visibilityState === "visible" ? "ready" : "checking");
    return quotations as Data["quotations"];
    } catch (error) {
      if (lifetime.signal.aborted || requestVersion !== refreshVersion.current) return;
      throw error;
    } finally {
      window.clearTimeout(timeout);
      lifetime.signal.removeEventListener("abort", cancel);
      if (refreshController.current === controller) refreshController.current = null;
    }
  }, [checkAuth, clearAccess, holdForSignIn, setAccess]);
  async function requireRefresh() {
    if (accessEpoch !== accessVersion.current) throw new Error("حالة الدخول اتغيّرت. راجع تسجيل الدخول الأول.");
    if (await refresh() === undefined) throw new Error('تحديث البيانات لسه ما اكتملش. جرّب تاني.');
  }
  async function published(saved: Data["quotations"][number]) {
    if (accessEpoch !== accessVersion.current || gateState.current !== "ready") return;
    publishedQuotes.current.set(saved.number, saved);
    setData((current) => current && ({
      ...current,
      quotations: current.quotations.map((quote) =>
        quote.number === saved.number && quote.version < saved.version ? saved : quote,
      ),
    }));
    const version = accessVersion.current;
    try {
      await refresh();
    } catch {
      if (version !== accessVersion.current) return;
      setRefreshWarning("العرض اتنشر. تعذّر تحديث باقي القائمة. حدّث البيانات من غير ما تنشر تاني.");
    }
  }

  const observeAdminResponse = useEffectEvent((status: number) => {
    if (status === 428) clearAccess("password");
    else holdForSignIn();
  });
  useEffect(() => {
    const original = window.fetch;
    let subscribed = true;
    // Existing editors share api(), which discards HTTP status. Observe only admin
    // responses while this screen is mounted, before that helper reads the body.
    const guarded: typeof window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      const admin = url.origin === window.location.origin &&
        (url.pathname === "/api/v1/admin" || url.pathname.startsWith("/api/v1/admin/"));
      if (admin && !authorizedScope.current) {
        return new Response(JSON.stringify({ error: "لازم تتأكد من حالة الدخول الأول." }), {
          status: gateState.current === "password" ? 428 : 503,
          headers: { "Content-Type": "application/json" },
        });
      }
      const response = await original.call(window, input, init);
      if (subscribed && admin && (response.status === 428 || response.status === 401))
        observeAdminResponse(response.status);
      return response;
    };
    window.fetch = guarded;
    return () => {
      subscribed = false;
      if (window.fetch === guarded) window.fetch = original;
    };
  }, []);

  useEffect(() => {
    const lifetime = new AbortController();
    lifecycle.current = lifetime;
    const timer = window.setTimeout(() => {
      refresh().catch((error) => { if (!lifetime.signal.aborted) setError(error.message); });
    }, 0);
    return () => {
      window.clearTimeout(timer);
      lifetime.abort();
    };
  }, [refresh]);

  const recheckAccess = useEffectEvent(async () => {
    if (document.visibilityState !== "visible" || authController.current ||
        passwordPending.current || logoutPending.current ||
        gateState.current === "login" || gateState.current === "recovery") return;
    if (hasData.current && gateState.current === "ready") {
      // Verify on every return (an account change in another tab must be
      // caught immediately), but silently behind the current screen so a
      // same-account return does not blank or repaint the dashboard.
      await checkAuth(true);
    }
    else if (hasData.current) await checkAuth();
    else await refresh().catch(() => setError("تعذّر فتح لوحة الإدارة. حاول التحقق تاني."));
  });
  const hideBackgroundAccess = useEffectEvent(() => {
    if (!hasData.current) return;
    // A status reply captured before backgrounding cannot authorize the next
    // foreground session, whose cookies may belong to another account, so
    // any in-flight check is discarded. A ready dashboard itself stays
    // mounted (no blank "checking" repaint on return); the silent
    // recheck on return is what catches an account change, and it
    // locks immediately on a scope mismatch.
    ++authVersion.current;
    authController.current?.abort();
    authController.current = null;
    if (gateState.current !== "ready") {
      if (document.activeElement instanceof HTMLElement &&
          document.activeElement.closest(".admin-shell")) restoreFocus.current = document.activeElement;
      authorizedScope.current = "";
      setAccess("checking");
    }
  });
  useEffect(() => {
    const focus = () => { void recheckAccess(); };
    const visibility = () => {
      if (document.visibilityState === "visible") void recheckAccess();
      else hideBackgroundAccess();
    };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) void recheckAccess(); };
    window.addEventListener("focus", focus);
    window.addEventListener("pageshow", restore);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("focus", focus);
      window.removeEventListener("pageshow", restore);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  useEffect(() => {
    if (gate === "ready") {
      if (restoreFocus.current?.isConnected) restoreFocus.current.focus({ preventScroll: true });
      restoreFocus.current = null;
    } else if (gate !== "checking" && gate !== "password") gateHeading.current?.focus();
  }, [gate]);

  async function action(
    operation: () => Promise<unknown>,
    message = "اتحفظت التغييرات.",
    discard?: EditorGuard | null,
  ) {
    if (accessEpoch !== accessVersion.current) return;
    const version = accessVersion.current;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await operation();
      if (version !== accessVersion.current) return;
      try {
        if (await refresh(discard ?? undefined) === undefined) return;
      } catch (error) {
        if (version !== accessVersion.current) return;
        if (discard !== undefined) throw error;
        setRefreshWarning(`${message} تعذّر تحديث البيانات. أعد التحديث من غير تكرار العملية.`);
        return;
      }
      setNotice(message);
    } catch (error) {
      if (version !== accessVersion.current) return;
      setError((error as Error).message);
    } finally {
      if (version === accessVersion.current) setBusy(false);
    }
  }
  /** The password first, and the phone's code only for an account that asked
   * for the second step. */
  async function signIn(form: FormData) {
    if (busy) return;
    const version = accessVersion.current;
    setBusy(true); setError("");
    try {
      const code = String(form.get("code") ?? "").trim();
      const result = await api<{ codeRequired?: boolean }>("auth", { email: form.get("email"), password: form.get("password"), ...(code && { code }) });
      if (version !== accessVersion.current) return;
      if (result.codeRequired) { setAskCode(true); return; }
      setAskCode(false);
    } catch (problem) {
      if (version === accessVersion.current) setError((problem as Error).message);
      return;
    } finally {
      if (version === accessVersion.current) setBusy(false);
    }
    await action(async () => undefined, "أهلًا بيك.");
  }
  async function refreshManually() {
    const editor = editorGuard.current;
    if (!(await canLeaveEditor(editor))) return;
    void action(async () => undefined, "اتحدّثت البيانات.", editor?.changed() ? editor : null);
  }
  /** Asked before leaving the dashboard altogether. */
  async function leave(then: () => void) {
    const question = wouldLose(true);
    if (!question || await ask(question)) { editorGuard.current = null; setPendingSale(false); then(); }
  }
  function signedOut(message = "تم تسجيل الخروج.") {
    window.history.replaceState(null, "", "/admin");
    clearAccess("login");
    setNotice(message);
  }
  async function signOutBlocked() {
    if (busy || logoutPending.current) return;
    const lifetime = lifecycle.current;
    if (!lifetime || lifetime.signal.aborted) return;
    logoutPending.current = true;
    clearAccess("checking");
    setBusy(true);
    const controller = new AbortController();
    const cancel = () => controller.abort();
    lifetime.signal.addEventListener("abort", cancel, { once: true });
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const message = await requestStaffSignOut(controller.signal);
      if (!lifetime.signal.aborted) signedOut(message);
    } catch {
      if (lifetime.signal.aborted) return;
      setAuthError("تعذّر تأكيد تسجيل الخروج. حاول تاني.");
      setAccess("unavailable");
    } finally {
      window.clearTimeout(timeout);
      lifetime.signal.removeEventListener("abort", cancel);
      logoutPending.current = false;
      if (!lifetime.signal.aborted) setBusy(false);
    }
  }
  if (gate === "password")
    return <PasswordChange onPendingChange={setPasswordPending} onSignedOut={signedOut} onChanged={() => signedOut("اتغيّرت كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.")} />;
  if (gate === "login")
    return (
      <main className="login panel stack">
        <Link className="wordmark" href="/" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, minWidth: 44 }}>
          <Image src="/shop/logo-dark.svg" alt="مطبعتي" width={114} height={47} />
        </Link>
        <h1 ref={gateHeading} tabIndex={-1} style={{ lineHeight: 1.4, letterSpacing: "normal" }}>أهلًا بيك في الإدارة</h1>
        <p className="muted">ادخل بحساب الموظف المسجّل للمطبعة.</p>
        {notice && <p className="notice" role="status">{notice}</p>}
        <form
          className="stack"
          aria-busy={busy}
          onSubmit={(event) => {
            event.preventDefault();
            void signIn(new FormData(event.currentTarget));
          }}
        >
          <label className="field">
            {demo ? "البريد" : "اسم المستخدم أو البريد"}
            <input
              name="email"
              type="text"
              required
              dir="ltr"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              disabled={busy}
              aria-invalid={!!error}
              aria-describedby={error ? "login-error" : undefined}
            />
          </label>
          <label className="field">
            كلمة المرور
            <PasswordInput
              name="password"
              required
              dir="ltr"
              autoComplete="current-password"
              autoCapitalize="none"
              spellCheck={false}
              disabled={busy}
              aria-invalid={!!error}
              aria-describedby={error ? "login-error" : undefined}
            />
          </label>
          {askCode && <label className="field">
            الكود من تطبيق التحقق
            <input name="code" type="text" required autoFocus dir="ltr" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} maxLength={40}
              disabled={busy} aria-invalid={!!error} aria-describedby={error ? "login-error" : undefined} />
            <small>الموبايل مش معاك؟ اكتب كود من أكواد الاستعادة اللي حفظتها.</small>
          </label>}
          {error && (
            <p className="error" role="alert" id="login-error">
              {error}
            </p>
          )}
          <button className="button" disabled={busy}>
            {busy ? "جاري تسجيل الدخول…" : "تسجيل الدخول"}
          </button>
          {!demo && <p className="muted">نسيت كلمة المرور؟ تواصل مع مسؤول الحساب لاستعادة الدخول.</p>}
          {demo && (
            <p className="notice">
              البيئة التجريبية بتقبل بريد وهمي وأي كلمة مرور. بيانات تجريبية
              فقط.
            </p>
          )}
        </form>
        <Link className="text-link" href="/" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, minWidth: 44 }}>ارجع للمتجر</Link>
      </main>
    );
  const blockedPanel = (
      <main className="login panel stack" aria-busy={gate === "checking" || (gate === "ready" && !error)}>
        <Link className="wordmark" href="/" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, minWidth: 44 }}>
          <Image src="/shop/logo-dark.svg" alt="مطبعتي" width={114} height={47} />
        </Link>
        <h1 ref={gateHeading} tabIndex={-1} style={{ lineHeight: 1.4, letterSpacing: "normal" }}>{gate === "recovery" ? "الحساب محتاج استعادة الدخول" : "بنتأكد من حالة الدخول"}</h1>
        <p role={authError || error ? "alert" : "status"}>
          {authError || (gate === "recovery"
            ? "تعذّر تأكيد أمان الحساب. الإدارة مقفولة. ارجع لمسؤول الحساب لاستعادة الدخول قبل أي محاولة جديدة."
            : error || (gate === "checking" ? "بنتحقق من حساب الموظف قبل فتح الإدارة…" : "بنفتح لوحة الإدارة…"))}
        </p>
        {gate !== "recovery" && (authError || error) && (
          <button
            className="button"
            disabled={busy || gate === "checking"}
            onClick={() => {
              setError("");
              void (hasData.current ? checkAuth() : refresh())
                .catch(() => setError("تعذّر فتح لوحة الإدارة. حاول تاني."));
            }}
          >
            إعادة التحقق من الدخول
          </button>
        )}
        {authError === sessionEndedNotice && (
          <a className="button secondary" href="/admin" target="_blank" rel="noreferrer">سجّل الدخول في تبويب جديد</a>
        )}
        {gate !== "checking" && <button className="button secondary" disabled={busy} onClick={signOutBlocked}>
          {busy ? "جاري تسجيل الخروج…" : "تسجيل الخروج"}
        </button>}
        <Link className="text-link" href="/" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, minWidth: 44 }}>ارجع للمتجر</Link>
      </main>
    );
  if (!data) return blockedPanel;
  const can = (permission: string) => data.permissions.includes(permission);
  const config = data.config as ShopConfig | undefined;
  const dataVersion = data.version;
  function approvePrices(ids: string[], approved: boolean) {
    const name = config?.products.find((item) => item.id === ids[0])?.name;
    void action(() => api("admin/price-approval", { ids, approved, version: dataVersion }),
      ids.length > 1 ? `اتعتمدت أسعار ${productsCount(ids.length)}.`
        : approved ? `سعر «${name}» بقى معتمد.` : `رجع سعر «${name}» مبدئي لحد ما تعتمده.`);
  }
  const nav: [Tab, string][] = [["overview", "الرئيسية"]];
  if (can("leads")) nav.push(["leads", "واتساب"]);
  if (can("orders") || can("finance")) nav.push(["orders", "طلبات متأكدة"]);
  if (can("orders")) nav.push(["quotations", "عروض الأسعار"], ["production", "الإنتاج"], ["customers", "العملاء"], ["pos", "طلب جديد"]);
  if (can("catalog"))
    nav.push(
      ["products", sectionNames.products],
      ["prices", "مراجعة الأسعار"],
      ["choiceGroups", sectionNames.choiceGroups],
      ["categories", sectionNames.categories],
      ["starters", sectionNames.starters],
      ["offers", sectionNames.offers],
      ["papers", sectionNames.papers],
      ["finishing", sectionNames.finishing],
      ["sizes", sectionNames.sizes],
      ["machines", sectionNames.machines],
      ["simulator", "حاسبة السعر"],
      ["priceTables", sectionNames.priceTables],
      ["shipping", sectionNames.shipping],
      ["discounts", sectionNames.discounts],
      ["history", "تغييرات الأسعار"],
    );
  if (can("settings")) nav.push(["storefront", "شكل المتجر"], ["work", sectionNames.work], ["reviews", sectionNames.reviews], ["settings", "بيانات المتجر"]);
  if (can("finance")) nav.push(["money", "الشهر والمصاريف"], ["stock", "المخزون"], ["reports", "المبيعات"]);
  if (can("marketing")) nav.push(["ads", "الإعلانات والتتبّع"]);
  if (data.alerts) nav.push(["alerts", "التنبيهات"]);
  if (can("staff")) nav.push(["staff", "حسابات الموظفين"]);
  if (data.person.role === "owner") nav.push(["audit", "سجل النشاط"]);
  const place = places.find((item) => item.keys.includes(tab)) ?? places[0];
  const settingsKeys = places.at(-1)!.keys;
  if (nav.some(([key]) => settingsKeys.includes(key))) nav.push(["setup", "الإعدادات"]);
  // Everyone reaches their own account from their name at the bottom.
  nav.push(["security", "حسابي وأمانه"]);
  const here = nav.find(([key]) => key === tab);
  // What is waiting for an answer, on the side list and on each tab.
  const asked = askedCounts(data.orders, data.whatsappLeads ?? []);
  const newLeads = (data.whatsappLeads ?? []).filter((lead) => lead.status === "new").length;
  const newQuotes = data.quotations.filter((quote) => quote.status === "pending").length;
  const waitingIn: Partial<Record<Tab, [number, string]>> = { leads: [newLeads, "طلبات جديدة"], quotations: [newQuotes, "عروض مستنية تسعير"] };
  const searchable = {
    orders: data.orders, quotations: data.quotations, whatsappLeads: data.whatsappLeads ?? [],
    products: can("catalog") ? config?.products ?? [] : [],
    sections: nav.map(([key, name]) => ({ tab: key, name, hint: setupHints[key] })),
  };
  const tabs = place.keys === settingsKeys ? [] : place.keys.flatMap((key) => nav.filter(([item]) => item === key));
  return (
    <>
    <ConfirmDialog />
    {gate !== "ready" && blockedPanel}
    <div hidden={gate !== "ready"} inert={gate !== "ready"} style={gate === "ready" ? undefined : { display: "none" }}>
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <Link href="/" className="wordmark" onNavigate={(event) => {
          if (!wouldLose(true)) return;
          event.preventDefault();
          void leave(() => router.push("/"));
        }}>
          <Image src="/shop/logo-dark.svg" alt="مطبعتي" width={104} height={43} />
        </Link>
        <button className="admin-menu-button" ref={menuButton} aria-controls="admin-navigation" aria-expanded={menu} onClick={()=>setMenu(!menu)}>
          <span>{here?.[1] ?? "الأقسام"}</span>
          {menu ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
          <span className="sr-only">{menu ? "اقفل أقسام الإدارة" : "افتح أقسام الإدارة"}</span>
        </button>
        <nav id="admin-navigation" aria-label="أقسام الإدارة" data-open={menu} onKeyDown={event=>{if(event.key==="Escape"){setMenu(false);menuButton.current?.focus();}}}>
          {(() => {
            // A place opens its first section this account may use. A place
            // with nothing to open never renders.
            return places.map(({ label, icon: Icon, keys }) => {
              const first = keys.find((key) => nav.some(([item]) => item === key));
              if (!first || first === "security") return null;
              const here = keys.includes(tab);
              return (
                <AdminLink key={label} to={{ tab: first }} go={() => open(first)} data-section={first} aria-current={here ? (tab === first ? "page" : "true") : undefined} className={here ? "active" : ""}>
                  <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
                  {label}
                  {keys.includes("leads") && newLeads + newQuotes > 0 && (
                    <span className="nav-count" aria-label={[newLeads && `طلبات واتساب جديدة: ${newLeads}`, newQuotes && `عروض مستنية تسعير: ${newQuotes}`].filter(Boolean).join("، ")}>{newLeads + newQuotes}</span>
                  )}
                </AdminLink>
              );
            });
          })()}
        </nav>
        <details className="admin-tools">
        <summary>
          <span className="admin-avatar" aria-hidden="true">{accountDisplayName(data.person).trim()[0]}</span>
          <span><strong>{accountDisplayName(data.person)}</strong><small>{accountJob(data.person)}</small></span>
        </summary>
        {can("backup") && !isPrelaunch() && (
          <a className="text-link" href="/api/v1/admin/backup">
            تحميل نسخة احتياطية
          </a>
        )}
        {data.mediaToMove > 0 && (
          <button type="button" className="text-link" disabled={busy} onClick={() => void action(async () => {
            for (let left = 1; left > 0;) {
              const step = await api<{ moved: number; left: number }>("admin/media/move", {});
              if (!step.moved && step.left) throw new Error("فيه صور ما اتنقلتش وفضلت مكانها. جرّب تاني.");
              left = step.left;
            }
          }, "الصور اتنقلت لمخزنها، وكل روابطها زي ما هي.")}>
            انقل الصور لمخزنها ({data.mediaToMove})
          </button>
        )}
        <AdminLink className="text-link" to={{ tab: "security" }} go={() => open("security")}>حسابي وأمانه</AdminLink>
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => {
            void leave(() => void signOutBlocked());
          }}
        >
          <LogOut size={17} aria-hidden="true" /> تسجيل الخروج
        </button>
        </details>
      </aside>
      <main className="admin-main" id="main" data-tab={tab}>
        <header className="admin-topbar">
          <div className="admin-title">
            {place.keys === settingsKeys && tab !== "setup" && nav.some(([key]) => key === "setup") && (
              <AdminLink to={{ tab: "setup" }} go={() => open("setup")} className="text-link admin-back"><ArrowRight size={16} aria-hidden="true" />الإعدادات</AdminLink>
            )}
            <h1 tabIndex={-1}>{here ? here[1] : "مش متاح لحسابك"}</h1>
          </div>
          <div className="admin-head-tools">
            <AdminSearch data={searchable} open={(hit: AdminHit) => open(hit.place.tab, hit.target ?? (hit.place.record ? { search: hit.place.record } : undefined))} />
            <button type="button" className="admin-icon-button refresh-data" disabled={busy}
              aria-label="تحديث البيانات" title="تحديث البيانات" onClick={refreshManually}>
              <RefreshCw size={18} aria-hidden="true" />
            </button>
            <Link className="admin-icon-button" href="/" target="_blank" aria-label="افتح المتجر" title="افتح المتجر">
              <ExternalLink size={18} aria-hidden="true" />
            </Link>
          </div>
        </header>
        {tabs.length > 1 && (
          <nav className="admin-tabs" aria-label={`أقسام ${place.label}`}>
            {tabs.map(([key, name]) => (
              <AdminLink key={key} to={{ tab: key }} go={() => open(key)} data-section={key} aria-current={tab === key ? "page" : undefined}>{name}
                {!!waitingIn[key]?.[0] && <span className="nav-count" aria-label={`${waitingIn[key][1]}: ${waitingIn[key][0]}`}>{waitingIn[key][0]}</span>}</AdminLink>
            ))}
          </nav>
        )}
        {data.demo && (
          <p className="notice admin-demoted-notice">
            نسخة تجريبية: كل البيانات هنا وهمية.
          </p>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="notice admin-demoted-notice">
            {notice}
          </p>
        )}
        {refreshWarning && (
          <div className="refresh-warning notice row between" role="alert">
            {refreshWarning}
            <button className="button secondary" disabled={busy} onClick={refreshManually}>إعادة التحديث</button>
          </div>
        )}
        {!here && <p className="admin-empty" role="status">القسم ده مش ضمن صلاحيات حسابك. لو محتاجه، كلّم صاحب المتجر. <button type="button" className="text-link" onClick={() => open("overview")}>روح للرئيسية</button></p>}
        {(['overview','production'] as const).map(section => (section==='overview'||can('orders')) && (tab===section || queueReturn?.tab===section) &&
          <div className="admin-home-board" key={`${section}:${data.person.id}:${data.permissions.join()}`} hidden={tab!==section}>
            {section==='production' && <div className="calc-switch" role="group" aria-label="طريقة العرض">
              <button type="button" className="chip-button" aria-pressed={boardView} onClick={()=>setBoardView(true)}>لوحة</button>
              <button type="button" className="chip-button" aria-pressed={!boardView} onClick={()=>setBoardView(false)}>قايمة</button>
            </div>}
            {section==='production' && boardView
              ? <ProductionBoard data={data} open={open} action={action} busy={busy} />
              : <WorkQueue data={data} open={open} action={action} busy={busy} production={section==='production'} config={can("catalog") ? config : undefined} />}
          </div>)}
        {tab==='orders' && queueReturn && <button className="text-link" onClick={()=>{
          open(queueReturn.tab);
          requestAnimationFrame(()=>{
            const row=document.querySelector<HTMLButtonElement>(`[data-work-id="${CSS.escape(queueReturn.id)}"]`);
            if(row){window.scrollTo({top:queueReturn.scroll,behavior:'instant'});row.focus({preventScroll:true});row.scrollIntoView({block:'nearest'});}
          });
        }}>رجوع لقائمة العمل</button>}
        {tab === "alerts" && data.alerts && <Alerts channels={data.alerts} />}
        {tab === "security" && <AccountSecurity key={data.person.id} />}
        {tab === "setup" && here && <SetupHome config={config} open={open} allowed={(section) => nav.some(([key]) => key === section)} />}
        {tab === "ads" && can("marketing") && <AdsTracking key={data.person.id} />}
        {tab === "storefront" && data.storefront && <HomeEditor key={`${data.storefront.version}-${editorReset}`} {...data.storefront} editorGuard={editorGuard} refresh={requireRefresh}/>}
        {tab === "products" && can("catalog") && config && <ProductManager key={editorReset} record={record} showRecord={showRecord} config={config} featured={data.featured} asked={asked} version={data.version} editorGuard={editorGuard} refresh={requireRefresh}/>}
        {tab === "prices" && can("catalog") && config && (
          <div className="stack">
            <PriceCenter config={config} busy={busy} openProduct={(id) => open("products", id ? { id } : undefined)}
              openSettings={() => open(can("settings") ? "settings" : "products")}
              approvePrices={approvePrices} />
            <SalesReadiness config={config} open={open} />
          </div>
        )}
        {tab === "choiceGroups" && can("catalog") && config && <ChoiceLibraryEditor key={editorReset} config={config} version={data.version} editorGuard={editorGuard} refresh={requireRefresh}/>}
        {tab !== "products" && tab !== "choiceGroups" && tab !== "priceTables" && Object.hasOwn(sectionNames, tab) && config && can(["settings", "work", "reviews"].includes(tab) ? "settings" : "catalog") && (
          <ResourceEditor
            key={`${tab}-${data.version}`}
            section={tab as ResourceSection}
            openContact={() => open("storefront")}
            openPrices={() => open("prices")}
            openSettings={can("settings") ? () => open("settings") : undefined}
            config={config}
            version={data.version}
            busy={busy}
            action={action}
            editorGuard={editorGuard}
            ownerControls={data.person.role === "owner"}
          />
        )}
        {tab === "simulator" && can('catalog') && config && <>
          <div className="calc-switch" role="group" aria-label="نوع الشغل">
            <button type="button" className="chip-button" aria-pressed={!rollView} onClick={()=>setRollView(false)}>ورق وكروت</button>
            <button type="button" className="chip-button" aria-pressed={rollView} onClick={()=>setRollView(true)}>بانر واستيكر بالمتر</button>
          </div>
          {rollView ? <RollCalculator rates={data.rollRates} action={action} busy={busy} />
            : <PriceCalculator config={config} openSection={(section) => open(section)} />}
        </>}
        {tab === "money" && data.books && <MoneyMonth data={data} action={action} busy={busy} openOrder={(id) => open("orders", { id })} />}
        {tab === "stock" && data.books && <Stock data={data} action={action} busy={busy} />}
        {tab === "priceTables" && can("catalog") && config && (
          <PriceTablesEditor key={data.version} editorGuard={editorGuard} config={config} version={data.version} busy={busy} action={action} />
        )}
        {tab === "leads" && can("leads") && <LeadList key={record ?? ""} code={record} showCode={showRecord} data={data} action={action} busy={busy} make={can("orders") ? writeDown : undefined}
          openOrder={(number) => open("orders", { search: number, id: data.orders.find((order) => order.number === number)?.id })} openQuote={(number) => open("quotations", { search: number })} />}
        {tab === "orders" && (can("orders") || can("finance")) && <Orders key={`${target?.status ?? ""}:${target?.search ?? ""}`} target={target} record={record} showRecord={showRecord} data={data} action={action} busy={busy} />}
        {tab === "quotations" && can("orders") && <QuoteDesk record={record} showRecord={showRecord} unsent={unsentOffers} owner={data.person.id} key={`${target?.status||""}:${target?.search||""}`} quotes={data.quotations} published={published} uncertain={uncertain} setUncertain={next=>{if(accessEpoch===accessVersion.current)setUncertain(next);}} reconcile={async()=>accessEpoch===accessVersion.current ? refresh() : undefined} initialFilter={target?.status || ""} initialQuery={target?.search || ""}
          convert={(quote) => writeDown({ kind: "order", quote })}
          viewOrder={number=>open('orders',{search:number,id:data.orders.find(o=>o.number===number)?.id})}
          savedDraft={(number,draft)=>{if(accessEpoch===accessVersion.current)setData(current=> current && ({...current,quotations:current.quotations.map(q=>q.number===number && q.status==="pending" && (q.draft?.version??0)<draft.version ? {...q,draft}:q)}));}} />}
        {pendingSale && tab !== 'pos' && <button className="button" onClick={()=>open('pos')}>ارجع للطلب السريع</button>}
        {(tab === "pos" || pendingSale || repeated || written.touched || quickTouched) && data.salesCatalog && (
          <div hidden={tab !== 'pos'}>
            {quickReady && !pendingSale && !repeated && !written.start.quote && !written.start.lead && !written.start.repeat && <div className="queue-links" role="group" aria-label="نوع الطلب">
              <button type="button" aria-pressed={!written.chosen} onClick={async () => { if (written.chosen && await leaveWritten()) setWritten({ key: written.key + 1, start: { kind: "order" }, chosen: false }); }}>بأسعار الكتالوج</button>
              <button type="button" aria-pressed={!!written.chosen} onClick={async () => { if (written.chosen || await leaveWritten()) setWritten({ ...written, chosen: true }); }}>بسعر متفق عليه</button>
            </div>}
            {!pendingSale && !repeated && (written.chosen || !quickReady)
              ? <div onInput={() => { if (!written.touched) setWritten({ ...written, touched: true }); }}>
                  <StaffOrder key={`${data.person.id}:${written.key}`} start={written.start} refresh={requireRefresh} close={clearWritten}
                    done={() => setWritten((now) => ({ ...now, done: true }))}
                    phones={data.orders.flatMap((order) => order.customer && !order.reviewOnly && order.status !== "cancelled" ? order.customer.phone : [])}
                    products={[...data.salesCatalog.products, ...data.salesCatalog.inquiries]}
                    openOrder={({ number, id }) => { clearWritten(); open("orders", { search: number, id }); }}
                    openQuote={(number) => { clearWritten(); open("quotations", { search: number }); }} />
                </div>
              : <div onInput={(event) => { if ((event.target as HTMLInputElement).type !== "search") setQuickTouched(true); }}><QuickOrder key={`${data.person.id}:${repeated?.id ?? ""}`} repeated={repeated} clearSource={() => { if (accessEpoch === accessVersion.current) { setRepeated(undefined); setQuickTouched(false); } }} onPending={(next) => { if (accessEpoch === accessVersion.current) setPendingSale(next); }} catalog={data.salesCatalog} refresh={requireRefresh} openSection={(section) => open(section)} /></div>}
          </div>
        )}
        {tab === "customers" && can('orders') && <CustomerList key={arrivals} action={action} busy={busy} noMessages={data.noMessages} openPhone={target?.search} orders={data.orders} quotes={data.quotations} open={open}
          repeat={data.salesCatalog ? async (order) => {
            if (pendingSale) { setError("فيه طلب جديد مفتوح. كمّله أو ابدأ غيره الأول."); return; }
            // Typed prices and closed direct sales are repeated by hand.
            if (order.typedPrice || !quickReady) { void writeDown({ kind: "order", repeat: order }); return; }
            if (!(await leaveWritten())) return;
            clearWritten();
            setRepeated(order);
            open("pos");
          } : undefined} />}
        {tab === "reports" && data.report && (
          <section className="stack">
            <p className="muted">المبيعات هنا من الطلبات اللي اتسلّمت بس، من غير الشحن.</p>
            {(() => {
              const all: [string, string][] = [
                ["مبيعات مسلّمة", egp(data.report.revenue)],
                ["طلبات مسلّمة", String(data.report.delivered)],
                ["طلبات قيد التنفيذ والمتابعة", String(data.report.outstanding)],
                ["المبيعات ناقص تكلفة الإنتاج", data.report.costUnknown ? `ناقصها تكلفة ${data.report.costUnknown === 1 ? "طلب واحد" : `${data.report.costUnknown} طلبات`}` : egp(data.report.profit)],
                ["طلبات مفتوحة ومسلّمة", String(data.report.orders)],
                ["طلبات محجوزة بالشحن", egp(data.report.booked)],
                ["تكلفة إنتاج مسلّمة", egp(data.report.cost)],
                ["متوسط قيمة المطبوعات المسلّمة", data.report.average ? egp(data.report.average) : '—'],
                ["أرقام موبايل لها أكتر من طلب مسلّم", String(data.report.repeatPhones)],
                ["طلبات بدفع ملغي أو مسترد", String(data.report.reversed)],
                ["قيمة الطلبات دي بالشحن", egp(data.report.reversedValue)],
                ["شحن الطلبات المسلّمة", egp(data.report.shipping)],
                ["خصومات المسلّم", egp(data.report.discounts)],
              ];
              const card = ([name, value]: [string, string]) => (
                <div className="panel" key={name}>
                  <small>{name}</small>
                  <strong>{value}</strong>
                </div>
              );
              return (
                <>
                  <div className="stats">{all.slice(0, 4).map(card)}</div>
                  <details className="home-details">
                    <summary><span>أرقام تانية ({all.length - 4})</span></summary>
                    <div className="stats home-details-body">{all.slice(4).map(card)}</div>
                  </details>
                </>
              );
            })()}
            <h2>أكتر حاجة اتباعت</h2>
            {!data.report.products.length ? <p className="admin-empty" role="status">لسه مفيش طلبات اتسلّمت. أول طلب يتسلّم هيظهر هنا.</p> : <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>المنتج</th><th>الطلبات</th><th>الكمية</th><th>القيمة</th></tr></thead>
                <tbody>{data.report.products.map((product, index) => <tr key={index}>
                  <td data-label="المنتج"><strong>{product.name}</strong></td><td data-label="الطلبات">{product.orders}</td>
                  <td data-label="الكمية">{product.quantity}</td><td data-label="القيمة"><bdi>{egp(product.value)}</bdi></td>
                </tr>)}</tbody>
              </table>
            </div>}
            <h2>عروض الأسعار</h2>
            <p>مستنية سعر منك: {data.report.pending} · مستنية رد العميل: {data.report.offered} · اتقبل {data.report.accepted} من {data.report.decisions} {data.report.acceptance && <bdi>({data.report.acceptance}%)</bdi>}</p>
            <details className="home-details">
              <summary><span>إزاي بنحسب الأرقام دي؟</span></summary>
              <div className="home-details-body">
                <p>الأرقام لكل الفترة. قيمة المطبوعات المسلّمة بعد الخصم من غير الشحن. الطلبات اللي اتلغى دفعها أو اتردّ مش محسوبة، وتكلفة إنتاجها محسوبة لو اتسلّمت. جدول المنتجات قبل خصم الطلب.</p>
                <p>الأرقام تقديرية، مش إثبات تحصيل ولا صافي ربح. استفسارات واتساب وعروض الأسعار مش مبيعات. والعميل المتكرر محسوب برقم الموبايل، وممكن أكتر من حد يستخدموا نفس الرقم.</p>
              </div>
            </details>
          </section>
        )}
        {tab === "staff" && (
          <StaffAccounts data={data} busy={busy} action={action} editorGuard={editorGuard} />
        )}
        {tab === "history" && (
          <section className="table-wrap" aria-label="تغييرات الأسعار">
            <table>
              <thead>
                <tr>
                  <th>الوقت</th>
                  <th>الموظف</th>
                  <th>الأقسام المتغيّرة</th>
                </tr>
              </thead>
              <tbody>
                {data.priceHistory.map((item) => (
                  <tr key={item.id}>
                    <td>{new Date(item.date).toLocaleString("ar-EG-u-nu-latn")}</td>
                    <td>{item.actor}</td>
                    <td>
                      {item.changed.map((key) => sectionNames[key]).join("، ")}
                      {item.changes.map((change, i) => (
                        <p key={i}>
                          {change.name} · {change.from} ← {change.to}
                        </p>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.priceHistory.length && (
              <p role="status">
                لسه مفيش تعديلات أسعار متسجلة. الخطوة الجاية: راجع الأسعار من «مراجعة الأسعار»، أو عدّل منتج من قسم المنتجات.{" "}
                <button type="button" className="text-link" onClick={() => open("products")}>افتح قسم المنتجات</button>
              </p>
            )}
          </section>
        )}
        {tab === "audit" && (
          <section className="table-wrap" tabIndex={0} aria-label="سجل النشاط">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>العملية</th>
                  <th>المستخدم</th>
                  <th>الوقت</th>
                  <th>التفاصيل</th>
                </tr>
              </thead>
              <tbody>
                {data.audit.map((item) => (
                  <tr key={item.id}>
                    <td>{auditActionLabel(item.action)}</td>
                    <td data-label="المستخدم">{item.actor === "guest" ? "عميل" : item.actor}</td>
                    <td data-label="الوقت">{new Date(item.date).toLocaleString("ar-EG-u-nu-latn", { dateStyle: "medium", timeStyle: "short" })}</td>
                    <td data-label="التفاصيل">{sectionNames[item.details as keyof typeof sectionNames] ?? auditDetailsLabel(item.details)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.audit.length && (
              <p className="admin-empty" role="status">
                لسه مفيش نشاط متسجل. تعديلات الإعدادات والأسعار والحسابات وحالة طلبات واتساب بتظهر هنا؛ تسجيل الدخول نفسه مش بيظهر في السجل ده.
              </p>
            )}
          </section>
        )}
      </main>
    </div>
    </div>
    </>
  );
}
export type Action = (
  operation: () => Promise<unknown>,
  message?: string,
) => Promise<void>;
/** One meaning for one colour on every status in the dashboard. */
const orderTones: Record<OrderStatus, string> = {
  new: "pink", design_review: "violet", approved: "blue", production: "indigo",
  ready: "orange", shipped: "blue", delivered: "green", cancelled: "red",
};
function Orders({
  data,
  action,
  busy,
  target,
  record,
  showRecord,
}: {
  data: Data;
  action: Action;
  busy: boolean;
  target?: QueueTarget;
  record?: string;
  showRecord: (number?: string) => void;
}) {
  const [filter, setFilter] = useState(target?.status || "");
  // A search that named one order opened it; the list behind it stays whole.
  const [search, setSearch] = useState(target?.search && target.search !== record ? target.search : "");
  const [oldest, setOldest] = useState(false);
  const matches = data.orders.filter(
    (item) =>
      (!filter || item.status === filter) &&
      [item.number, item.customer?.name, item.customer?.phone].join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  );
  const order = record ? data.orders.find((item) => item.number === record) : undefined;
  const orderId = order?.id;
  useEffect(() => {
    if (!orderId) return;
    const frame = requestAnimationFrame(() => {
      const heading = document.querySelector<HTMLElement>(`.invoice[data-order-id="${CSS.escape(orderId)}"] h2`);
      showHeading(heading);
    });
    return () => cancelAnimationFrame(frame);
  }, [orderId]);
  if (record && !order) return <RecordMissing what={`الطلب ${record}`} back={() => showRecord()} />;
  return (
    <div className="stack order-workspace">
      {!order && <div className="list-filters">
        <label className="list-search"><span className="sr-only">{data.permissions.includes("orders") ? "بحث بالطلب أو العميل" : "بحث برقم الطلب"}</span>
          <input type="search" value={search} placeholder={data.permissions.includes("orders") ? "ابحث برقم الطلب أو اسم العميل أو رقمه…" : "ابحث برقم الطلب…"}
            onChange={(event) => setSearch(event.target.value)} />
        </label>
        <select aria-label="الحالة" value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="">كل الحالات</option>
          {Object.entries(statusLabels).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
        <select aria-label="ترتيب الطلبات" value={oldest ? "old" : "new"} onChange={(event) => setOldest(event.target.value === "old")}>
          <option value="new">الأحدث الأول</option><option value="old">الأقدم الأول</option>
        </select>
      </div>}
      {!order && !matches.length && <p className="admin-empty" role="status">{data.orders.length ? "مفيش طلبات كده. غيّر البحث أو الحالة." : "لسه مفيش طلبات متأكدة. لما تتفق مع عميل، سجّل طلبه من «طلب جديد»."}</p>}
      {!order && !!matches.length && (
      <div id="order-list" className="admin-table-wrap" aria-label="قائمة الطلبات" role="region">
        <table className="admin-table">
          <thead><tr><th>رقم الطلب</th><th>العميل</th><th>المنتج</th><th>التاريخ</th><th>الإجمالي</th><th>الحالة</th><th>إجراءات</th></tr></thead>
          <tbody>
            {(oldest ? matches : matches.slice().reverse()).map((item) => (
              <tr key={item.id}>
                <td data-label="رقم الطلب"><AdminLink className="cell-link" to={{ tab: "orders", record: item.number }} go={() => showRecord(item.number)}><bdi dir="ltr">{item.number}</bdi></AdminLink></td>
                <td data-label="العميل">{item.customer?.name || "—"}{item.customer?.phone && <><br /><small dir="ltr">{item.customer.phone}</small></>}</td>
                <td data-label="المنتج">{item.lines[0]?.productName}{item.lines.length > 1 ? ` +${item.lines.length - 1}` : ""}</td>
                <td data-label="التاريخ">{new Date(item.createdAt).toLocaleDateString("ar-EG-u-nu-latn")}</td>
                <td data-label="الإجمالي"><span><strong><bdi>{egp(item.total)}</bdi></strong>{item.money.state === "part" && <small className="cell-note">باقي <bdi>{egp(item.money.rest)}</bdi></small>}</span></td>
                <td data-label="الحالة"><span className="job-status" data-tone={orderTones[item.status]}>{statusName(item)}</span></td>
                <td data-label="إجراءات">
                  <RowMenu label={`إجراءات الطلب ${item.number}`} items={[
                    { label: "فتح التفاصيل والتعديل", onSelect: () => showRecord(item.number) },
                    { label: "معاينة التتبع", href: `/track?order=${encodeURIComponent(item.number)}` },
                  ]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
      {order && (
      <EditPage title={`تفاصيل الطلب ${order.number}`} backLabel="رجوع لجدول الطلبات"
        onBack={() => showRecord()}>
      <section className="stack invoice" data-order-id={order.id}>
          <div className="row between">
            <h2 dir="ltr" tabIndex={-1}>{order.number}</h2>
          </div>
          <div className="next-step">
            {order.sourceQuote && <p>عرض السعر المقبول <bdi>{order.sourceQuote.number}</bdi></p>}
            {(!['cancelled','delivered'].includes(order.status) || order.paymentReversed || !order.customer) && <span>{statusName(order)}</span>}
            <h3>{nextStep(order, data.permissions)}</h3>
          </div>
          {!order.reviewOnly && !isStaging() && <OrderMoney key={order.id} order={order} action={action} busy={busy} canRecord={data.permissions.includes("finance")} />}
          {order.customer && <p>
            {order.customer.name} ·{" "}
            <span dir="ltr">{order.customer.phone}</span>
            <br />
            {[order.customer.address, order.shippingName].filter(Boolean).join(" · ")}
          </p>}
          {(order.typedPrice || order.delivery || order.design) && <OrderAgreement order={order} action={action} busy={busy}
            files={data.quotations.find((quote) => quote.number === order.sourceQuote?.number)?.items.flatMap((item) => item.files) ?? []} canEdit={data.permissions.includes("orders")} />}
          {data.permissions.includes("orders") && !order.reviewOnly && <OrderFacts key={`${order.id}:${order.trouble?.at}`} order={order} action={action} busy={busy} />}
          {order.lines.map((line, index) => (
            <div key={index} className="job-line">
              <strong>
                {line.productName} · {line.input?.packId ? 'باقة' : `${line.quantity} ${countUnit(line.options)}`} · {egp(line.price)}
              </strong>
              <p>{line.options}</p>
              {line.input?.artworkNote && <p className="notice">ملاحظة التصميم — {line.input.artworkNote}</p>}
              {line.input?.uploadId && data.permissions.includes("orders") && (
                <a
                  href={`/api/v1/admin/files/${line.input.uploadId}`}
                  className="text-link"
                >
                  تحميل التصميم {index + 1} ↙
                </a>
              )}
            </div>
          ))}
          {order.receiptId && data.permissions.includes("finance") && (
            <div className="finance-action">
              <a className="text-link" href={`/api/v1/admin/files/${order.receiptId}`}>{order.paymentVerified ? 'عرض إيصال التحويل' : 'راجع إيصال التحويل'} ↓</a>
              {!order.paymentVerified && <button className="button secondary" disabled={busy} onClick={() =>
                action(() => api("admin/orders", { id: order.id, verifyPayment: true }, "PATCH"))
              }>تأكيد استلام التحويل</button>}
            </div>
          )}
          {data.permissions.includes("orders") && (
            <div className="job-actions" role="group" aria-label="الخطوة التالية في التنفيذ">
              {allowedMoves(order).map((status) => (
                <button
                  className={status === "cancelled" ? "button secondary cancel-job" : "button"}
                  disabled={busy}
                  key={status}
                  onClick={async () => {
                    if (status === "cancelled" && !(await ask({
                      title: `تلغي الطلب ${order.number}؟`,
                      effect: Number(order.money.paid) > 0 ? `العميل دافع ${egp(order.money.paid)}، وهتحتاج ترجّعهم وتسجّل المرتجع.` : "الطلب هيقف، ومش هيرجع يتنفذ.",
                      yes: "الغي الطلب", danger: true,
                    }))) return;
                    void action(() => api("admin/orders", { id: order.id, status }, "PATCH"));
                  }}
                >{moveName(status, order)}</button>
              ))}
              {order.status === "design_review" && <ProofUpload key={`${order.id}:${order.proof?.id}:${!!order.proof?.feedback}`} id={order.id} previousProofId={order.proof?.id} reviewedFeedback={!!order.proof?.feedback} action={action} busy={busy} />}
            </div>
          )}
          <p>
            الطباعة {egp(order.subtotal)} · الخصم {egp(order.discount)} · الشحن{" "}
            {egp(order.shipping)}
          </p>
          <p>
            الدفع:{" "}
            {isStaging()
              ? order.payment === "cod" ? "عند الاستلام — اختبار فقط" : "وسيلة الدفع للاختبار فقط؛ لا تثبت تحصيل مبلغ حقيقي"
              : order.paymentReversed ? "الدفع اتلغى أو المبلغ اترد. راجع الحسابات." : order.payment === "whatsapp"
              ? "تأكيد على واتساب — بدون دفع أونلاين" : order.payment === "cod"
              ? "عند الاستلام"
              : order.payment === "paymob"
                ? order.paymentVerified
                  ? "باي موب مؤكد"
                  : order.paymentStarted ? "باي موب بانتظار التأكيد" : "لم يبدأ الدفع الإلكتروني"
                : order.paymentVerified
                  ? "تحويل تمت مراجعته"
                  : "تحويل في انتظار المراجعة"}
          </p>
          <StagingPaymentResult order={order} />
          {data.permissions.includes("orders") && order.proof && (
            <>
              {order.proof && (
                <>
                  <a
                    className="text-link"
                    href={`/api/v1/admin/files/${order.proof.id}`}
                  >
                    تحميل آخر نسخة للمراجعة {order.lines.length>1 && `لكل بنود الطلب (${order.lines.length})`}
                  </a>
                  <p className="notice">
                    {order.proof.feedback ||
                      (order.proof.approvedAt
                        ? "العميل اعتمد النسخة النهائية"
                        : "في انتظار موافقة العميل من صفحة التتبّع")}
                  </p>
                </>
              )}
            </>
          )}
          <details className="production-details">
            <summary>تفاصيل الإنتاج والطباعة</summary>
          {data.permissions.includes("orders") && <JobEditor locked={!!order.paymentReversed || ['ready','shipped','delivered','cancelled'].includes(order.status)} key={`${order.id}-${order.job?.version}-${order.status}-${!!order.paymentReversed}`} number={order.number} initial={order.job} refresh={action}
            printing={order.status==='production' && !order.paymentReversed} lines={order.lines.map(line=>`${line.productName} · ${line.options} × ${line.quantity}`)}/>}
          <PrintOrder order={order} />
          <ol className="timeline">
            {order.history.map((item, index) => (
              <li key={index}>
                {statusName({ ...order, status: item.status })} ·{" "}
                {new Date(item.date).toLocaleString("ar-EG-u-nu-latn")}
              </li>
            ))}
          </ol>
          </details>
          <small>
            بيان طلب تجاري. إصدار فاتورة ضريبية إلكترونية محتاج بيانات التسجيل
            والتكامل المعتمد.
          </small>
        </section>
      </EditPage>
      )}
    </div>
  );
}
/** What staff agreed with the customer when they wrote the order down. */
function OrderAgreement({ order, files, action, busy, canEdit }: {
  order: Data["orders"][number]; files: string[]; action: Action; busy: boolean; canEdit: boolean;
}) {
  const closed = ["ready", "shipped", "delivered", "cancelled"].includes(order.status);
  return (
    <div className="order-agreement">
      {order.typedPrice && <p>سعر متفق عليه مع العميل، ومش مربوط بأسعار الكتالوج.</p>}
      <dl>
        {order.delivery && <><dt>التوصيل</dt><dd>{deliveryWays[order.delivery]}</dd></>}
        {order.deposit && <><dt>العربون المتفق عليه</dt><dd><bdi>{egp(order.deposit)}</bdi></dd></>}
        {order.design && canEdit && <><dt>التصميم</dt><dd>
          <select className="cell-select" aria-label="حالة التصميم" value={order.design} disabled={busy || closed}
            onChange={(event) => void action(() => api("admin/orders", { id: order.id, design: event.target.value }, "PATCH"), "اتغيّرت حالة التصميم.")}>
            {(Object.entries(designStates) as [DesignState, string][]).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>{closed && <small> الطلب «{statusName(order)}»، فالتصميم اتقفل على كده.</small>}</dd></>}
      </dl>
      <DesignFileLinks files={order.designFiles} names={order.lines.map((line) => line.productName)} />
      {files.map((file, index) => <a key={file} className="text-link" href={`/api/v1/admin/files/${file}`}>تحميل ملف العميل {index + 1} من عرض السعر</a>)}
      {canEdit && !isStaging() && <PrivateLinkButton kind="order" number={order.number} phone={order.customer?.phone}
        message={`أهلًا ${order.customer?.name ?? ""}، تابع طلبك ${order.number} ووافق على المعاينة من هنا:`} />}
    </div>
  );
}
function ProofUpload({
  id,
  previousProofId,
  reviewedFeedback,
  action,
  busy,
}: {
  id: string;
  previousProofId?: string;
  reviewedFeedback: boolean;
  action: Action;
  busy: boolean;
}) {
  const [progress, setProgress] = useState(0);
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const file = new FormData(form).get("file");
        if (file instanceof File)
          action(async () => {
            setProgress(0);
            const proof = await uploadFile(file, "proof", setProgress);
            await api("admin/orders", { id, proofId: proof.id,previousProofId,reviewedFeedback }, "PATCH");
            form.reset();
          }, "المعاينة متاحة للعميل من صفحة التتبّع.");
      }}
    >
      <label className="field">
        نسخة المراجعة لكل بنود الطلب
        <input type="file" name="file" required accept=".pdf,.png,.jpg,.jpeg" />
      </label>
      {busy && <progress max={100} value={progress} />}
      <button className="button" disabled={busy}>
        نشر المعاينة للعميل
      </button>
    </form>
  );
}
const auditActionLabels: Record<string, string> = {
  "home.draft": "حفظ مسودة الرئيسية",
  "home.publish": "نشر الرئيسية",
  "master-data.imported": "استيراد بيانات الورق والتشطيب",
  "account.second-step.on": "تشغيل الدخول بخطوتين",
  "account.second-step.off": "إيقاف الدخول بخطوتين",
  "account.second-step.codes": "أكواد استعادة جديدة",
  "account.second-step.recovered": "دخول بكود استعادة",
  "account.second-step.reset": "شيل الدخول بخطوتين من حساب",
  "staff.updated": "تعديل حساب",
  "staff.created": "إنشاء حساب",
  "staff.password_reset": "تغيير كلمة مرور حساب",
  "whatsapp.lead": "ضغطة واتساب جديدة",
  "whatsapp.lead.status": "تغيير حالة متابعة واتساب",
  "order.created": "إنشاء طلب",
  "order.recorded": "تسجيل طلب بسعر متفق عليه",
  "order.status.changed": "تغيير حالة طلب",
  "order.design.changed": "تغيير حالة التصميم",
  "order.source.changed": "كتابة مصدر الطلب",
  "order.trouble.changed": "كتابة سبب تأخير أو طباعة تاني",
  "order.followed": "متابعة عميل بعد التسليم",
  "customer.messages.off": "عميل مش عايز رسايل",
  "customer.messages.on": "عميل رجع يستقبل رسايل",
  "whatsapp.lead.source": "كتابة مصدر طلب واتساب",
  "order.job.saved": "تعديل بيانات تنفيذ طلب",
  "proof.sent": "إرسال معاينة للعميل",
  "proof.approve": "العميل وافق على المعاينة",
  "proof.revise": "العميل طلب تعديل",
  "quotation.recorded": "تسجيل عرض سعر لعميل",
  "quotation.draft.saved": "حفظ مسودة عرض",
  "quotation.withdrawn": "سحب عرض لتعديله",
  "quotation.accepted": "العميل وافق على عرض",
  "quotation.declined": "العميل رفض عرض",
  "quotation.converted": "تحويل عرض لطلب",
  "private-link.made": "تجهيز رابط خاص لعميل",
  "quotation.created": "طلب عرض سعر جديد",
  "quotation.offered": "إرسال عرض سعر",
  "backup.exported": "تحميل نسخة احتياطية",
  "media.moved": "نقل صور لمخزنها",
  "books.exported": "تحميل شيت الفلوس",
  "config.copy-fixes.applied": "تصحيح أسماء ونصوص",
  "config.paper-fixes.applied": "اعتماد ورق المنتجات",
  "config.sizes.saved": "كتابة مقاسات المنتجات",
  "config.prices.approved": "اعتماد أسعار",
  "config.prices.withdrawn": "تراجع عن اعتماد أسعار",
  "tracking.settings.updated": "تعديل الإعلانات والتتبّع",
  "tracking.token.saved": "حفظ توكن منصة إعلانات",
  "tracking.token.removed": "شيل توكن منصة إعلانات",
  "books.payment.add": "تسجيل فلوس على طلب",
  "books.payment.void": "إلغاء دفعة",
  "books.expense.add": "تسجيل مصروف",
  "books.expense.void": "إلغاء مصروف",
  "books.material.save": "حفظ خامة في المخزون",
  "books.stock.add": "حركة مخزون",
  "books.stock.void": "إلغاء حركة مخزون",
  "books.roll.save": "حفظ أسعار خامة بالمتر",
  "books.roll.delete": "حذف خامة من حاسبة المتر",
};
function auditActionLabel(action: string) {
  if (action.startsWith("config.") && action.endsWith(".updated")) {
    const section = action.slice("config.".length, -".updated".length) as Section;
    return `تعديل قسم ${sectionNames[section] ?? section}`;
  }
  return auditActionLabels[action] ?? "نشاط إداري";
}
/** Internal record IDs (UUIDs) stay out of the operating UI. */
function auditDetailsLabel(details: string) {
  const cleaned = details
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "")
    .replace(/^[:\s]+|[:\s]+$/g, "")
    // Stages are saved by their key; people read their name.
    .replace(/[a-z_]+$/, (key) => key in statusLabels ? statusLabels[key as OrderStatus]
      : whatsappLeadStatuses.includes(key as WhatsAppLeadStatus) ? leadStageName(key as WhatsAppLeadStatus) : key)
    .trim();
  return cleaned || "—";
}
