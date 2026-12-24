import { PrintGuide } from '@/components/print-guide';
import {guideLanguages,pageInfo} from '@/lib/discoverability';
import { publicCatalogForState, shellCatalog } from "@/lib/pricing";
import { readState } from "@/lib/storage";
export const dynamic = "force-dynamic";
export const metadata = {...pageInfo('/guide','اختيار الورق وتجهيز ملفات الطباعة','قارن الجراماج والتشطيب، واحسب كمية الفلاير وراجع مقاس القص وملف التصميم قبل طلب الطباعة.'),alternates:{canonical:'/guide',languages:guideLanguages}};
export default async function Guide() {
  const catalog = shellCatalog(publicCatalogForState(await readState()));
  return <PrintGuide catalog={catalog}/>;
}
