import { Tracking } from "@/components/checkout";
import { readState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
export const dynamic = "force-dynamic";
export const metadata = { title: "تتبّع طلبك", robots: { index: false } };
export default async function TrackPage() {
  return <Tracking catalog={publicCatalogForState(await readState())} />;
}
