import { PrintGuide } from '@/components/print-guide';
import {guideLanguages,pageInfo} from '@/lib/discoverability';
import { publicCatalogForState } from "@/lib/pricing";
import { guideSamples, shellCatalog } from "@/lib/listing";
import { readState } from "@/lib/storage";
export const dynamic = "force-dynamic";
export const metadata = {...pageInfo('/guide','إزاي تطلب وتجهّز ملفات الطباعة','خطوات الطلب من مطبعتي في مصر. قارن الجراماج والتشطيب، واحسب كمية الفلاير وراجع مقاس القص وملف التصميم قبل طلب الطباعة.'),alternates:{canonical:'/guide',languages:guideLanguages}};
export default async function Guide() {
  const catalog = publicCatalogForState(await readState());
  return <PrintGuide catalog={shellCatalog(catalog)} samples={guideSamples(catalog)}/>;
}
