/* eslint-disable @next/next/no-html-link-for-pages -- global 404 bypasses
   routing/layouts, so plain anchors are the correct navigation here. */
// Global 404 for unmatched routes (multiple root layouts, so Next skips
// layout rendering): self-contained Arabic branded page with product
// suggestions and a WhatsApp path instead of the default English 404.
import { DEFAULT_WHATSAPP } from "@/lib/schema";
import { WhatsAppLeadLink } from "@/components/whatsapp-lead-link";

export default function GlobalNotFound() {
  return (
    <html lang="ar" dir="rtl">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#f6f7fb", color: "#172039", margin: 0, padding: "48px 20px", textAlign: "center" }}>
        <p style={{ fontWeight: 800, fontSize: 28, margin: "0 0 8px" }}>مطبعتي</p>
        <h1 style={{ fontSize: 24, margin: "0 0 12px" }}>الصفحة مش موجودة — بس مطبوعاتك موجودة.</h1>
        <p style={{ margin: "0 auto 24px", maxWidth: 480, lineHeight: 1.8 }}>
          ممكن اللينك اتغيّر أو اتكتب غلط. جرّب توصل للي محتاجه من هنا، أو كلمنا واتساب وهنساعدك.
        </p>
        <nav style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <a href="/products" style={{ background: "#172039", color: "#fff", padding: "12px 22px", borderRadius: 10, textDecoration: "none", fontWeight: 700 }}>كل المطبوعات</a>
          <a href="/products/business-cards" style={{ background: "#fff", color: "#172039", padding: "12px 22px", borderRadius: 10, textDecoration: "none", fontWeight: 700, border: "1px solid #d8dee9" }}>كروت شخصية</a>
          <a href="/quote" style={{ background: "#fff", color: "#172039", padding: "12px 22px", borderRadius: 10, textDecoration: "none", fontWeight: 700, border: "1px solid #d8dee9" }}>طلب عرض سعر</a>
          <WhatsAppLeadLink href={`https://wa.me/${DEFAULT_WHATSAPP}`} lead={{ origin: "contact", notes: "وصل من صفحة 404" }}><span style={{ background: "#0e7a3e", color: "#fff", padding: "12px 22px", borderRadius: 10, fontWeight: 700, display: "inline-block" }}>كلمنا واتساب</span></WhatsAppLeadLink>
        </nav>
      </body>
    </html>
  );
}
