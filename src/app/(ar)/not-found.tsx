import Link from "next/link";
import { publicCatalogForState } from "@/lib/pricing";
import { readState } from "@/lib/storage";

export default async function NotFound() {
  // WhatsApp number from the owner's dashboard settings, never hardcoded.
  let whatsapp = "";
  try {
    whatsapp = publicCatalogForState(await readState()).settings.whatsapp;
  } catch {
    // 404 must render even when shop storage is unavailable.
  }
  return (
    <main className="container section stack">
      <h1 className="page-title">الصفحة مش موجودة — بس مطبوعاتك موجودة.</h1>
      <p className="muted">ممكن اللينك اتغيّر أو اتكتب غلط. جرّب توصل للي محتاجه من هنا، أو كلمنا واتساب وهنساعدك.</p>
      <div className="row">
        <Link className="button" href="/#products">كل المطبوعات</Link>
        <Link className="button secondary" href="/products/business-cards">كروت شخصية</Link>
        <Link className="button secondary" href="/quote">اطلب عرض سعر</Link>
        {whatsapp && (
          <a className="button secondary" href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer">كلمنا واتساب</a>
        )}
      </div>
    </main>
  );
}
