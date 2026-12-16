import { publicQuote } from "@/lib/pricing";
import { readState, isDemo } from "@/lib/storage";
import { isStaging } from "@/lib/staging";
import { isPrelaunch } from "@/lib/prelaunch";
import { lineSchema } from "@/lib/schema";
import { guardOrigin, rateLimit, HttpError } from "@/lib/security";
import { body, handle, json } from "@/lib/http";

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("quote-ip", 600, 60);
    const input = lineSchema.parse(await body(request));
    const { config } = await readState();
    if (!isDemo() && !isStaging() && !isPrelaunch() && !config.settings.pricesVerified)
      throw new HttpError(409, "التسعير المباشر متوقف. اطلب عرض سعر للمراجعة.");
    try {
      return json(publicQuote(config, input));
    } catch (error) {
      throw new HttpError(400, (error as Error).message);
    }
  });
}
