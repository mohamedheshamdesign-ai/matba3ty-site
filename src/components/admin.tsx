"use client";

import { Fragment, useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import { api, egp, uploadFile } from "@/lib/client";
import dynamic from "next/dynamic";
// Heavy editors load on first use of their tab instead of with the whole
// admin bundle, so opening the dashboard stays light.
const editorLoading = () => <p role="status">جاري فتح القسم…</p>;
const QuickOrder = dynamic(() => import("./sales").then((m) => m.QuickOrder), { loading: editorLoading });
const PrintOrder = dynamic(() => import("./sales").then((m) => m.PrintOrder), { loading: editorLoading });
const Editor = dynamic(() => import("./admin-editor").then((m) => m.Editor), { loading: editorLoading });
const HomeEditor = dynamic(() => import("./home-editor").then((m) => m.HomeEditor), { loading: editorLoading });
const ProductManager = dynamic(() => import("./product-manager").then((m) => m.ProductManager), { loading: editorLoading });
const JobEditor = dynamic(() => import("./job-editor").then((m) => m.JobEditor), { loading: editorLoading });
const QuoteDesk = dynamic(() => import("./quote-desk").then((m) => m.QuoteDesk), { loading: editorLoading });
const ChoiceLibraryEditor = dynamic(() => import("./customer-choices-editor").then((m) => m.ChoiceLibraryEditor), { loading: editorLoading });
import { firstLine } from "./options";
import { Options } from "./v2/choices";
import Image from "next/image";
import {
  permissions,
  statusLabels,
  type ShopConfig,
  type Staff,
  type OrderStatus,
} from "@/lib/schema";
import type { adminState } from "@/lib/admin";
import { isStaging } from "@/lib/staging";
import { isPrelaunch } from "@/lib/prelaunch";
import { PriceCenter } from "./price-center";
import { priceApprovalSummary, priceStateHeadline } from "@/lib/price-approval";
import { RowMenu, EditPage } from "./row-menu";
import { PriceTablesEditor } from "./price-tables";
import { WorkQueue, nextStep, type QueueTarget } from "./work-queue";
import { StagingPaymentResult } from "./staging-controls";
import { PasswordChange, requestStaffSignOut } from "./password-change";
import { PasswordInput } from "./password-input";

type Data = Awaited<ReturnType<typeof adminState>>;
type AuthGate = "checking" | "login" | "password" | "ready" | "unavailable" | "recovery";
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
  section: "products" | "storefront" | "choiceGroups";
  version: string;
  changed: () => boolean;
};
function canLeaveEditor(editor: EditorGuard | null) {
  return !editor?.changed() || window.confirm("فيه تعديلات لسه ما اتحفظتش. تكمّل من غير ما تحفظها؟");
}
const sectionNames = {
  papers: "الورق",
  sizes: "المقاسات",
  machines: "الماكينات والتكاليف",
  finishing: "التشطيب",
  categories: "التصنيفات",
  products: "المنتجات",
  choiceGroups: "اختيارات العميل",
  shipping: "الشحن",
  discounts: "الخصومات",
  settings: "الرئيسية والتواصل",
  priceTables: "جداول أسعار الملف",
};
type Section = keyof typeof sectionNames;
type Tab =
  | "storefront"
  | "quotations"
  | "pos"
  | Section
  | "overview"
  | "orders"
  | "production"
  | "customers"
  | "reports"
  | "simulator"
  | "priceTables"
  | "staff"
  | "history"
  | "audit";
const permissionNames = {
  catalog: "الخامات والتسعير",
  orders: "الطلبات والملفات",
  leads: "بيانات تواصل واتساب",
  finance: "الماليات والإيصالات",
  staff: "الموظفين",
  settings: "المحتوى والإعدادات",
  backup: "النسخ الاحتياطي",
};
const flow: Record<OrderStatus, OrderStatus[]> = {
  new: ["design_review", "cancelled"],
  design_review: ["cancelled"],
  approved: ["production", "cancelled"],
  production: ["ready"],
  ready: ["shipped"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};
export function Admin({ demo }: { demo: boolean }) {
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
  const [tab, setTab] = useState<Tab>("overview");
  const [menu,setMenu] = useState(false);
  const [jump,setJump] = useState("");
  const [pendingSale,setPendingSale] = useState(false);
  const [source,setSource] = useState<Data['quotations'][number]>();
  const [queueReturn,setQueueReturn] = useState<{tab:'overview'|'production'; id:string; scroll:number}>();
  function leaveSale(){
    return !pendingSale || window.confirm('فيه طلب سريع لسه مفتوح. لو خرجت، ممكن تفقد نتيجة التسجيل أو رمز التتبّع. تخرج؟');
  }
  useEffect(()=>{
    if(!pendingSale)return;
    function warn(event:BeforeUnloadEvent){event.preventDefault();event.returnValue=true;}
    const navigation=(window as Window & {navigation?:EventTarget}).navigation;
    function traverse(event:Event){
      const move=event as Event & {navigationType:string;destination:{sameDocument:boolean};hashChange:boolean};
      if(move.cancelable && move.navigationType==='traverse' && move.destination.sameDocument && !move.hashChange &&
        !window.confirm('الرجوع ممكن يضيّع نتيجة الطلب السريع أو رمز التتبّع. تخرج؟'))event.preventDefault();
    }
    window.addEventListener('beforeunload',warn);
    navigation?.addEventListener('navigate',traverse);
    return ()=>{window.removeEventListener('beforeunload',warn);navigation?.removeEventListener('navigate',traverse);};
  },[pendingSale]);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [target, setTarget] = useState<QueueTarget>();
  const [refreshWarning, setRefreshWarning] = useState("");
  const refreshVersion = useRef(0);
  const permissionScope = useRef('');
  const editorGuard = useRef<EditorGuard>(null);
  const [editorReset, setEditorReset] = useState(0);

  useEffect(() => {
    if (tab !== "products" && tab !== "storefront" && tab !== "choiceGroups") return;
    function beforeUnload(event: BeforeUnloadEvent) {
      if (!editorGuard.current?.changed()) return;
      event.preventDefault();
      event.returnValue = true;
    }
    // Back and Forward between App Router pages can stay in the same document.
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    function traverse(event: Event) {
      const { navigationType, destination, hashChange } = event as Event & {
        navigationType: string; destination: { sameDocument: boolean }; hashChange: boolean;
      };
      if (event.cancelable && navigationType === "traverse" && destination.sameDocument &&
          !hashChange && !canLeaveEditor(editorGuard.current)) event.preventDefault();
    }
    window.addEventListener("beforeunload", beforeUnload);
    navigation?.addEventListener("navigate", traverse);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      navigation?.removeEventListener("navigate", traverse);
    };
  }, [tab]);
  const publishedQuotes = useRef(new Map<string, Data["quotations"][number]>());
  const [uncertain, setUncertain] = useState<Record<string, { total: string; message: string }>>({});
  function open(section: Tab, selection?: QueueTarget) {
    if (section !== tab && !canLeaveEditor(editorGuard.current)) return;
    if ((tab==='overview'||tab==='production') && selection?.id && section==='orders') {
      setQueueReturn({tab,id:selection.id,scroll:window.scrollY});
    } else setQueueReturn(undefined);
    setMenu(false);
    setTarget(selection);
    setTab(section);
    setNotice("");
    setError("");
    requestAnimationFrame(() => {
      const detail = selection?.id
        ? document.querySelector<HTMLElement>(`.invoice[data-order-id="${CSS.escape(selection.id)}"] h2`)
        : undefined;
      (detail || document.querySelector<HTMLElement>(".admin-main h1"))?.focus();
    });
  }
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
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
    setSource(undefined);
    setQueueReturn(undefined);
    setData(undefined);
    setTarget(undefined);
    setRefreshWarning("");
    setTab("overview");
    setMenu(false);
    setError("");
    setAuthError("");
    setNotice("");
    setBusy(false);
    setAccess(next);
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
  }, [clearAccess, setAccess]);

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
      publishedQuotes.current.clear();setUncertain({});setPendingSale(false);setSource(undefined);
      setTarget(undefined);setQueueReturn(undefined);setTab('overview');editorGuard.current=null;
    }
    permissionScope.current=scope;
    // A slow response must not discard work started after the confirmation.
    const editor = editorGuard.current;
    const version = editor?.section === "storefront" ? result.storefront?.version
      : result.permissions.includes("catalog") ? result.version : undefined;
    if (editor && editor !== discard && version && editor.version !== version && !canLeaveEditor(editor))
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
  }, [checkAuth, clearAccess, setAccess]);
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

  const observeAdminResponse = useEffectEvent(() => clearAccess("password"));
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
      if (subscribed && admin && response.status === 428) observeAdminResponse();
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
  function refreshManually() {
    const editor = editorGuard.current;
    if (!canLeaveEditor(editor)) return;
    void action(async () => undefined, "اتحدّثت البيانات.", editor?.changed() ? editor : null);
  }
  function signedOut(message = "تم تسجيل الخروج.") {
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
            const form = new FormData(event.currentTarget);
            action(
              () =>
                api("auth", {
                  email: form.get("email"),
                  password: form.get("password"),
                }),
              "أهلًا بيك.",
            );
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
  const homePriceSummary = config && can("catalog") ? priceApprovalSummary(config) : undefined;
  function approveBasePrice(productId: string) {
    if (!config) return;
    void action(
      () => api("admin", {
        section: "products",
        value: config.products.map((product) => product.id === productId
          ? { ...product, seededPrice: false, combinationPrices: product.combinationPrices.map((entry) => ({ ...entry, seeded: false })) }
          : product),
        version: dataVersion,
      }, "PATCH"),
      "اتعتمد السعر الأساسي للمنتج ده.",
    );
  }
  const nav: [Tab, string][] = [["overview", "الرئيسية"]];
  if (can("orders") || can("leads") || can("finance"))
    nav.push(["orders", can("leads") && !can("orders") ? "تواصل واتساب" : "الطلبات"]);
  if (can("orders")) nav.push(["quotations", "عروض الأسعار"], ["production", "الإنتاج"], ["customers", "العملاء"], ["pos", "طلب سريع"]);
  if (can("catalog"))
    nav.push(
      ["products", sectionNames.products],
      ["choiceGroups", sectionNames.choiceGroups],
      ["categories", sectionNames.categories],
      ["papers", sectionNames.papers],
      ["finishing", sectionNames.finishing],
      ["sizes", sectionNames.sizes],
      ["machines", sectionNames.machines],
      ["simulator", "محاكي الأسعار"],
      ["priceTables", "جداول أسعار الملف"],
      ["shipping", sectionNames.shipping],
      ["discounts", sectionNames.discounts],
      ["history", "سجل الأسعار"],
    );
  if (can("settings")) nav.push(["storefront", "واجهة المتجر"], ["settings", "إعدادات المتجر"]);
  if (can("finance")) nav.push(["reports", "المبيعات والأرباح"]);
  if (can("staff")) nav.push(["staff", "الحسابات"]);
  if (data.person.role === "owner") nav.push(["audit", "سجل النشاط"]);
  return (
    <>
    {gate !== "ready" && blockedPanel}
    <div hidden={gate !== "ready"} inert={gate !== "ready"} style={gate === "ready" ? undefined : { display: "none" }}>
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <Link href="/" className="wordmark" onNavigate={(event) => {
          if (!canLeaveEditor(editorGuard.current) || !leaveSale()) event.preventDefault();
        }}>
          <Image src="/shop/logo-white.svg" alt="مطبعتي" width={114} height={47} />
        </Link>
        <small>{accountDisplayName(data.person)} · {roleTypeLabels[data.person.role]}</small>
        <button className="admin-menu-button" ref={menuButton} aria-controls="admin-navigation" aria-expanded={menu} onClick={()=>setMenu(!menu)}>أقسام الإدارة · {nav.find(([key])=>key===tab)?.[1]} <span aria-hidden="true">{menu?"−":"+"}</span></button>
        <nav id="admin-navigation" aria-label="أقسام الإدارة" data-open={menu} onClick={event=>{
          const section = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-section]')?.dataset.section;
          if (section) open(section as Tab);
        }} onKeyDown={event=>{if(event.key==="Escape"){setMenu(false);menuButton.current?.focus();}}}>
          {(() => {
            // Daily work first (orders/leads, products, choices, storefront);
            // everything else lives behind collapsed «متقدم». Sections the
            // account has no permission for never render at all.
            const newLeads = (data.whatsappLeads ?? []).filter((lead) => lead.status === "new").length;
            const renderLink = ([key, name]: [Tab, string]) => (
              <button
                key={key}
                data-section={key}
                aria-current={tab === key ? "page" : undefined}
                className={tab === key ? "active" : ""}
              >
                {name}
                {key === "orders" && newLeads > 0 && (
                  <span className="nav-count" aria-label={`${newLeads} طلب واتساب جديد`}>{newLeads}</span>
                )}
              </button>
            );
            // Rebuilt navigation (2026-12-24): four calm groups, daily
            // work first, nothing hidden behind a vague «متقدم». Every
            // permitted section stays one tap away.
            const groups: [string, Tab[]][] = [
              ["شغل كل يوم", ["overview", "orders", "quotations", "pos"]],
              ["المنتجات والأسعار", ["products", "choiceGroups", "categories", "simulator", "priceTables", "history"]],
              ["الإنتاج والتسليم", ["production", "customers", "papers", "finishing", "sizes", "machines", "shipping", "discounts"]],
              ["المتجر والحسابات", ["storefront", "settings", "reports", "staff", "audit"]],
            ];
            const grouped = new Set(groups.flatMap(([, keys]) => keys));
            const rest = nav.filter(([key]) => !grouped.has(key));
            return (
              <>
                {groups.map(([label, keys]) => {
                  const links = nav.filter(([key]) => keys.includes(key));
                  if (!links.length) return null;
                  return (
                    <div className="admin-group" key={label}>
                      <small className="admin-group-label">{label}</small>
                      {links.map(renderLink)}
                    </div>
                  );
                })}
                {rest.length > 0 && (
                  <div className="admin-group">
                    <small className="admin-group-label">أقسام تانية</small>
                    {rest.map(renderLink)}
                  </div>
                )}
              </>
            );
          })()}
        </nav>
        <Link className="text-link" href="/" target="_blank">
          افتح المتجر ↗
        </Link>
        <details className="admin-tools">
        <summary>أدوات الحساب</summary>
        {can("backup") && (
          <a className="text-link" href="/api/v1/admin/backup">
            تحميل نسخة احتياطية
          </a>
        )}
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => {
            if (canLeaveEditor(editorGuard.current) && leaveSale()) void signOutBlocked();
          }}
        >
          تسجيل الخروج
        </button>
        </details>
      </aside>
      <main className="admin-main" id="main" data-tab={tab}>
        <div className="row between">
          <div>
            <div className="eyebrow">مساحة شغلك</div>
            <h1 tabIndex={-1}>{nav.find(([key]) => key === tab)?.[1]}</h1>
          </div>
          <div className="admin-head-tools">
            <details className="admin-jump-details">
            <summary>روّح بسرعة لقسم</summary>
            <div className="admin-jump">
              <label className="sr-only" htmlFor="admin-jump-input">روّح بسرعة لقسم</label>
              <input id="admin-jump-input" type="search" value={jump} autoComplete="off"
                placeholder="روّح بسرعة لقسم… (منتجات، طلبات، ورق)"
                onChange={(event) => setJump(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  const match = nav.find(([, name]) => name.includes(jump.trim()));
                  if (match && jump.trim()) { open(match[0]); setJump(""); }
                }} />
              {jump.trim() && (
                <div className="admin-jump-list" role="listbox" aria-label="أقسام مطابقة">
                  {nav.filter(([, name]) => name.includes(jump.trim())).map(([key, name]) => (
                    <button key={key} type="button" role="option" aria-selected={tab === key}
                      onClick={() => { open(key); setJump(""); }}>{name}</button>
                  ))}
                  {!nav.some(([, name]) => name.includes(jump.trim())) && (
                    <p className="muted">مفيش قسم بالاسم ده.</p>
                  )}
                </div>
              )}
            </div>
            </details>
            <button
              className="text-link refresh-data"
              disabled={busy}
              onClick={refreshManually}
            >
              تحديث البيانات
            </button>
          </div>
        </div>
        {data.demo && (
          <p className="notice admin-demoted-notice">
            بيئة تجربة: كل الخامات والأسعار والعملاء هنا وهميين. تسجيل الدخول
            فيها للتجربة فقط.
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
        {(['overview','production'] as const).map(section => (section==='overview'||can('orders')) && (tab===section || queueReturn?.tab===section) &&
          <div className="admin-home-board" key={`${section}:${data.person.id}:${data.permissions.join()}`} hidden={tab!==section}>
            <WorkQueue data={data} open={open} production={section==='production'} config={can("catalog") ? config : undefined}>
              {/* Home order: intervention → readiness → price centre →
                  today's queue → reports (inside WorkQueue). */}
              {section === "overview" && can("catalog") && config && homePriceSummary && (
                <details key={String(config.settings.pricesVerified)} className="overview-price-center"
                  open={homePriceSummary.states.needsAttention > 0 || !config.settings.pricesVerified || undefined}>
                  <summary>{priceStateHeadline(homePriceSummary.states)}</summary>
                  <PriceCenter config={config} openProducts={() => open("products")}
                    openSettings={() => open(can("settings") ? "settings" : "products")}
                    openSection={(target) => open(target)}
                    approveBasePrice={approveBasePrice} />
                </details>
              )}
            </WorkQueue>
          </div>)}
        {tab==='orders' && queueReturn && <button className="text-link" onClick={()=>{
          open(queueReturn.tab);
          requestAnimationFrame(()=>{
            const row=document.querySelector<HTMLButtonElement>(`[data-work-id="${CSS.escape(queueReturn.id)}"]`);
            if(row){window.scrollTo({top:queueReturn.scroll,behavior:'instant'});row.focus({preventScroll:true});row.scrollIntoView({block:'nearest'});}
          });
        }}>رجوع لقائمة العمل</button>}
        {tab === "storefront" && data.storefront && <HomeEditor key={`${data.storefront.version}-${editorReset}`} {...data.storefront} editorGuard={editorGuard} refresh={requireRefresh}/>}
        {tab === "products" && can("catalog") && config && <ProductManager key={editorReset} config={config} featured={data.featured} version={data.version} editorGuard={editorGuard} refresh={requireRefresh}/>}
        {tab === "choiceGroups" && can("catalog") && config && <ChoiceLibraryEditor key={editorReset} config={config} version={data.version} editorGuard={editorGuard} refresh={requireRefresh}/>}
        {tab !== "products" && tab !== "choiceGroups" && tab !== "priceTables" && Object.hasOwn(sectionNames, tab) && config && (tab==="settings"?can("settings"):can("catalog")) && (
          <ResourceEditor
            key={`${tab}-${data.version}`}
            section={tab as Section}
            config={config}
            version={data.version}
            busy={busy}
            action={action}
            ownerControls={data.person.role === "owner"}
          />
        )}
        {tab === "simulator" && can('catalog') && config && <Simulator config={config} openSection={(section) => open(section)} />}
        {tab === "priceTables" && can("catalog") && config && (
          <PriceTablesEditor key={data.version} config={config} version={data.version} busy={busy} action={action} />
        )}
        {tab === "orders" && <>{can("leads") && <WhatsAppLeads data={data} action={action} busy={busy} />}{(can("orders") || can("finance")) && <Orders target={target} data={data} action={action} busy={busy} />}</>}
        {tab === "quotations" && can("orders") && <QuoteDesk key={`${target?.status||""}:${target?.search||""}`} quotes={data.quotations} published={published} uncertain={uncertain} setUncertain={next=>{if(accessEpoch===accessVersion.current)setUncertain(next);}} reconcile={async()=>accessEpoch===accessVersion.current ? refresh() : undefined} initialFilter={target?.status || ""} initialQuery={target?.search || ""}
          canConvert={q=>!!q.offer && q.destination.trim().length>=10 && /^01[0125]\d{8}$/.test(q.phone) && !!data.salesCatalog?.shipping.length && q.items.every(item=>data.salesCatalog?.products.some(p=>p.id===item.product && !p.listed && p.name===item.title && p.quantities.includes(item.quantity)))}
          convert={q=>{if(pendingSale || source){setError('راجع الطلب السريع المفتوح الأول.');return;} setSource(q);open('pos');}}
          viewOrder={number=>open('orders',{search:number,id:data.orders.find(o=>o.number===number)?.id})}
          savedDraft={(number,draft)=>{if(accessEpoch===accessVersion.current)setData(current=> current && ({...current,quotations:current.quotations.map(q=>q.number===number && q.status==="pending" && (q.draft?.version??0)<draft.version ? {...q,draft}:q)}));}} />}
        {pendingSale && tab !== 'pos' && <button className="button" onClick={()=>open('pos')}>ارجع للطلب السريع</button>}
        {(tab === "pos" || pendingSale || source) && data.salesCatalog && (
          <div hidden={tab !== 'pos'}>
            <QuickOrder key={`${data.person.id}:${source?.number ?? ''}`} source={source} clearSource={()=>{if(accessEpoch===accessVersion.current)setSource(undefined);}} onPending={next=>{if(accessEpoch===accessVersion.current)setPendingSale(next);}} catalog={data.salesCatalog} refresh={requireRefresh} openSection={(section) => open(section)} />
          </div>
        )}
        {tab === "customers" && can('orders') && <Customers orders={data.orders} quotes={data.quotations} open={open} />}
        {tab === "reports" && data.report && (
          <section className="panel stack">
            <p>
              الأرقام لكل الفترة. قيمة المطبوعات المسلّمة بعد الخصم من غير الشحن. بنستبعد الطلبات اللي اتلغى دفعها أو اتردّ، وبنحتفظ بتكلفة إنتاجها لو اتسلّمت. الأرقام تقديرية ومش إثبات تحصيل أو صافي ربح. استفسارات واتساب وعروض الأسعار مش بتتحسب مبيعات هنا — المبيعات من الطلبات المسلّمة بس.
            </p>
            {(() => {
              const all: [string, string][] = [
                ["مبيعات مسلّمة", egp(data.report.revenue)],
                ["طلبات مسلّمة", String(data.report.delivered)],
                ["طلبات قيد التنفيذ والمتابعة", String(data.report.outstanding)],
                ["المبيعات ناقص تكلفة الإنتاج", egp(data.report.profit)],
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
            <h2>متابعة عروض الأسعار</h2>
            <p>في انتظار التسعير {data.report.pending} · في انتظار الرد {data.report.offered} · قبول {data.report.accepted} من {data.report.decisions} قرار {data.report.acceptance && <bdi>({data.report.acceptance}%)</bdi>}</p>
            <p>القبول مش عملية بيع. تكرار رقم الموبايل مؤشر تقريبي، لأن أكتر من عميل ممكن يستخدموا نفس الرقم.</p>
            <h2>المطبوعات المسلّمة قبل خصم الطلب والشحن</h2>
            {!data.report.products.length ? <p>لسه مفيش مبيعات مسلّمة محتسبة.</p> : data.report.products.map((product,index)=><div key={index} className="row between">
              <span><strong>{product.name}</strong> · عدد الطلبات {product.orders} · إجمالي الكمية {product.quantity}</span><bdi>{egp(product.value)}</bdi>
            </div>)}
          </section>
        )}
        {tab === "staff" && (
          <StaffEditor data={data} busy={busy} action={action} />
        )}
        {tab === "history" && (
          <section className="panel table-wrap">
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
                    <td>{new Date(item.date).toLocaleString("ar-EG")}</td>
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
                لسه مفيش تعديلات أسعار متسجلة. الخطوة الجاية: راجع الأسعار من مركز اعتماد الأسعار في الرئيسية، أو عدّل منتج من قسم المنتجات.{" "}
                <button type="button" className="text-link" onClick={() => open("products")}>افتح قسم المنتجات</button>
              </p>
            )}
          </section>
        )}
        {tab === "audit" && (
          <section className="panel table-wrap" tabIndex={0} aria-label="سجل النشاط">
            <table>
              <thead>
                <tr>
                  <th>الوقت</th>
                  <th>المستخدم</th>
                  <th>العملية</th>
                  <th>التفاصيل</th>
                </tr>
              </thead>
              <tbody>
                {data.audit.map((item) => (
                  <tr key={item.id}>
                    <td>{new Date(item.date).toLocaleString("ar-EG")}</td>
                    <td>{item.actor}</td>
                    <td>{auditActionLabel(item.action)}</td>
                    <td>{auditDetailsLabel(item.details)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.audit.length && (
              <p className="admin-empty" role="status">
                {isPrelaunch()
                  ? "سجل النشاط مخفي خلال الإطلاق الأولي لعزل بيانات المعاينة، فمش هيظهر هنا حتى لو فيه تعديلات متسجلة. تعديلات الأسعار بتظهر في «سجل الأسعار»."
                  : "لسه مفيش نشاط متسجل. تعديلات الإعدادات والأسعار والحسابات وحالة طلبات واتساب بتظهر هنا؛ تسجيل الدخول نفسه مش بيظهر في السجل ده."}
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
type Action = (
  operation: () => Promise<unknown>,
  message?: string,
) => Promise<void>;
function PaperPriceEquivalents({ record }: { record: Record<string, unknown> }) {
  const price = Number(record.pricePerUnit);
  if (!price) return <p role="status">السعر لسه صفر (غير مُسعّر). اكتب سعر وحدة الورق بالجنيه عشان يظهر سعر الشيت وسعر الألف.</p>;
  let perSheet: number | null = null;
  if (record.unit === "sheet") perSheet = price;
  else if (record.unit === "ream" && Number(record.sheetsPerReam) > 0)
    perSheet = price / Number(record.sheetsPerReam);
  else if (record.unit === "kg" && Number(record.gsm) > 0 && typeof record.sizeCm === "string") {
    const [w, h] = record.sizeCm.split("x").map(Number);
    if (w && h) perSheet = price * Number(record.gsm) * (w / 100) * (h / 100) / 1000;
  }
  if (perSheet === null)
    return <p role="status">كمّل عدد الشيتات في الرزمة (أو الجرام والمقاس لو السعر بالكيلو) عشان يظهر سعر الشيت وسعر الألف.</p>;
  return (
    <p>
      سعر الشيت الواحد: <strong>{egp(perSheet.toFixed(4))}</strong>
      {" · "}سعر الألف شيت: <strong>{egp((perSheet * 1000).toFixed(2))}</strong>
    </p>
  );
}
function ResourceEditor({
  section,
  config,
  version,
  busy,
  action,
  ownerControls,
}: {
  section: Section;
  config: ShopConfig;
  version: string;
  busy: boolean;
  action: Action;
  ownerControls: boolean;
}) {
  const [value, setValue] = useState<unknown>(structuredClone(config[section]));
  const [selected, setSelected] = useState(0);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const listSection = ["papers", "finishing", "sizes", "machines"].includes(section);
  const [percent, setPercent] = useState(5);
  const [file, setFile] = useState<File>();
  const [validating, setValidating] = useState(false);
  const [preview, setPreview] = useState<{ value: unknown; rows: number }>();
  const [importError, setImportError] = useState("");
  const records = Array.isArray(value)
    ? (value as Record<string, unknown>[])
    : null;
  const record = records ? records[selected] : value;
  function append() {
    const templates: Record<string, Record<string, unknown>> = {
      papers: {
        id: "",
        name: "",
        group: "",
        unit: "sheet",
        pricePerUnit: "0",
        gsm: null,
        sizeCm: "70x100",
        sheetsPerReam: null,
      },
      sizes: { id: "", name: "", width: 0, height: 0 },
      categories: { id: "", name: "", description: "", visible: true, sortOrder: 999, seoTitle: "", seoDescription: "", turnaroundText: "" },
      machines: {
        id: "",
        name: "",
        sheetW: 0,
        sheetH: 0,
        clickCostPerSheet: "",
        setupCost: "",
        setupSheets: 0,
        runWastePct: 0,
        finishingWastePct: 0,
      },
    };
    const template =
      (section === "categories" ? templates.categories : undefined) ||
      records?.[0] ||
      templates[section] ||
      (section === "finishing"
        ? {
            id: "new-finishing",
            name: "تشطيب جديد",
            basis: "per-sheet",
            price: "0",
            setupCost: "0",
            minCharge: "0",
          }
        : {
            code: "WELCOME",
            percent: 5,
            minimum: "100",
            expires: new Date(Date.now() + 86400000 * 30).toISOString(),
            active: false,
          });
    const next = structuredClone(template);
    if ("id" in next) next.id = `new-${crypto.randomUUID().slice(0, 8)}`;
    if ("name" in next) next.name = "صنف جديد";
    if ("slug" in next)
      Object.assign(next, {
        slug: next.id,
        active: false,
        image: "",
        inquiries: false,
        packs: [],
        listed: false,
        otherCategories: [],
        machineId: config.machines[0]?.id || "",
        sizeIds: [],
        paperIds: [],
        finishingIds: [],
      });
    if ("code" in next)
      next.code = `NEW-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    setValue([...(records || []), next]);
    setSelected(records?.length || 0);
    setEditing(records?.length || 0);
  }
  async function previewImport() {
    if (!file || validating || busy) return;
    setValidating(true);
    setPreview(undefined);
    setImportError("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("section", section);
      form.set("version", version);
      setPreview(await api("admin/excel", form));
    } catch (error) {
      setImportError((error as Error).message);
    } finally {
      setValidating(false);
    }
  }
  return (
    <section className="stack">
      <div className="panel stack">
        <div className="row between">
          <p>
            الأسعار بالجنيه، وأبعاد الطباعة بالملّي. حفظ القسم بيحدّث المنتجات
            المرتبطة بيه.
          </p>
          {records && (
            <button className="button secondary" onClick={append}>
              إضافة صنف
            </button>
          )}
        </div>
        {records && listSection && editing === null ? (
          <>
            <label className="field">
              بحث في {sectionNames[section]}
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="الاسم أو الكود أو المجموعة" />
            </label>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>الاسم</th><th>الكود / المجموعة</th><th>المواصفات</th><th>السعر / التكلفة (جنيه)</th><th>إجراءات</th></tr></thead>
                <tbody>
                  {records.map((item, index) => ({ item, index }))
                    .filter(({ item }) => [item.name, item.id, item.group].join(" ").toLowerCase().includes(query.trim().toLowerCase()))
                    .map(({ item, index }) => {
                      const price = Number(item.pricePerUnit ?? item.price ?? item.clickCostPerSheet ?? 0);
                      const specs = section === "papers"
                        ? `${item.gsm ? `${item.gsm} جرام · ` : ""}${item.sizeCm || ""} · ${item.unit === "ream" ? "رزمة" : item.unit === "kg" ? "كيلو" : "شيت"}`
                        : section === "finishing"
                          ? String(item.basis === "per-sheet" ? "لكل فرخ" : item.basis === "per-piece" ? "لكل قطعة" : "للشغلانة")
                          : section === "sizes"
                            ? `${item.width}×${item.height} مم`
                            : `فرخ ${item.sheetW}×${item.sheetH} مم`;
                      return (
                        <tr key={String(item.id || index)}>
                          <td><strong>{String(item.name || item.code || "صنف")}</strong></td>
                          <td><small dir="ltr">{String(item.id || "")}</small>{item.group ? <><br /><small>{String(item.group)}</small></> : null}</td>
                          <td>{specs}</td>
                          <td>
                            <input className="cell-input" inputMode="decimal"
                              aria-label={`سعر ${String(item.name || item.id)} بالجنيه`}
                              value={String(item.pricePerUnit ?? item.price ?? item.clickCostPerSheet ?? "")}
                              onChange={(event) => {
                                const field = "pricePerUnit" in item ? "pricePerUnit" : "price" in item ? "price" : "clickCostPerSheet";
                                setValue(records.map((row, i) => i === index ? { ...row, [field]: event.target.value } : row));
                              }} />
                            {price <= 0 && <><br /><span className="pm-status">لسه مش متسعّر</span></>}
                          </td>
                          <td>
                            <RowMenu label={`إجراءات ${String(item.name || item.id)}`} items={[
                              { label: "تعديل كامل", disabled: busy, onSelect: () => { setSelected(index); setEditing(index); } },
                              { label: "نسخ", disabled: busy, onSelect: () => {
                                const copy = structuredClone(item);
                                copy.id = `${String(item.id || "item")}-copy-${crypto.randomUUID().slice(0, 4)}`;
                                copy.name = `${String(item.name || "صنف")} (نسخة)`;
                                setValue([...records, copy]);
                                setSelected(records.length);
                                setEditing(records.length);
                              } },
                              { label: "حذف", danger: true, disabled: busy, onSelect: () => {
                                if (!window.confirm(`حذف «${String(item.name || item.id)}»؟ لو مربوط بمنتج أو اختيار عميل الحفظ هيترفض لحد ما تفك الربط.`)) return;
                                setValue(records.filter((_, i) => i !== index));
                                setEditing(null);
                                setSelected(0);
                              } },
                            ]} />
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
            <small>عدّل أو انسخ أو احذف من السطر، وبعدين احفظ القسم. السعر صفر يعني «لسه مش متسعّر» ومش بيتباع بيه.</small>
          </>
        ) : records && (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>الاسم</th><th>التفاصيل</th><th>الحالة</th><th>إجراءات</th></tr></thead>
              <tbody>
                {records.map((item, index) => (
                  <tr key={String(item.id || item.code || index)} aria-current={selected === index || undefined}>
                    <td><strong>{String(item.name || item.code || "صنف")}</strong></td>
                    <td>{section === "shipping" ? `رسوم ${egp(String(item.fee ?? "0"))}`
                      : section === "discounts" ? `خصم ${String(item.percent ?? "")}% · حد أدنى ${egp(String(item.minimum ?? "0"))}`
                      : String(item.description || item.id || "")}</td>
                    <td>{item.visible === false || item.enabled === false || item.active === false
                      ? <span className="pm-status">موقوف / مخفي</span> : "شغال"}</td>
                    <td>
                      <RowMenu label={`إجراءات ${String(item.name || item.code || "صنف")}`} items={[
                        { label: "تعديل كامل", disabled: busy, onSelect: () => setSelected(index) },
                        { label: "نسخ", disabled: busy, onSelect: () => {
                          const copy = structuredClone(item);
                          if ("id" in copy) copy.id = `${String(item.id || "item")}-copy-${crypto.randomUUID().slice(0, 4)}`;
                          if ("code" in copy) copy.code = `NEW-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
                          if ("name" in copy) copy.name = `${String(item.name || "صنف")} (نسخة)`;
                          setValue([...records, copy]);
                          setSelected(records.length);
                        } },
                        { label: item.visible === false || item.enabled === false || item.active === false ? "تفعيل" : "إيقاف", disabled: busy, onSelect: () => {
                          const field = "visible" in item ? "visible" : "enabled" in item ? "enabled" : "active";
                          setValue(records.map((row, i) => i === index ? { ...row, [field]: row[field] === false } : row));
                        } },
                        { label: "حذف", danger: true, disabled: busy, onSelect: () => {
                          if (!window.confirm(`حذف «${String(item.name || item.code || item.id)}»؟`)) return;
                          setValue(records.filter((_, i) => i !== index));
                          setSelected(0);
                        } },
                      ]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {section === "categories" && records && !!record && (
          <div className="row">
            <button type="button" className="button secondary" disabled={selected === 0}
              onClick={() => {
                const next = [...records];
                [next[selected - 1], next[selected]] = [next[selected], next[selected - 1]];
                next.forEach((item, index) => { item.sortOrder = (index + 1) * 10; });
                setValue(next); setSelected(selected - 1);
              }}>نقل لأعلى</button>
            <button type="button" className="button secondary" disabled={selected >= records.length - 1}
              onClick={() => {
                const next = [...records];
                [next[selected + 1], next[selected]] = [next[selected], next[selected + 1]];
                next.forEach((item, index) => { item.sortOrder = (index + 1) * 10; });
                setValue(next); setSelected(selected + 1);
              }}>نقل لأسفل</button>
            <button type="button" className="button secondary"
              onClick={() => setValue(records.map((item, index) =>
                index === selected ? { ...item, visible: item.visible === false } : item))}>
              {(record as Record<string, unknown>).visible === false ? "إظهار للعملاء" : "إخفاء عن العملاء"}
            </button>
            <small>التصنيف المخفي بيختفي من المتجر وصفحة التصنيف، ومنتجاته تفضل موجودة. احفظ بعد التعديل.</small>
          </div>
        )}
        {record && (!listSection || editing !== null) ? (
          listSection ? (
          <EditPage title={`تعديل ${sectionNames[section]} — ${String((record as Record<string, unknown>).name || "")}`}
            onBack={() => setEditing(null)}>
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              action(() => api("admin", { section, value, version }, "PATCH"));
            }}
          >
            <Editor
              key={selected}
              path={section==="settings" ? "operating" : "resource"}
              config={config}
              ownerControls={ownerControls}
              value={record}
              onChange={(next) =>
                setValue(
                  records
                    ? records.map((item, index) =>
                        index === selected ? next : item,
                      )
                    : next,
                )
              }
            />
            <div className="row">
              <button className="button" disabled={busy}>
                حفظ {sectionNames[section]}
              </button>
            </div>
          </form>
          </EditPage>
          ) : (
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              action(() => api("admin", { section, value, version }, "PATCH"));
            }}
          >
            <Editor
              key={selected}
              path={section==="settings" ? "operating" : "resource"}
              config={config}
              ownerControls={ownerControls}
              value={record}
              onChange={(next) =>
                setValue(
                  records
                    ? records.map((item, index) =>
                        index === selected ? next : item,
                      )
                    : next,
                )
              }
            />
            <div className="row">
              <button className="button" disabled={busy}>
                حفظ {sectionNames[section]}
              </button>
            </div>
          </form>
          )
        ) : listSection && records?.length ? (
          <form onSubmit={(event) => {
            event.preventDefault();
            action(() => api("admin", { section, value, version }, "PATCH"));
          }}>
            <button className="button" disabled={busy}>حفظ {sectionNames[section]}</button>
          </form>
        ) : (
          <p>القسم فاضي. اضغط إضافة صنف.</p>
        )}
      </div>
      {(section === "papers" || section === "finishing") && ownerControls && (
        <div className="panel stack">
          <h2>أنواع الورق والتشطيب الجاهزة</h2>
          <p>بيضيف أنواع الورق (130) وعمليات التشطيب (18) الناقصة بس، من غير ما يغيّر أي سعر كتبته قبل كده. الأسعار بتبدأ بصفر لحد ما تكتبها، والمنتج النشط مينفعش يستخدم ورق أو تشطيب سعره صفر.</p>
          <button className="button secondary" disabled={busy} onClick={() =>
            action(() => api("admin/master-data", {}), "تم استيراد أنواع الورق والتشطيب الناقصة.")
          }>
            استيراد أنواع الورق والتشطيب
          </button>
        </div>
      )}
      {section === "papers" && Boolean(record) && (
        <div className="panel stack">
          <h2>سعر الشيت وسعر الألف</h2>
          <PaperPriceEquivalents record={record as Record<string, unknown>} />
          <p>لو سعر الورق عندك بالألف شيت، اختار وحدة الشراء «رزمة» واكتب عدد الشيتات في الرزمة 1000 والسعر هو سعر الألف. راجع مقاس الورق (70x100 افتراضي) وعدد شيتات الرزمة قبل اعتماد الأسعار.</p>
        </div>
      )}
      {section === "papers" && (
        <form
          className="panel row"
          onSubmit={(event) => {
            event.preventDefault();
            action(
              () => api("admin", { percent, version }),
              "اتعدّلت أسعار كل الورق.",
            );
          }}
        >
          <label className="field">
            تعديل جماعي لكل أسعار الورق %
            <input
              type="number"
              min="-90"
              max="500"
              value={percent}
              onChange={(event) => setPercent(Number(event.target.value))}
            />
          </label>
          <button className="button secondary" disabled={busy}>
            تطبيق نسبة التعديل
          </button>
        </form>
      )}
      {section !== "settings" && (
        <div className="panel stack">
          <h2>نقل البيانات بـ Excel</h2>
          <p>
            حمّل الملف، عدّل ورقة {section}، وارفعه للمراجعة. الورق فيه أسعار
            نصية عشان دقة الكسور؛ سيب شكل الأعمدة زي ما هو. الاستيراد بيستبدل
            بيانات القسم بالكامل بعد الضغط على اعتماد.
          </p>
          <a className="text-link" href="/api/v1/admin/excel">
            تحميل ملف Excel الحالي ↙
          </a>
          <label className="field">
            ملف Excel
            <input
              type="file"
              accept=".xlsx"
              disabled={validating || busy}
              onChange={(event) => {
                setFile(event.target.files?.[0]);
                setPreview(undefined);
                setImportError("");
              }}
            />
          </label>
          <button
            className="button secondary"
            disabled={!file || busy || validating}
            onClick={previewImport}
          >
            {validating ? "جاري مراجعة الملف…" : "مراجعة الاستيراد"}
          </button>
          {importError && (
            <p className="error" role="alert">
              {importError}
            </p>
          )}
          {preview && (
            <div className="stack">
              <p className="notice">
                <bdi>{file?.name}</bdi> · {preview.rows} صف. راجع القيم قبل الاعتماد.
              </p>
              <pre className="json-preview" dir="ltr">
                {JSON.stringify(preview.value, null, 2)}
              </pre>
              <button
                className="button"
                disabled={busy}
                onClick={() =>
                  action(
                    () =>
                      api(
                        "admin",
                        { section, value: preview.value, version },
                        "PATCH",
                      ),
                    "اتحفظت بيانات الاستيراد.",
                  )
                }
              >
                اعتماد بيانات الاستيراد
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
function Simulator({ config, openSection }: {
  config: ShopConfig;
  openSection?: (section: "products" | "papers" | "finishing" | "machines") => void;
}) {
  if (!config.products.length)
    return (
      <section className="panel stack" aria-label="محاكي الأسعار">
        <h2>محاكي الأسعار لسه مش جاهز</h2>
        <p>مفيش منتجات أصلًا عشان تتحسب تكلفتها. الخطوة الجاية: أضف منتج من قسم المنتجات، وبعدين ارجع للمحاكي.</p>
        {openSection && <button type="button" className="text-link" onClick={() => openSection("products")}>افتح قسم المنتجات</button>}
      </section>
    );
  return <SimulatorForm config={config} openSection={openSection} />;
}
function SimulatorForm({ config, openSection }: {
  config: ShopConfig;
  openSection?: (section: "products" | "papers" | "finishing" | "machines") => void;
}) {
  const calculation = useRef(0);
  const formRef = useRef<HTMLFormElement>(null);
  const [productId, setProduct] = useState(config.products[0].id);
  const product = config.products.find((item) => item.id === productId)!;
  const [extras, setExtras] = useState(() => firstLine(product, false));
  const [quantity, setQuantity] = useState(product.quantities[0]);
  const [paperId, setPaper] = useState(product.paperIds[0]);
  const [sizeId, setSize] = useState(product.sizeIds[0]);
  const [sides, setSides] = useState(product.sides[0]);
  const [finishingIds, setFinishing] = useState<string[]>([]);
  const [result, setResult] = useState<{
    cost: string;
    price: string;
    profit: string;
    snapshot: unknown;
  }>();
  const [error, setError] = useState("");
  // Missing-field errors sit beside their field (never one generic
  // message), the first one takes focus, and entered values are kept.
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<"paper" | "size" | "sides" | "quantity" | "finishing" | "machine", string>>>({});
  function validateFields() {
    const errors: typeof fieldErrors = {};
    if (!product.listed) {
      const paper = config.papers.find((item) => item.id === paperId);
      if (!product.paperIds.length || !paper)
        errors.paper = "المنتج ده مش مربوط بورق. اربطه بورق من تعديل المنتج، أو أضف ورق من قسم الورق.";
      else if (Number(paper.pricePerUnit) <= 0)
        errors.paper = `سعر ورق «${paper.name}» لسه ما اتحددش. حط سعره من قسم الورق أو اختار ورق تاني متسعّر.`;
      else if (!paper.sizeCm || (paper.unit === "ream" && !paper.sheetsPerReam) || (paper.unit === "kg" && !paper.gsm))
        errors.paper = `مواصفات ورق «${paper.name}» ناقصة (مقاس الشيت أو عدد الشيتات أو الجرام). كمّلها من قسم الورق.`;
      if (!product.sizeIds.length || !config.sizes.some((item) => item.id === sizeId))
        errors.size = "المنتج ده مش مربوط بمقاس. اربطه بمقاس من تعديل المنتج.";
      if (!product.sides.length || !product.sides.includes(sides))
        errors.sides = "اختار عدد الأوجه المتاح للمنتج ده.";
      if (!product.quantities.length || !product.quantities.includes(quantity))
        errors.quantity = "اختار كمية من الكميات المتاحة للمنتج ده، أو أضف كميات من تعديل المنتج.";
      const unpricedFinishing = config.finishing.filter(
        (item) => finishingIds.includes(item.id) && Number(item.price) <= 0,
      );
      if (unpricedFinishing.length)
        errors.finishing = `سعر تشطيب «${unpricedFinishing.map((item) => item.name).join("، ")}» لسه ما اتحددش. حط سعره من قسم التشطيب أو شيله من الاختيار.`;
      if (!config.machines.some((item) => item.id === product.machineId))
        errors.machine = "المنتج ده مش مربوط بماكينة، فتكلفة الطباعة مش هتتحسب. اربطه بماكينة من تعديل المنتج أو أضف ماكينة وتكلفتها.";
    }
    setFieldErrors(errors);
    return errors;
  }
  const fieldError = (name: keyof typeof fieldErrors) =>
    fieldErrors[name] ? (
      <small className="error" id={`simulator-${name}-error`} role="alert">{fieldErrors[name]}</small>
    ) : null;
  const fieldAttrs = (name: keyof typeof fieldErrors) => ({
    name: `simulator-${name}`,
    "aria-invalid": Boolean(fieldErrors[name]),
    "aria-describedby": fieldErrors[name] ? `simulator-${name}-error` : undefined,
  });
  return (
    <form
      ref={formRef}
      className="panel stack"
      noValidate
      onChange={() => { calculation.current++; setResult(undefined); setError(""); }}
      onSubmit={async (event) => {
        event.preventDefault();
        const errors = validateFields();
        if (Object.keys(errors).length) {
          setError("");
          requestAnimationFrame(() =>
            formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
          return;
        }
        const current = ++calculation.current;
        setError("");
        try {
          const result = await api<{cost:string;price:string;profit:string;snapshot:unknown}>(
              "admin/simulate",
              product.listed
                ? extras
                : {
                    ...extras,
                    productId,
                    quantity,
                    paperId,
                    sizeId,
                    sides,
                    finishingIds,
                  },
            );
          if (current === calculation.current) setResult(result);
        } catch (error) {
          if (current === calculation.current) setError((error as Error).message);
        }
      }}
    >
      <label className="field">
        المنتج
        <select
          value={productId}
          onChange={(event) => {
            const next = config.products.find(
              (item) => item.id === event.target.value,
            )!;
            setProduct(next.id);
            setExtras(firstLine(next, false));
            setPaper(next.paperIds[0]);
            setSize(next.sizeIds[0]);
            setSides(next.sides[0]);
            setQuantity(next.quantities[0]);
            setFinishing([]);
            setResult(undefined);
          }}
        >
          {config.products.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <Options product={product} line={extras} change={setExtras} includeCustomerChoices={false} />
      {!product.listed && (
        <>
          <div className="editor-grid">
            <label className="field">
              الورق
              <select
                {...fieldAttrs("paper")}
                value={paperId ?? ""}
                onChange={(event) => setPaper(event.target.value)}
              >
                {config.papers
                  .filter((item) => product.paperIds.includes(item.id))
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                {!product.paperIds.length && <option value="">مفيش ورق مربوط بالمنتج</option>}
              </select>
              {fieldError("paper")}
            </label>
            <label className="field">
              المقاس
              <select
                {...fieldAttrs("size")}
                value={sizeId ?? ""}
                onChange={(event) => setSize(event.target.value)}
              >
                {config.sizes
                  .filter((item) => product.sizeIds.includes(item.id))
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                {!product.sizeIds.length && <option value="">مفيش مقاس مربوط بالمنتج</option>}
              </select>
              {fieldError("size")}
            </label>
            <label className="field">
              الأوجه
              <select
                {...fieldAttrs("sides")}
                value={sides ?? ""}
                onChange={(event) =>
                  setSides(Number(event.target.value) as 1 | 2)
                }
              >
                {product.sides.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
                {!product.sides.length && <option value="">مفيش أوجه متاحة</option>}
              </select>
              {fieldError("sides")}
            </label>
            <label className="field">
              الكمية
              <select
                {...fieldAttrs("quantity")}
                value={quantity ?? ""}
                onChange={(event) => setQuantity(Number(event.target.value))}
              >
                {product.quantities.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
                {!product.quantities.length && <option value="">مفيش كميات متاحة</option>}
              </select>
              {fieldError("quantity")}
            </label>
          </div>
          <fieldset {...fieldAttrs("finishing")} tabIndex={fieldErrors.finishing ? -1 : undefined}>
            <legend>التشطيب</legend>
            {fieldError("finishing")}
            {config.finishing
              .filter((item) => product.finishingIds.includes(item.id))
              .map((item) => (
                <label className="row" key={item.id}>
                  <input
                    type="checkbox"
                    checked={finishingIds.includes(item.id)}
                    onChange={(event) =>
                      setFinishing(
                        event.target.checked
                          ? [...finishingIds, item.id]
                          : finishingIds.filter((value) => value !== item.id),
                      )
                    }
                  />
                  {item.name}
                </label>
              ))}
          </fieldset>
        </>
      )}
      {fieldErrors.machine && (
        <p className="error" role="alert" id="simulator-machine-error">
          {fieldErrors.machine}{" "}
          {openSection && <button type="button" className="text-link" onClick={() => openSection("machines")}>افتح قسم الماكينات والتكاليف</button>}
        </p>
      )}
      {(fieldErrors.paper || fieldErrors.finishing) && openSection && (
        <p>
          {fieldErrors.paper && <button type="button" className="text-link" onClick={() => openSection("papers")}>افتح قسم الورق</button>}{" "}
          {fieldErrors.finishing && <button type="button" className="text-link" onClick={() => openSection("finishing")}>افتح قسم التشطيب</button>}
        </p>
      )}
      <button className="button">احسب التكلفة وسعر البيع</button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {result && (
        <>
          <div className="stats">
            {[
              ["تكلفة الإنتاج", result.cost],
              ["سعر البيع", result.price],
              ["الفرق قبل الشحن والمصاريف — مش صافي ربح", result.profit],
            ].map(([name, amount]) => (
              <div className="panel" key={name}>
                <small>{name}</small>
                <strong>{egp(amount)}</strong>
              </div>
            ))}
          </div>
          <details>
            <summary>تفاصيل حساب Print Calc</summary>
            <pre className="json-preview" dir="ltr">
              {JSON.stringify(result.snapshot, null, 2)}
            </pre>
          </details>
        </>
      )}
    </form>
  );
}
const leadStatusLabels = {
  new: "جديد — الرسالة غير مؤكدة",
  contacted: "تم الرد",
  waiting_details: "بانتظار التفاصيل",
  quote_created: "تم إنشاء عرض",
  done: "انتهت المتابعة",
} as const;
const leadOriginLabels: Record<string, string> = {
  product: "صفحة منتج", cart: "السلة", quote: "عرض سعر",
  floating: "زرار واتساب العائم", contact: "التواصل", home: "الرئيسية",
};
/** Every «أكد على واتساب» click with its complete details, recorded before
 * wa.me opened. The record proves the click; whether the message was
 * actually sent shows inside WhatsApp itself. */
function WhatsAppLeads({ data, action, busy }: { data: Data; action: Action; busy: boolean }) {
  if (!data.permissions.includes("leads")) return null;
  const leads = data.whatsappLeads ?? [];
  const fresh = leads.filter((lead) => lead.status === "new").length;
  const waLink = (phone: string) => {
    const digits = phone.replace(/\D/g, "");
    const intl = digits.startsWith("20") ? digits : digits.startsWith("0") ? `2${digits}` : digits;
    return intl.length >= 11 ? `https://wa.me/${intl}` : undefined;
  };
  return (
    <section className="panel stack" aria-label="طلبات واتساب">
      <div className="row between">
        <h2>طلبات واتساب{fresh ? ` (${fresh} جديد)` : ""}</h2>
        <small>كل ضغطة «أكد على واتساب» بتتسجل هنا بكل تفاصيلها قبل ما يفتح واتساب. التسجيل يثبت الضغطة، وتأكيد إرسال الرسالة بيبان في واتساب نفسه. دي استفسارات للمتابعة بس — مش طلبات ومش مبيعات، ومش بتتحسب في تقارير المبيعات مهما وصلت حالتها.</small>
      </div>
      {!leads.length ? (
        <p>لسه مفيش طلبات واتساب متسجلة. أول عميل يدوس «أكد على واتساب» هيظهر هنا بكل تفاصيله.</p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>المنتج</th><th>العميل</th><th>السعر والكمية</th><th>الحالة</th><th>إجراءات</th></tr></thead>
            <tbody>
              {leads.map((lead) => (
                <tr key={lead.id} data-status={lead.status}>
                  <td>
                    <strong>{lead.productName || "استفسار عام"}</strong>
                    <br /><small>{new Date(lead.createdAt).toLocaleString("ar-EG")} · {leadOriginLabels[lead.origin] ?? lead.origin}</small>
                    {lead.choices && <><br /><small>{lead.choices}</small></>}
                    {lead.notes && <><br /><small>ملاحظات: {lead.notes}</small></>}
                    {lead.destination && <><br /><small>العنوان: {lead.destination}</small></>}
                    {lead.orderRef && <><br /><small>رقم الطلب/العرض: <bdi dir="ltr">{lead.orderRef}</bdi></small></>}
                    {lead.page && <><br /><small dir="ltr">{lead.page}</small></>}
                    {lead.source && <><br /><small dir="ltr">{lead.source}</small></>}
                    {lead.referrer && <><br /><small>جاي من: <span dir="ltr">{lead.referrer}</span></small></>}
                  </td>
                  <td>
                    {lead.customerName || (lead.customerPhone ? "الاسم هيبان في واتساب" : "الاسم والتليفون هيبانوا في واتساب")}
                    {lead.customerPhone && <><br /><span dir="ltr">{lead.customerPhone}</span></>}
                    {lead.customerEmail && <><br /><span dir="ltr">{lead.customerEmail}</span></>}
                  </td>
                  <td>
                    {lead.shownPrice ? <>{egp(lead.shownPrice)}{lead.preliminaryPrice && <small> · مبدئي</small>}</> : "يُأكد على واتساب"}
                    {lead.quantity ? <><br /><small>الكمية {lead.quantity}</small></> : null}
                  </td>
                  <td>
                    <select className="cell-select" aria-label={`حالة طلب واتساب ${lead.productName || ""}`}
                      value={lead.status} disabled={busy}
                      onChange={(event) => void action(() => api("admin/whatsapp-leads", { id: lead.id, status: event.target.value }, "PATCH"))}>
                      {Object.entries(leadStatusLabels).map(([key, name]) => (
                        <option key={key} value={key}>{name}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <RowMenu label={`إجراءات طلب واتساب ${lead.productName || ""}`} items={[
                      ...(lead.customerPhone && waLink(lead.customerPhone)
                        ? [{ label: "فتح واتساب العميل", href: waLink(lead.customerPhone) }]
                        : []),
                      ...(lead.destination
                        ? [{ label: "نسخ العنوان", onSelect: () => void navigator.clipboard?.writeText(lead.destination ?? "") }]
                        : []),
                      ...(Object.entries(leadStatusLabels)
                        .filter(([key]) => key !== lead.status && key !== "new")
                        .map(([key, name]) => ({
                          label: `الحالة: ${name}`,
                          disabled: busy,
                          onSelect: () => void action(() => api("admin/whatsapp-leads", { id: lead.id, status: key }, "PATCH")),
                        }))),
                    ]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
function Orders({
  data,
  action,
  busy,
  target,
}: {
  data: Data;
  action: Action;
  busy: boolean;
  target?: QueueTarget;
}) {
  const [filter, setFilter] = useState(target?.status || "");
  const [search, setSearch] = useState(target?.search || "");
  const [oldest, setOldest] = useState(false);
  const [selected, setSelected] = useState(target?.id);
  const [expanded, setExpanded] = useState(false);
  const matches = data.orders.filter(
    (item) =>
      (!filter || item.status === filter) &&
      [item.number, item.customer?.name, item.customer?.phone].join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  );
  const order = matches.find((item) => item.id === selected);
  const orderId = order?.id;
  if (selected && !order) setSelected(undefined);
  useEffect(() => {
    if (!orderId) return;
    const frame = requestAnimationFrame(() => {
      const heading = document.querySelector<HTMLElement>(`.invoice[data-order-id="${CSS.escape(orderId)}"] h2`);
      heading?.focus();
      heading?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [orderId]);
  return (
    <div className="stack order-workspace">
      <div className="panel row">
        <label className="field">
          {data.permissions.includes("orders") ? "بحث بالطلب أو العميل" : "بحث برقم الطلب"}
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <label className="field">
          الحالة
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="">كل الحالات</option>
            {Object.entries(statusLabels).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">ترتيب الطلبات
          <select value={oldest ? "old" : "new"} onChange={(event) => setOldest(event.target.value === "old")}>
            <option value="new">الأحدث أولًا</option><option value="old">الأقدم أولًا</option>
          </select>
        </label>
        <span role="status">عدد النتائج {matches.length}</span>
      </div>
      {matches.length > 4 && <button type="button" className="text-link expand-orders" aria-expanded={expanded} aria-controls="order-list" onClick={()=>setExpanded(!expanded)}>
        {expanded ? "اختصر القائمة" : `اعرض كل الطلبات (${matches.length}) بدون تمرير داخل القائمة`}
      </button>}
      {!order && (
      <div id="order-list" className="admin-table-wrap" aria-label="قائمة الطلبات" role="region">
        <table className="admin-table">
          <thead><tr><th>رقم الطلب</th><th>العميل</th><th>المنتج</th><th>التاريخ</th><th>الإجمالي</th><th>الحالة</th><th>إجراءات</th></tr></thead>
          <tbody>
            {(oldest ? matches : matches.slice().reverse()).map((item) => (
              <tr key={item.id}>
                <td><strong dir="ltr">{item.number}</strong></td>
                <td>{item.customer?.name || "—"}{item.customer?.phone && <><br /><small dir="ltr">{item.customer.phone}</small></>}</td>
                <td>{item.lines[0]?.productName}{item.lines.length > 1 ? ` +${item.lines.length - 1}` : ""}</td>
                <td>{new Date(item.createdAt).toLocaleDateString("ar-EG")}</td>
                <td><strong><bdi>{egp(item.total)}</bdi></strong></td>
                <td><span className="job-status">{statusLabels[item.status]}</span></td>
                <td>
                  <RowMenu label={`إجراءات الطلب ${item.number}`} items={[
                    { label: "فتح التفاصيل والتعديل", onSelect: () => {
                      setSelected(item.id);
                      setExpanded(false);
                      requestAnimationFrame(() => document.querySelector<HTMLElement>(".invoice h2")?.focus());
                    } },
                    { label: "معاينة التتبع", href: `/track?order=${encodeURIComponent(item.number)}` },
                  ]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.orders.length && <p>لسه مفيش طلبات.</p>}
        {!!data.orders.length && !matches.length && (
          <p role="status">مفيش طلبات مطابقة. غيّر البحث أو الحالة.</p>
        )}
      </div>
      )}
      {order && (
      <EditPage title={`تفاصيل الطلب ${order.number}`} backLabel="رجوع لجدول الطلبات"
        onBack={() => setSelected(undefined)}>
      <section className="stack invoice" data-order-id={order.id}>
          <div className="row between">
            <h2 dir="ltr" tabIndex={-1}>{order.number}</h2>
          </div>
          <div className="next-step">
            {order.sourceQuote && <p>عرض السعر المقبول <bdi>{order.sourceQuote.number}</bdi></p>}
            {(!['cancelled','delivered'].includes(order.status) || order.paymentReversed || !order.customer) && <span>{statusLabels[order.status]}</span>}
            <h3>{nextStep(order, data.permissions)}</h3>
          </div>
          {order.customer && <p>
            {order.customer.name} ·{" "}
            <span dir="ltr">{order.customer.phone}</span>
            <br />
            {order.customer.address} · {order.shippingName}
          </p>}
          {order.lines.map((line, index) => (
            <div key={index} className="job-line">
              <strong>
                {line.productName} · {line.input?.packId ? 'باقة' : `${line.quantity} قطعة`} · {egp(line.price)}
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
              {flow[order.status].filter(status=>status!=='ready' || order.job?.checked).filter(status => !order.paymentReversed || !['production','ready','shipped'].includes(status)).filter((status) => status !== "production" ||
                (order.proof?.approvedAt && !order.paymentReversed && (['cod','whatsapp'].includes(order.payment) || order.paymentVerified))).map((status) => (
                <button
                  className={status === "cancelled" ? "button secondary cancel-job" : "button"}
                  disabled={busy}
                  key={status}
                  onClick={() => {
                    if (status === "cancelled" && !window.confirm(`تأكيد إلغاء الطلب ${order.number}؟`)) return;
                    void action(() => api("admin/orders", { id: order.id, status }, "PATCH"));
                  }}
                >{statusLabels[status]}</button>
              ))}
              {order.status === "design_review" && <ProofUpload key={`${order.id}:${order.proof?.id}:${!!order.proof?.feedback}`} id={order.id} previousProofId={order.proof?.id} reviewedFeedback={!!order.proof?.feedback} action={action} busy={busy} />}
            </div>
          )}
          <p>
            الطباعة {egp(order.subtotal)} · الخصم {egp(order.discount)} · الشحن{" "}
            {egp(order.shipping)}
          </p>
          <strong>الإجمالي {egp(order.total)}</strong>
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
                {statusLabels[item.status]} ·{" "}
                {new Date(item.date).toLocaleString("ar-EG")}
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
function Customers({ orders,quotes,open }: { orders: Data["orders"]; quotes: Data['quotations']; open:(section:Tab,selection:QueueTarget)=>void }) {
  const [query, setQuery] = useState("");
  const customers = new Map<
    string,
    { names: Set<string>; phone: string; orders: number; quotes: number }
  >();
  function add({name,phone}:{name:string;phone:string},kind:'orders'|'quotes') {
    const group=customers.get(phone) ?? {names:new Set<string>(),phone,orders:0,quotes:0};
    group.names.add(name);
    group[kind]++;
    customers.set(phone,group);
  }
  orders.forEach(order=>{if(order.customer)add(order.customer,'orders')});
  quotes.forEach(quote=>add(quote,'quotes'));
  const visible = [...customers.values()].filter((customer) =>
    `${[...customer.names].join(' ')} ${customer.phone}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <section className="panel table-wrap" tabIndex={0} aria-label="العملاء">
      <p>السجلات متجمّعة برقم الموبايل. اتأكد من اسم العميل لو الرقم مشترك.</p>
      <label className="field">بحث باسم العميل أو الموبايل<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      {!visible.length && <p role="status">مفيش عملاء مطابقين.</p>}
      <table>
        <thead>
          <tr>
            <th>العميل</th>
            <th>الموبايل</th>
            <th>عدد الطلبات</th>
            <th>عروض الأسعار</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((customer) => (
            <tr key={customer.phone}>
              <td>{[...customer.names].map(name=><div key={name}><bdi>{name}</bdi></div>)}</td>
              <td dir="ltr">{customer.phone}</td>
              <td>{customer.orders ? <button className="text-link" onClick={() => open('orders',{search:customer.phone})}>عرض الطلبات ({customer.orders})</button> : '—'}</td>
              <td>{customer.quotes ? <button className="text-link" onClick={() => open('quotations',{search:customer.phone})}>عرض التسعير ({customer.quotes})</button> : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
const roleTypeLabels = { owner: "مدير", accountant: "محدود", sales: "محدود" } as const;
const roleReadableLabels = { owner: "المالك", accountant: "حساب محدود", sales: "حساب محدود" } as const;
/** The owner record is created with name = login username, which reads
 * like a technical ID. Show a readable name/role instead and keep the
 * login name as a small secondary detail; internal IDs never render. */
const auditActionLabels: Record<string, string> = {
  "home.draft": "حفظ مسودة الرئيسية",
  "home.publish": "نشر الرئيسية",
  "master-data.imported": "استيراد بيانات الورق والتشطيب",
  "staff.updated": "تعديل حساب",
  "staff.created": "إنشاء حساب",
  "staff.password_reset": "تغيير كلمة مرور حساب",
  "whatsapp.lead": "ضغطة واتساب جديدة",
  "whatsapp.lead.status": "تغيير حالة متابعة واتساب",
  "order.created": "إنشاء طلب",
  "quotation.created": "طلب عرض سعر جديد",
  "quotation.offered": "إرسال عرض سعر",
  "backup.exported": "تحميل نسخة احتياطية",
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
    .trim();
  return cleaned || "—";
}
function accountDisplayName(person: Staff) {
  const name = person.name?.trim() ?? "";
  const looksTechnical = !name || name === person.username || /^[a-z0-9._-]+$/i.test(name);
  return looksTechnical ? roleReadableLabels[person.role] : name;
}
const defaultPermissions: Record<Staff["role"], string[]> = {
  owner: ["catalog", "orders", "leads", "finance", "staff", "settings", "backup"],
  accountant: ["finance"],
  sales: ["orders"],
};
function permissionSummary(person: Staff) {
  if (person.role === "owner") return "كل الصلاحيات";
  const list = person.permissions.length ? person.permissions : defaultPermissions[person.role];
  return list.map((permission) => permissionNames[permission as keyof typeof permissionNames]).join("، ") || "من غير صلاحيات";
}
/** Accounts in the clean list style: search, add, table, edit + password. */
function StaffEditor({
  data,
  action,
  busy,
}: {
  data: Data;
  action: Action;
  busy: boolean;
}) {
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [passwordFor, setPasswordFor] = useState<string>();
  const allPeople = data.staff.some((person) => person.id === data.person.id)
    ? data.staff
    : [data.person, ...data.staff];
  const people = allPeople.filter((person) =>
    person.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="stack">
      <div className="row between">
        <label className="field">
          بحث في الحسابات
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="الاسم" />
        </label>
        {!isPrelaunch() && (
          <button type="button" className="button" onClick={() => setAdding(!adding)}>
            إضافة حساب
          </button>
        )}
      </div>
      {isPrelaunch() ? (
        <p className="notice">
          خلال الإطلاق الأولي، صاحب المطبعة بيجهّز الحسابات الجديدة من خلال الإعداد الآمن.
        </p>
      ) : adding && (
        <form
          className="panel stack"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const values = new FormData(form);
            const type = values.get("type");
            values.delete("type");
            values.set("role", type === "manager" ? "owner" : "sales");
            action(async () => {
              await api("admin/staff", Object.fromEntries(values));
              form.reset();
              setAdding(false);
            });
          }}
        >
          <h2>إضافة حساب</h2>
          <label className="field">الاسم<input name="name" required /></label>
          <label className="field">البريد<input name="email" type="email" required dir="ltr" /></label>
          <label className="field">
            كلمة مرور مؤقتة (١٢ حرف على الأقل) — إنت اللي تحددها وتسلّمها بنفسك
            <input name="password" type="password" minLength={12} required autoComplete="new-password" />
          </label>
          <label className="field">
            النوع
            <select name="type" defaultValue="limited">
              <option value="limited">محدود — يشوف اللي تسمح بيه بس</option>
              <option value="manager">مدير — كل الصلاحيات</option>
            </select>
          </label>
          <button disabled={busy} className="button">إنشاء الحساب</button>
          <small>الحساب المحدود بيبدأ بصلاحية الطلبات، وتقدر تظبط صلاحياته من «تعديل» بعد الإنشاء. النظام مش بيبعت رسائل.</small>
        </form>
      )}
      <section className="panel admin-table-wrap" aria-label="الحسابات">
        <table className="admin-table">
          <thead>
            <tr><th>الاسم</th><th>النوع</th><th>الصلاحيات</th><th>الحالة</th><th>إجراءات</th></tr>
          </thead>
          <tbody>
            {people.map((person) => (
              <Fragment key={person.id}>
                <tr>
                  <td><strong>{accountDisplayName(person)}</strong>{person.id === data.person.id && <> <span className="pm-status">أنت</span></>}
                    {person.username && <><br /><small>اسم الدخول: <bdi dir="ltr">{person.username}</bdi></small></>}</td>
                  <td>{roleTypeLabels[person.role]}</td>
                  <td>{permissionSummary(person)}</td>
                  <td>{person.active ? "نشط" : "موقوف"}</td>
                  <td>
                    <RowMenu label={`إجراءات حساب ${accountDisplayName(person)}`} items={[
                      { label: "تعديل كامل", disabled: busy, onSelect: () => { setEditing(person.id); setPasswordFor(undefined); } },
                      ...(person.id !== data.person.id
                        ? [{ label: "تغيير كلمة المرور", disabled: busy, onSelect: () => { setPasswordFor(person.id); setEditing(undefined); } }]
                        : []),
                    ]} />
                  </td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
        {people.filter((person) => editing === person.id || passwordFor === person.id).map((person) => (
          <EditPage key={person.id}
            title={editing === person.id ? `تعديل حساب ${accountDisplayName(person)}` : `كلمة مرور ${accountDisplayName(person)}`}
            backLabel="رجوع لجدول الحسابات"
            onBack={() => { setEditing(undefined); setPasswordFor(undefined); }}>
              {editing === person.id ? (
                <Person key={JSON.stringify(person)} person={person} busy={busy} action={action} />
              ) : (
                <form className="stack" onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const password = String(new FormData(form).get("password") || "");
                  action(async () => {
                    await api("admin/staff/password", { id: person.id, password }, "PATCH");
                    form.reset();
                    setPasswordFor(undefined);
                  });
                }}>
                  <label className="field">
                    كلمة مرور جديدة لـ{accountDisplayName(person)} (١٢ حرف على الأقل)
                    <input name="password" type="password" minLength={12} required autoComplete="new-password" />
                  </label>
                  <button className="button" disabled={busy}>حفظ كلمة المرور</button>
                  <small>سلّمها له بنفسك. النظام مش بيبعتها ولا بيخزنها ظاهرة.</small>
                </form>
              )}
          </EditPage>
        ))}
        {!people.length && <p>مفيش حسابات مطابقة للبحث.</p>}
      </section>
    </div>
  );
}
function Person({
  person,
  busy,
  action,
}: {
  person: Staff;
  busy: boolean;
  action: Action;
}) {
  const [value, setValue] = useState(person);
  const limited = value.role !== "owner";
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        action(() => api("admin/staff", value, "PATCH"));
      }}
    >
      <label className="field">
        الاسم الظاهر في لوحة الإدارة
        <input
          value={value.name}
          required
          maxLength={120}
          onChange={(event) => setValue({ ...value, name: event.target.value })}
        />
        <small>ده الاسم اللي بيظهر في الحسابات وسجل النشاط. اسم الدخول نفسه مش بيتغيّر من هنا.</small>
      </label>
      <label className="field">
        النوع
        <select
          value={limited ? "limited" : "manager"}
          onChange={(event) =>
            setValue({ ...value, role: event.target.value === "manager" ? "owner" : "sales" })
          }
        >
          <option value="manager">مدير — كل الصلاحيات</option>
          <option value="limited">محدود — يشوف اللي تسمح بيه بس</option>
        </select>
      </label>
      <label className="row">
        <input
          type="checkbox"
          checked={value.active}
          onChange={(event) =>
            setValue({ ...value, active: event.target.checked })
          }
        />
        الحساب نشط
      </label>
      {limited && <>
        <p>حدد اللي الحساب ده يقدر يشوفه ويشتغل عليه:</p>
        {permissions.map((permission) => (
          <label className="row" key={permission}>
            <input
              type="checkbox"
              checked={(value.permissions.length ? value.permissions : defaultPermissions[value.role]).includes(permission)}
              onChange={(event) => {
                const current = value.permissions.length ? value.permissions : defaultPermissions[value.role];
                setValue({
                  ...value,
                  permissions: (event.target.checked
                    ? [...current, permission]
                    : current.filter((item) => item !== permission)) as Staff["permissions"],
                });
              }}
            />
            {permissionNames[permission]}
          </label>
        ))}
      </>}
      <button className="button secondary" disabled={busy}>
        حفظ
      </button>
    </form>
  );
}
