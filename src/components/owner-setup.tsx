"use client";
import { useState } from "react";
import { api } from "@/lib/client";
import { Admin } from "./admin";
import Link from "next/link";
import Image from "next/image";
import { PasswordInput } from "./password-input";
import { useRouter } from "next/navigation";
export function OwnerSetup({ recovery = false, passwordRecovery = false, blocked = false }: { recovery?: boolean; passwordRecovery?: boolean; blocked?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  if (blocked) return (
    <main className="login panel stack">
      <Link className="wordmark" href="/" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, minWidth: 44 }}>
        <Image src="/shop/logo-white.svg" alt="مطبعتي" width={114} height={47} />
      </Link>
      <h1>الإعداد متوقف مؤقتًا</h1>
      <p role="status">فيه حساب أو بيانات محتاجة مراجعة قبل الإعداد، فوقفنا الإعداد عشان ما نكررش إنشاء حساب أو نغيّر بيانات موجودة. راجع إعدادات الاستضافة وقاعدة البيانات، أو تواصل مع الدعم.</p>
      <Link className="text-link" href="/">ارجع للمتجر</Link>
    </main>
  );
  if (done)
    return (
      <>
        <p className="notice" role="status" style={{ maxWidth: 450, margin: "8vh auto 0" }}>
          {passwordRecovery ? "تم التحقق من حالة كلمة المرور. سجّل الدخول بكلمة المرور الحالية." : recovery ? "تم التحقق من الإعداد السابق. سجّل دخولك وغيّر كلمة المرور الأولى." : "تم إنشاء حساب المالك. سجّل دخولك وغيّر كلمة المرور الأولى."}
        </p>
          <Admin demo={false} />
      </>
    );
  return (
    <main className="login panel stack">
      <Link className="wordmark" href="/" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, minWidth: 44 }}>
        <Image src="/shop/logo-white.svg" alt="مطبعتي" width={114} height={47} />
      </Link>
      <h1>{passwordRecovery ? "استعادة الدخول بعد تغيير كلمة المرور" : recovery ? "استكمال إعداد حساب المالك" : "إعداد حساب مالك المطبعة"}</h1>
      {recovery && <p className="notice" role="status">{passwordRecovery ? "هنراجع نتيجة العملية المحفوظة. لن نعيد تغيير كلمة المرور. لو تعذّر تأكيد النتيجة، يظل الحساب متوقفاً للمراجعة الآمنة." : "عملية الإعداد السابقة لم تكتمل. ما تعيدش إنشاء الحساب؛ هنراجع العملية المحفوظة بأمان."}</p>}
      {passwordRecovery ? <form className="stack" onSubmit={async event => {
        event.preventDefault(); setBusy(true); setError("");
        try {
          await api("auth/recovery", { username, password });
          router.push("/admin");
        } catch (failure) { setError((failure as Error).message); }
        finally { setBusy(false); }
      }}>
        <label className="field">اسم المستخدم<input value={username} onChange={event => setUsername(event.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} dir="ltr" required disabled={busy} /></label>
        <label className="field">كلمة المرور الحالية<PasswordInput value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" autoCapitalize="none" spellCheck={false} dir="ltr" required disabled={busy} /></label>
        <p className="muted">لن نعيد تغيير كلمة المرور. نتحقق من الحساب النشط وحالة العملية المحفوظة قبل إزالة القفل.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button" disabled={busy}>{busy ? "جاري التحقق…" : "تحقق واستعادة الدخول"}</button>
      </form> : <form
        className="stack"
        aria-busy={busy}
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api(
              "setup",
              {
                ...Object.fromEntries(new FormData(event.currentTarget)),
                ...(recovery && { action: "reconcile" }),
              },
            );
            setDone(true);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="field">
          رمز الإعداد الخاص
          <PasswordInput
            name="token"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            dir="ltr"
            minLength={32}
            maxLength={256}
            required
            disabled={busy}
            aria-describedby="setup-token-hint"
          />
          <small id="setup-token-hint">الرمز اللي حطيته في إعدادات الاستضافة باسم OWNER_SETUP_TOKEN — 32 حرف على الأقل. الصقه زي ما هو.</small>
        </label>
        {!recovery && <>
        <label className="field">
          اسم المستخدم
          <input
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            pattern="[a-zA-Z0-9_\-]{3,32}"
            title="من 3 إلى 32 حرفًا إنجليزيًا أو رقمًا أو شرطة (-) أو شرطة سفلية (_)."
            dir="ltr"
            required
            disabled={busy}
          />
          <small>من 3 إلى 32 حرفًا إنجليزيًا أو رقمًا أو شرطة (-) أو شرطة سفلية (_).</small>
        </label>
        <label className="field">
          بريد الاسترداد
          <input
            type="email"
            name="email"
            dir="ltr"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="email"
            required
            disabled={busy}
          />
        </label>
        <label className="field">
          كلمة المرور
          <PasswordInput
            name="password"
            dir="ltr"
            autoComplete="new-password"
            autoCapitalize="none"
            spellCheck={false}
            required
            minLength={12}
            maxLength={128}
            disabled={busy}
          />
          <small>من 12 إلى 128 حرف.</small>
        </label>
        </>}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button className="button" disabled={busy}>
          {busy ? "جاري الإعداد…" : recovery ? "استكمال الإعداد بأمان" : "إنشاء حساب المالك"}
        </button>
      </form>}
      <Link className="text-link" href="/" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, minWidth: 44 }}>ارجع للمتجر</Link>
    </main>
  );
}
