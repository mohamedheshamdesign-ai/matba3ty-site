/* eslint-disable @next/next/no-html-link-for-pages -- global 404 bypasses
   routing/layouts, so plain anchors are the correct navigation here. */
// Global 404 for unmatched routes (multiple root layouts, so Next skips
// layout rendering): self-contained Arabic branded page with product
// suggestions and a WhatsApp path instead of the default English 404.
import type { Metadata } from "next";
import Image from "next/image";
import "./v2.css";
import { publicCatalogForState } from "@/lib/pricing";
import { readState } from "@/lib/storage";
import { whatsappUrl } from "@/lib/whatsapp-order";
import { WhatsAppLeadLink } from "@/components/whatsapp-lead-link";

export const metadata: Metadata = { title: "الصفحة مش موجودة | مطبعتي", robots: { index: false } };

export default async function GlobalNotFound() {
  // WhatsApp number from the owner's dashboard settings, never hardcoded.
  let whatsapp = "";
  try {
    whatsapp = publicCatalogForState(await readState()).settings.whatsapp;
  } catch {
    // 404 must render even when shop storage is unavailable.
  }
  return (
    <html lang="ar" dir="rtl">
      <body style={{ background: "#ffffff", color: "#172039", margin: 0, padding: "72px 20px", textAlign: "center" }}>
        <main>
        <p style={{ margin: "0 0 24px", display: "flex", justifyContent: "center" }}><a href="/" aria-label="مطبعتي الرئيسية"><Image src="/shop/logo-dark.svg" alt="مطبعتي" width={132} height={54} /></a></p>
        <h1 style={{ fontSize: 32, lineHeight: 1.3, margin: "0 0 12px" }}>الصفحة مش موجودة — بس مطبوعاتك موجودة.</h1>
        <p style={{ margin: "0 auto 24px", maxWidth: 480, lineHeight: 1.8 }}>
          ممكن اللينك اتغيّر أو اتكتب غلط. جرّب توصل للي محتاجه من هنا، أو كلمنا واتساب وهنساعدك.
        </p>
        <nav style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <a href="/products" style={{ background: "#172039", color: "#fff", padding: "14px 28px", borderRadius: 12, textDecoration: "none", fontWeight: 800, display: "inline-flex", alignItems: "center", minHeight: 52 }}>كل المطبوعات</a>
          <a href="/products/business-cards" style={{ background: "#fff", color: "#172039", padding: "14px 28px", borderRadius: 12, textDecoration: "none", fontWeight: 800, border: "2px solid #172039", display: "inline-flex", alignItems: "center", minHeight: 52 }}>كروت شخصية</a>
          <a href="/quote" style={{ background: "#fff", color: "#172039", padding: "14px 28px", borderRadius: 12, textDecoration: "none", fontWeight: 800, border: "2px solid #172039", display: "inline-flex", alignItems: "center", minHeight: 52 }}>اطلب عرض سعر</a>
          {whatsapp && (<WhatsAppLeadLink href={whatsappUrl(whatsapp, "أهلًا مطبعتي، مش لاقي صفحة على الموقع ومحتاج مساعدة.")} lead={{ origin: "contact", notes: "وصل من صفحة 404" }}><span style={{ background: "#0e7a3e", color: "#fff", padding: "14px 28px", borderRadius: 12, fontWeight: 800, display: "inline-flex", alignItems: "center", minHeight: 52 }}>كلمنا واتساب</span></WhatsAppLeadLink>)}
        </nav>
        </main>
      </body>
    </html>
  );
}
