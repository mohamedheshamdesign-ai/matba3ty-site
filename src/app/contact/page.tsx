import Link from "next/link";
import { StoreFrame } from "@/components/store";
import { publicCatalog } from "@/lib/pricing";
import { readState } from "@/lib/storage";
export const dynamic = "force-dynamic";
export const metadata = { title: "تواصل مع مطبعتي" };
export default async function Contact() {
  const catalog = publicCatalog((await readState()).config);
  const { whatsapp, email, address } = catalog.settings;
  return (
    <StoreFrame catalog={catalog}>
      <article className="reading stack">
        <h1 className="page-title">تواصل مع المطبعة</h1>
        {address && <p>{address}</p>}
        {whatsapp && (
          <a className="button" href={`https://wa.me/${whatsapp}`}>
            راسلنا على واتساب
          </a>
        )}
        {email && (
          <a className="text-link" href={`mailto:${email}`}>
            {email}
          </a>
        )}
        {!email && !whatsapp && <p>التواصل المباشر غير متاح حاليًا.</p>}
        <Link className="text-link" href="/track">
          تتبّع طلبك وراجع التصميم
        </Link>
      </article>
    </StoreFrame>
  );
}
