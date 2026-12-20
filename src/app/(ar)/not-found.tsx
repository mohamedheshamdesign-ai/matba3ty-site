import Link from "next/link";
import { DEFAULT_WHATSAPP } from "@/lib/schema";

export default function NotFound() {
  return (
    <main className="container section stack">
      <h1 className="page-title">الصفحة مش موجودة — بس مطبوعاتك موجودة.</h1>
      <p className="muted">ممكن اللينك اتغيّر أو اتكتب غلط. جرّب توصل للي محتاجه من هنا، أو كلمنا واتساب وهنساعدك.</p>
      <div className="row">
        <Link className="button" href="/#products">كل المطبوعات</Link>
        <Link className="button secondary" href="/products/business-cards">كروت شخصية</Link>
        <Link className="button secondary" href="/quote">طلب عرض سعر</Link>
        <a className="button secondary" href={`https://wa.me/${DEFAULT_WHATSAPP}`} target="_blank" rel="noreferrer">كلمنا واتساب</a>
      </div>
    </main>
  );
}
