"use client";

// One press makes a private link for the customer; copy it or send it.
import { useState } from "react";
import { Link2 } from "lucide-react";
import { api } from "@/lib/client";
import { privateLink, type PrivateKind } from "@/lib/private-link";
import { whatsappUrl } from "@/lib/whatsapp-order";
import { waLink } from "./lead-list";
import { CopyButton } from "./tracking";
import { WhatsAppIcon } from "./v2/icons";

export function PrivateLinkButton({ kind, number, phone, message }: {
  kind: PrivateKind; number: string; phone?: string;
  /** What to say above the link. */
  message: string;
}) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [closed, setClosed] = useState(false);
  const chat = phone && waLink(phone);
  async function make(only = false) {
    setBusy(true); setError("");
    try {
      const { token } = await api<{ token: string }>("admin/private-link", { kind, number, only });
      setLink(privateLink(window.location.origin, kind, number, token));
      setClosed(only);
    } catch (cause) { setError((cause as Error).message); } finally { setBusy(false); }
  }
  if (link) return (
    <div className="entry-saved private-link" role="status">
      <span>{closed ? "الروابط القديمة اتقفلت، وده الرابط الوحيد الشغّال." : "الرابط جاهز، ومحدش يفتحه غير اللي معاه."}</span>
      <CopyButton value={link} label="نسخ الرابط الخاص" />
      {chat && <a className="lead-reply" target="_blank" rel="noreferrer" href={whatsappUrl(chat.split("/").at(-1)!, `${message}\n${link}`)}>
        <WhatsAppIcon size={17} />ابعته للعميل على واتساب</a>}
      {!closed && <button type="button" className="text-link" disabled={busy} onClick={() => void make(true)}>بعتّه لحد غلط؟ اقفل الروابط القديمة</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
  return <>
    <button type="button" className="chip-button" disabled={busy} onClick={() => void make()}><Link2 size={17} aria-hidden /> {kind === "quote" ? "جهّز رابط العرض للعميل" : "جهّز رابط متابعة للعميل"}</button>
    {error && <p className="error" role="alert">{error}</p>}
  </>;
}
