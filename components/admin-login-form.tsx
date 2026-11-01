"use client";

import { useActionState } from "react";
import { Loader2, LockKeyhole } from "lucide-react";
import { loginAction, type LoginState } from "@/app/admin/login/actions";

const initialState: LoginState = {};

export function AdminLoginForm() {
  const [state, action, pending] = useActionState(loginAction, initialState);

  return (
    <form action={action} className="space-y-4">
      <div>
        <label className="label" htmlFor="email">
          البريد الإلكتروني
        </label>
        <input
          id="email"
          name="email"
          type="email"
          className="field"
          required
          autoComplete="username"
          dir="ltr"
        />
      </div>
      <div>
        <label className="label" htmlFor="password">
          كلمة المرور
        </label>
        <input
          id="password"
          name="password"
          type="password"
          className="field"
          required
          autoComplete="current-password"
          dir="ltr"
        />
      </div>
      {state.error && (
        <p className="rounded-md border border-danger/20 bg-danger/5 p-3 text-sm text-danger" role="alert">
          {state.error}
        </p>
      )}
      <button type="submit" className="btn-primary w-full" disabled={pending}>
        {pending ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <LockKeyhole className="size-4" aria-hidden />
        )}
        دخول لوحة الإدارة
      </button>
    </form>
  );
}
