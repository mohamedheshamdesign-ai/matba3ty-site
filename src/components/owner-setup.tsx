"use client";
import { useState } from "react";
import { api } from "@/lib/client";
import { Admin } from "./admin";
export function OwnerSetup() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  if (done)
    return (
      <>
        <p className="notice" role="status">
          تم إنشاء الحساب. سجّل دخولك.
        </p>
        <Admin demo={false} />
      </>
    );
  return (
    <main className="login panel stack">
      <h1>إعداد حساب مالك المطبعة</h1>
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api(
              "setup",
              Object.fromEntries(new FormData(event.currentTarget)),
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
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button className="button" disabled={busy}>
          {busy ? "جاري الإعداد…" : "إنشاء حساب المالك"}
        </button>
      </form>
    </main>
  );
}
