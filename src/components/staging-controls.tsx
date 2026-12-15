"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import {
  isStaging,
  outcomeLabels,
  outcomes,
  type DemoOutcome,
} from "@/lib/staging";

type StagingOrder = { number: string; demoPayment?: DemoOutcome };

export function StagingPaymentResult({ order }: { order: StagingOrder }) {
  if (!isStaging() || !order.demoPayment) return null;
  return (
    <small className="block">
      نتيجة محاكاة الدفع: {outcomeLabels[order.demoPayment]}
    </small>
  );
}

export function StagingPaymentSimulator({
  number,
  token,
  demoPayment,
  onOutcome,
  disabled = false,
}: StagingOrder & {
  onOutcome?: (outcome: DemoOutcome) => void;
  token?: string;
  disabled?: boolean;
}) {
  const [outcome, setOutcome] = useState<DemoOutcome>(demoPayment ?? outcomes[0]);
  const [savedOutcome, setSavedOutcome] = useState(demoPayment);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!isStaging()) return null;

  return (
    <form
      className="notice stack"
      aria-labelledby={`staging-payment-${number}`}
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy || disabled) return;
        setBusy(true);
        setError("");
        try {
          const result = await api<{ outcome: DemoOutcome }>("staging/payment", {
            number,
            token: token || "",
            outcome,
          });
          if (!outcomes.includes(result?.outcome)) throw new Error();
          setOutcome(result.outcome);
          setSavedOutcome(result.outcome);
          onOutcome?.(result.outcome);
        } catch {
          setError("تعذّر تأكيد حفظ النتيجة. راجع التتبّع وجرّب تاني.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <div>
        <h2 id={`staging-payment-${number}`}>محاكي الدفع — اختبار فقط</h2>
        <p>جرّب نتيجة الدفع من غير خصم أو تحصيل أي مبلغ.</p>
      </div>
      <label className="field">
        <span>نتيجة الاختبار للطلب <bdi dir="ltr">{number}</bdi></span>
        <select
          value={outcome}
          disabled={busy || disabled}
          onChange={(event) => {
            setOutcome(event.target.value as DemoOutcome);
            setError("");
          }}
        >
          {outcomes.map((value) => (
            <option key={value} value={value}>
              {outcomeLabels[value]}
            </option>
          ))}
        </select>
      </label>
      <button className="button secondary" type="submit" disabled={busy || disabled}>
        احفظ نتيجة الاختبار
      </button>
      <p role="status">
        {busy ? "جاري حفظ النتيجة…" : savedOutcome && `آخر نتيجة محفوظة للمحاكاة: ${outcomeLabels[savedOutcome]}`}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
