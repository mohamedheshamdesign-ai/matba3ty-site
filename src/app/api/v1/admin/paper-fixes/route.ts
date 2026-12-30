import { z } from "zod";
import { applyPaperFixes } from "@/lib/admin";
import { body, handle, json } from "@/lib/http";
import { revalidateShop } from "@/lib/revalidate-shop";
import { guardOrigin, staff } from "@/lib/security";

/** Save the papers someone approved on the products page. */
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("catalog");
    const { picks, version } = z.object({
      picks: z.array(z.object({ key: z.string().min(1).max(200), paper: z.string().min(1).max(100) })).min(1).max(1000),
      version: z.string().length(64),
    }).parse(await body(request));
    const saved = await applyPaperFixes(person, picks, version);
    revalidateShop();
    return json(saved);
  });
}
