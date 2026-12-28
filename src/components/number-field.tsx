"use client";

import { useState } from "react";
import { plainNumber } from "@/lib/number-input";

/** A numeric box that keeps what is being typed ("12." on the way to
 * "12.5") and reports a number only when the text is one. */
export function NumberInput({ value, onChange, ...rest }: {
  value: number;
  onChange: (value: number) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">) {
  const [draft, setDraft] = useState<string>();
  return (
    <input dir="ltr" inputMode="decimal" {...rest}
      value={draft ?? String(value)}
      onChange={(event) => {
        const text = plainNumber(event.target.value);
        if (!/^\d*\.?\d*$/.test(text)) return;
        setDraft(text);
        onChange(Number(text) || 0);
      }}
      onBlur={() => setDraft(undefined)} />
  );
}
