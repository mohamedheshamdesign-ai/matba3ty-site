import { body, handle, json } from "@/lib/http";
import { guardOrigin, staff } from "@/lib/security";
import { importMasterData } from "@/lib/admin";
import { revalidateShop } from "@/lib/revalidate-shop";

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await body(request);
    const imported = await importMasterData(await staff());
    revalidateShop();
    return json(imported);
  });
}
