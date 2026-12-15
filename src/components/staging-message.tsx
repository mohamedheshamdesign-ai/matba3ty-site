"use client";
import { useState } from "react";
import { api } from "@/lib/client";
import { isStaging } from "@/lib/staging";

const channels = { phone: "مكالمة", email: "بريد إلكتروني", whatsapp: "واتساب" };
export function StagingMessage({ channel }: { channel: keyof typeof channels }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  if (!isStaging()) return null;
  return <div>
    <button type="button" className="text-link" disabled={busy} onClick={async () => {
      setBusy(true);
      try {
        await api("staging/message", { channel });
        setMessage("تم تسجيل التجربة في سجل الإدارة. لم يتم التواصل مع أحد.");
      } catch { setMessage("تعذّر تأكيد التسجيل. لم يتم التواصل مع أحد."); }
      finally { setBusy(false); }
    }}>تجربة {channels[channel]} بدون إرسال</button>
    <div role="status">{message}</div>
  </div>;
}
