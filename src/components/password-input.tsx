"use client";
import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

// Password field with a 44px show/hide toggle, for auth screens where a
// long masked password is typed on mobile.
export function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  return (
    <span className="password-input">
      <input {...props} type={shown ? "text" : "password"} />
      <button
        type="button"
        className="password-toggle"
        aria-pressed={shown}
        aria-label={shown ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
        disabled={props.disabled}
        onClick={() => setShown((value) => !value)}
      >
        {shown ? <EyeOff size={20} /> : <Eye size={20} />}
      </button>
    </span>
  );
}
