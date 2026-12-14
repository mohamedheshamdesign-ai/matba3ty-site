import Link from "next/link";
import { StoreFrame } from "@/components/store";
import { publicCatalog } from "@/lib/pricing";
import { readState } from "@/lib/storage";
export const dynamic = "force-dynamic";
export const metadata = { title: "عن مطبعتي" };
export default async function About() {
  const catalog = publicCatalog((await readState()).config);
  return (
    <StoreFrame catalog={catalog}>
      <article className="reading stack">
        <h1 className="page-title">عن {catalog.settings.shopName}</h1>
        <p className="whitespace">
          {catalog.settings.about || catalog.settings.description}
        </p>
        <Link className="text-link" href="/guide">
          إزاي تجهّز تصميمك للطباعة؟
        </Link>
        <Link className="button" href="/#products">
          تصفّح المطبوعات
        </Link>
      </article>
    </StoreFrame>
  );
}
