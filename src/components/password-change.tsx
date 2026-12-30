"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PasswordInput } from "./password-input";
import { ask, ConfirmDialog } from "./confirm-dialog";

type Field = "currentPassword" | "newPassword" | "confirmPassword";
type Errors = Partial<Record<Field, string>>;
const leaveQuestion = {
  title: "تخرج قبل ما نتأكد إن كلمة المرور اتغيّرت؟",
  effect: "لو خرجت، سجّل الدخول بالجديدة لو اتحفظت، أو ارجع لمسؤول الحساب لاستعادة الدخول.",
  yes: "اخرج",
  no: "استنى هنا",
};
const uncertainNotice =
  "تعذّر تأكيد تغيير كلمة المرور. ما تبعتش الطلب تاني. سجّل الدخول بكلمة المرور الجديدة لو اتحفظت. لو الدخول ما نفعش، ارجع لمسؤول الحساب لاستعادة الدخول.";

export async function requestStaffSignOut(signal: AbortSignal): Promise<string> {
  const response = await fetch("/api/v1/auth", {
    method: "DELETE", credentials: "same-origin", cache: "no-store", signal,
  });
  const result: unknown = await response.json().catch(() => null);
  if (result && typeof result === "object") {
    const locallySignedOut = "localSignedOut" in result && result.localSignedOut === true;
    const revocationUnconfirmed = "globalRevocationUnconfirmed" in result && result.globalRevocationUnconfirmed === true;
    if (locallySignedOut) return revocationUnconfirmed || !response.ok
      ? "تم الخروج من هذا المتصفح. تعذّر تأكيد إنهاء الجلسات الأخرى؛ راجع مسؤول الحساب."
      : "تم تسجيل الخروج من هذا المتصفح.";
    if (response.ok && "ok" in result && result.ok === true)
      return revocationUnconfirmed
        ? "تم الخروج من هذا المتصفح. تعذّر تأكيد إنهاء الجلسات الأخرى؛ راجع مسؤول الحساب."
        : "تم تسجيل الخروج من هذا المتصفح.";
  }
  if (response.status === 401 || response.status === 403)
    return "الجلسة انتهت. سجّل الدخول تاني.";
  throw new Error("Staff sign out not confirmed");
}

export function PasswordChange({
  onChanged,
  onSignedOut,
  onPendingChange,
}: {
  onChanged: () => void;
  onSignedOut: (notice?: string) => void;
  onPendingChange: (pending: boolean) => void;
}) {
  const router = useRouter();
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  const pending = useRef(false);
  const holdRecheck = useRef(false);
  const active = useRef(true);
  const controller = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState<"saving" | "signing-out" | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);

  useEffect(() => {
    active.current = true;
    heading.current?.focus();
    return () => {
      active.current = false;
      controller.current?.abort();
      onPendingChange(false);
    };
  }, [onPendingChange]);

  useEffect(() => {
    const field = (["currentPassword", "newPassword", "confirmPassword"] as const)
      .find((name) => errors[name]);
    if (field) {
      const input = form.current?.elements.namedItem(field);
      if (input instanceof HTMLInputElement) input.focus();
    } else if (error || uncertain) feedback.current?.focus();
  }, [errors, error, uncertain]);

  /** Stops a link while the result is unknown, and follows it on a yes. */
  function beforeLink(event: { preventDefault: () => void }) {
    if (!pending.current && !holdRecheck.current) return;
    event.preventDefault();
    if (pending.current)
      return setError("استنّى تأكيد النتيجة قبل ما تسيب الصفحة. ما تبعتش تغيير كلمة المرور تاني.");
    void ask(leaveQuestion).then((yes) => {
      if (yes && !pending.current) router.push("/");
    });
  }

  useEffect(() => {
    if (!busy && !uncertain) return;
    function beforeUnload(event: BeforeUnloadEvent) {
      if (!pending.current && !holdRecheck.current) return;
      event.preventDefault();
      event.returnValue = true;
    }
    let agreed = false;
    const navigation = (window as Window & { navigation?: EventTarget & { traverseTo?: (key: string) => { finished: Promise<unknown> } } }).navigation;
    function traverse(event: Event) {
      const move = event as Event & {
        navigationType: string; destination: { sameDocument: boolean; key: string }; hashChange: boolean;
      };
      if (agreed || !move.cancelable || move.navigationType !== "traverse" ||
          !move.destination.sameDocument || move.hashChange) return;
      if (!pending.current && !holdRecheck.current) return;
      move.preventDefault();
      if (pending.current) return;
      // Asked in the page, so the move waits for the answer and is made again.
      const { key } = move.destination;
      void ask(leaveQuestion).then((yes) => {
        if (!yes || pending.current) return;
        agreed = true;
        const done = () => { agreed = false; };
        navigation?.traverseTo?.(key).finished.then(done, done);
      });
    }
    window.addEventListener("beforeunload", beforeUnload);
    navigation?.addEventListener("navigate", traverse);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      navigation?.removeEventListener("navigate", traverse);
    };
  }, [busy, uncertain]);

  function unknownResult() {
    holdRecheck.current = true;
    onPendingChange(true);
    form.current?.reset();
    setErrors({});
    setError("");
    setUncertain(true);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || uncertain) return;
    const values = new FormData(event.currentTarget);
    const currentPassword = String(values.get("currentPassword") ?? "");
    const newPassword = String(values.get("newPassword") ?? "");
    const confirmPassword = String(values.get("confirmPassword") ?? "");
    const next: Errors = {};
    if (!currentPassword) next.currentPassword = "اكتب كلمة المرور الحالية.";
    else if (currentPassword.length > 300)
      next.currentPassword = "كلمة المرور الحالية أطول من الحد المسموح. راجعها وحاول تاني.";
    if (newPassword.length < 12 || newPassword.length > 128)
      next.newPassword = "اختار كلمة مرور من 12 لحد 128 حرف.";
    else if (newPassword === currentPassword)
      next.newPassword = "اختار كلمة مرور مختلفة عن الحالية.";
    if (!confirmPassword || confirmPassword !== newPassword)
      next.confirmPassword = "التأكيد لازم يطابق كلمة المرور الجديدة بالضبط.";
    setErrors(next);
    setError("");
    if (Object.keys(next).length) return;

    pending.current = true;
    onPendingChange(true);
    setBusy("saving");
    const request = new AbortController();
    controller.current = request;
    const timeout = window.setTimeout(() => request.abort(), 20000);
    try {
      const response = await fetch("/api/v1/auth/password", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        // Confirmation is local only. Preserve both credentials exactly as entered.
        body: JSON.stringify({ currentPassword, newPassword }),
        signal: request.signal,
      });
      if (!active.current) return;
      if (response.status === 400) {
        setErrors({ newPassword: "راجع شروط كلمة المرور الجديدة وحاول تاني." });
      } else if (response.status === 401) {
        const input = form.current?.elements.namedItem("currentPassword");
        if (input instanceof HTMLInputElement) input.value = "";
        setErrors({ currentPassword: "راجع كلمة المرور الحالية. لو الجلسة انتهت، سجّل الخروج وادخل تاني." });
      } else if (response.status === 403) {
        form.current?.reset();
        onSignedOut("الجلسة انتهت. سجّل الدخول تاني.");
      } else if (response.status === 429) {
        setError("محاولات كتير. استنّى شوية قبل ما تحاول تاني.");
      } else if (!response.ok) {
        unknownResult();
      } else {
        const result: unknown = await response.json();
        if (!active.current) return;
        if (result && typeof result === "object" && "ok" in result && result.ok === true) {
          form.current?.reset();
          onChanged();
        } else unknownResult();
      }
    } catch {
      if (active.current) unknownResult();
    } finally {
      window.clearTimeout(timeout);
      if (controller.current === request) controller.current = null;
      pending.current = false;
      if (active.current) {
        onPendingChange(holdRecheck.current);
        setBusy(null);
      }
    }
  }

  async function signOut() {
    if (pending.current) return;
    pending.current = true;
    onPendingChange(true);
    setBusy("signing-out");
    setError("");
    const request = new AbortController();
    controller.current = request;
    const timeout = window.setTimeout(() => request.abort(), 15000);
    try {
      const message = await requestStaffSignOut(request.signal);
      if (!active.current) return;
      form.current?.reset();
      onSignedOut(uncertain ? `${uncertainNotice} ${message}` : message);
    } catch {
      if (active.current) setError("تعذّر تأكيد تسجيل الخروج. حاول تسجيل الخروج تاني.");
    } finally {
      window.clearTimeout(timeout);
      if (controller.current === request) controller.current = null;
      pending.current = false;
      if (active.current) {
        onPendingChange(holdRecheck.current);
        setBusy(null);
      }
    }
  }

  return (
    <main className="login panel stack" aria-labelledby="password-change-heading">
      <Link className="wordmark" href="/" aria-disabled={busy !== null}
        style={{ display: "inline-flex", alignItems: "center", minHeight: 44, minWidth: 44 }}
        onNavigate={beforeLink}>
        <Image src="/shop/logo-dark.svg" alt="مطبعتي" width={114} height={47} />
      </Link>
      <h1 id="password-change-heading" ref={heading} tabIndex={-1}
        style={{ lineHeight: 1.4, letterSpacing: "normal" }}>غيّر كلمة المرور قبل الدخول</h1>
      <p className="muted">لازم تغيّر كلمة المرور المؤقتة قبل ما تفتح الإدارة. بعد الحفظ هتسجّل الدخول من جديد.</p>
      {uncertain ? (
        <p className="notice" role="alert" ref={feedback} tabIndex={-1}>{uncertainNotice}{error && <span> {error}</span>}</p>
      ) : (
        <form ref={form} className="stack" noValidate onSubmit={submit} aria-busy={busy === "saving"}>
          <p id="password-change-help" className="muted">كلمة المرور الجديدة من <bdi>12–128</bdi> حرف، ومختلفة عن الحالية. المسافات بتتحسب زي ما كتبتها.</p>
          {([
            ["currentPassword", "كلمة المرور الحالية", "current-password"],
            ["newPassword", "كلمة المرور الجديدة", "new-password"],
            ["confirmPassword", "تأكيد كلمة المرور الجديدة", "new-password"],
          ] as const).map(([name, label, autocomplete]) => (
            <label className="field" key={name}>
              {label}
              <PasswordInput
                name={name}
                required
                dir="ltr"
                autoComplete={autocomplete}
                autoCapitalize="none"
                spellCheck={false}
                minLength={name === "currentPassword" ? 1 : 12}
                disabled={busy !== null}
                aria-invalid={!!errors[name]}
                aria-describedby={`password-change-help${errors[name] ? ` ${name}-error` : ""}`}
              />
              {errors[name] && <span id={`${name}-error`} className="error">{errors[name]}</span>}
            </label>
          ))}
          {error && <p className="error" role="alert" ref={feedback} tabIndex={-1}>{error}</p>}
          <button className="button" disabled={busy !== null}>
            {busy === "saving" ? "جاري حفظ كلمة المرور…" : "حفظ كلمة المرور الجديدة"}
          </button>
        </form>
      )}
      {busy && <p role="status">{busy === "saving" ? "بنحفظ كلمة المرور. استنّى تأكيد النتيجة." : "جاري تسجيل الخروج…"}</p>}
      <button className="button secondary" type="button" disabled={busy !== null} onClick={signOut}>
        {uncertain ? "تسجيل الخروج والعودة للدخول" : "تسجيل الخروج"}
      </button>
      <Link className="text-link" href="/" aria-disabled={busy !== null}
        style={{ display: "inline-flex", alignItems: "center", minHeight: 44, minWidth: 44 }}
        onNavigate={beforeLink}>ارجع للمتجر</Link>
      <ConfirmDialog />
    </main>
  );
}
