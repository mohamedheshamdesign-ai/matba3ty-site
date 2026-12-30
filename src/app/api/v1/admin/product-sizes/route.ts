import { z } from "zod";
import { applySizes } from "@/lib/admin";
import { body, handle, json } from "@/lib/http";
import { revalidateShop } from "@/lib/revalidate-shop";
import { guardOrigin, staff } from "@/lib/security";

/** Save the sizes someone wrote in the list on the products page. */
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("catalog");
    const { answers, version } = z.object({
      answers: z.array(z.object({
        id: z.string().min(1).max(70), size: z.string().trim().max(80), none: z.boolean(),
      })).min(1).max(1000),
      version: z.string().length(64),
    }).parse(await body(request));
    const saved = await applySizes(person, answers, version);
    revalidateShop();
    return json(saved);
  });
}
