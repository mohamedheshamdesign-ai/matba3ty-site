import { publicQuote } from "@/lib/pricing";
import { readState } from "@/lib/storage";
import { lineSchema } from "@/lib/schema";
import { guardOrigin, rateLimit, HttpError } from "@/lib/security";
import { body, handle, json } from "@/lib/http";

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("quote-ip", 600, 60);
    const input = lineSchema.parse(await body(request));
    try {
      return json(publicQuote((await readState()).config, input));
    } catch (error) {
      throw new HttpError(400, (error as Error).message);
    }
  });
}
