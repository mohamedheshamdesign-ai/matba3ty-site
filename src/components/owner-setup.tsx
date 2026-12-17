"use client";
import { useState } from "react";
import { api } from "@/lib/client";
import { Admin } from "./admin";
import Link from "next/link";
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
      <h1>الإعداد متوقف مؤقتًا</h1>
      <p role="status">فيه حساب أو بيانات محتاجة مراجعة آمنة قبل الإعداد. مش هنكرر إنشاء حساب أو نغيّر بيانات موجودة.</p>
      <Link className="text-link" href="/">ارجع للمتجر</Link>
    </main>
  );
  if (done)
    return (
      <>
        <p className="notice" role="status">
          {passwordRecovery ? "تم التحقق من حالة كلمة المرور. سجّل الدخول بكلمة المرور الحالية." : recovery ? "تم التحقق من الإعداد السابق. سجّل دخولك وغيّر كلمة المرور الأولى." : "تم إنشاء حساب المالك. سجّل دخولك وغيّر كلمة المرور الأولى."}
        </p>
          <Admin demo={false} />
      </>
    );
  return (
    <main className="login panel stack">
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
        <label>اسم المستخدم<input value={username} onChange={event => setUsername(event.target.value)} autoComplete="username" dir="ltr" required /></label>
        <label>كلمة المرور الحالية<input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" dir="ltr" required /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <p className="muted">لن نعيد تغيير كلمة المرور. نتحقق من الحساب النشط وحالة العملية المحفوظة قبل إزالة القفل.</p>
        <button className="button" disabled={busy}>{busy ? "جاري التحقق…" : "تحقق واستعادة الدخول"}</button>
      </form> : <form
        className="stack"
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
        <label>
          رمز الإعداد الخاص
          <input
            name="token"
            type="password"
            autoComplete="off"
            dir="ltr"
            minLength={32}
            maxLength={256}
            required
          />
        </label>
        {!recovery && <>
        <label>
          اسم المستخدم
          <input
            name="username"
            autoComplete="username"
            pattern="[a-zA-Z0-9_\-]{3,32}"
            dir="ltr"
            required
          />
          <small>من ٣ إلى ٣٢ حرف إنجليزي أو رقم أو شرطة.</small>
        </label>
        <label>
          بريد الاسترداد
          <input
            type="email"
            name="email"
            dir="ltr"
            autoComplete="email"
            required
          />
        </label>
        <label>
          كلمة المرور
          <input
            type="password"
            name="password"
            dir="ltr"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={100}
          />
          <small>١٢ حرف على الأقل</small>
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
    </main>
  );
}
