import Link from "next/link";
import { StoreFrame, WhatsAppIcon } from "@/components/v2/storefront";
import { WhatsAppLeadLink } from "@/components/whatsapp-lead-link";
import { shellCatalog } from "@/lib/listing";
import { publicCatalogForState, type PublicCatalog } from "@/lib/pricing";
import { readState } from "@/lib/storage";
import { whatsappUrl } from "@/lib/whatsapp-order";

export default async function NotFound() {
  let catalog: PublicCatalog | undefined;
  try {
    catalog = shellCatalog(publicCatalogForState(await readState()));
  } catch {
    // 404 must render even when shop storage is unavailable.
  }
  const whatsapp = catalog?.settings.whatsapp;
  const message = (
    <section className="section stack reading">
      <h1 className="page-title">الصفحة مش موجودة — بس مطبوعاتك موجودة.</h1>
      <p className="muted">ممكن اللينك اتغيّر أو اتكتب غلط. جرّب توصل للي محتاجه من هنا، أو كلمنا واتساب وهنساعدك.</p>
      <div className="row">
        <Link className="button" href="/products">كل المطبوعات</Link>
        <Link className="button secondary" href="/">الرئيسية</Link>
        {whatsapp && (
          <WhatsAppLeadLink className="button whatsapp" lead={{ origin: "contact", notes: "وصل من صفحة 404" }}
            href={whatsappUrl(whatsapp, "أهلًا مطبعتي، مش لاقي صفحة على الموقع ومحتاج مساعدة.")}>
            <WhatsAppIcon size={20} /> كلمنا واتساب
          </WhatsAppLeadLink>
        )}
      </div>
    </section>
  );
  return catalog
    ? <StoreFrame catalog={catalog}>{message}</StoreFrame>
    : <main className="container">{message}</main>;
}
