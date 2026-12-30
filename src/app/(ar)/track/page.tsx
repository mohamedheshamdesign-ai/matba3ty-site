import { Tracking } from "@/components/tracking";
import { readState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
import { shellCatalog } from "@/lib/listing";
export const dynamic = "force-dynamic";
export const metadata = { title: "تتبّع طلبك", description: "اكتب رقم الطلب ورمز المتابعة، وشوف طلبك وصل لفين ووافق على المعاينة قبل الطباعة.", robots: { index: false } };
export default async function TrackPage() {
  return <Tracking catalog={shellCatalog(publicCatalogForState(await readState()))} />;
}
