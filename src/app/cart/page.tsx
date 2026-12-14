import { Checkout } from "@/components/checkout";
import { readState } from "@/lib/storage";
import { paymobEnabled } from "@/lib/paymob";
import { publicCatalog } from "@/lib/pricing";
export const dynamic = "force-dynamic";
export const metadata = { title: "سلة المشتريات", robots: { index: false } };
export default async function CartPage() {
  return (
    <Checkout
      paymob={paymobEnabled()}
      catalog={publicCatalog((await readState()).config)}
    />
  );
}
