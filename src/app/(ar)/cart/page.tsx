import { CartPage } from "@/components/v2/cart-page";
import { readState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
export const dynamic = "force-dynamic";
export const metadata = { title: "سلة الطلب", robots: { index: false } };
export default async function Cart() {
  return <CartPage catalog={publicCatalogForState(await readState())} />;
}
