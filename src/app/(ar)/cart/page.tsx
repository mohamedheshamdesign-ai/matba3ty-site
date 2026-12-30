import { CartPage } from "@/components/v2/cart-page";
import { readState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
import { shellCatalog } from "@/lib/listing";
export const dynamic = "force-dynamic";
export const metadata = { title: "سلة الطلب", description: "راجع المطبوعات اللي اخترتها وكمياتها وسعرها، وبعدها أكّد طلبك على واتساب.", robots: { index: false } };
export default async function Cart() {
  return <CartPage catalog={shellCatalog(publicCatalogForState(await readState()))} />;
}
