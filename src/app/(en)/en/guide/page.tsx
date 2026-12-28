import {PrintGuide} from '@/components/print-guide';
import {guideLanguages,pageInfo} from '@/lib/discoverability';
import { publicCatalogForState } from "@/lib/pricing";
import { guideSamples, shellCatalog } from "@/lib/listing";
import {readState} from '@/lib/storage';
export const dynamic='force-dynamic';
export const metadata={...pageInfo('/en/guide','Paper, finishes and artwork preparation','Compare paper weight and finishes, plan flyer quantities and check trim, bleed and PDF pages before ordering print in Egypt.',true),alternates:{canonical:'/en/guide',languages:{...guideLanguages,'x-default':'/guide'}}};
export default async function EnglishPrintGuide(){
  const catalog = publicCatalogForState(await readState());
  return <PrintGuide en catalog={shellCatalog(catalog)} samples={guideSamples(catalog)}/>;
}
