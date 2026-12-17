import { publicCatalogForState } from "@/lib/pricing";
import { readState } from "@/lib/storage";
import { handle, json } from "@/lib/http";

export const dynamic = "force-dynamic";
export async function GET() {
  return handle(async () => json(publicCatalogForState(await readState())));
}
