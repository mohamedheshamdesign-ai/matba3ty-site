import { body, handle, json } from "@/lib/http";
import { guardOrigin, staff } from "@/lib/security";
import { importMasterData } from "@/lib/admin";

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await body(request);
    return json(await importMasterData(await staff()));
  });
}
