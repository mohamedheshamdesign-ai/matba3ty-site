import { z } from "zod";
import { applyCopyFixes } from "@/lib/admin";
import { body, handle, json } from "@/lib/http";
import { revalidateShop } from "@/lib/revalidate-shop";
import { guardOrigin, staff } from "@/lib/security";

/** Save the name and text corrections someone approved on the products page. */
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("catalog");
    const { keys, version } = z.object({
      keys: z.array(z.string().min(1).max(200)).min(1).max(1000),
      version: z.string().length(64),
    }).parse(await body(request));
    const saved = await applyCopyFixes(person, keys, version);
    revalidateShop();
    return json(saved);
  });
}
