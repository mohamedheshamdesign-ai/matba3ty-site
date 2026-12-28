"use client";
import { useState, type InputHTMLAttributes } from "react";

// Password field with a show/hide word. The button exists only while there is
// something to show, so an empty field stays an empty field.
export function PasswordInput({ onChange, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  const [typed, setTyped] = useState(false);
  const filled = props.value === undefined ? typed : String(props.value) !== "";
  return (
    <span className="password-input" data-filled={filled || undefined}>
      <input
        {...props}
        type={shown && filled ? "text" : "password"}
        onChange={(event) => {
          setTyped(event.target.value !== "");
          onChange?.(event);
        }}
      />
      {filled && (
        <button
          type="button"
          className="password-toggle"
          aria-pressed={shown}
          aria-label={shown ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
          disabled={props.disabled}
          onClick={() => setShown((value) => !value)}
        >
          {shown ? "إخفاء" : "إظهار"}
        </button>
      )}
    </span>
  );
}
