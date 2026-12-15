import { z } from "zod";
import { body, handle, json } from "@/lib/http";
import {
  guardOrigin,
  HttpError,
  rateLimit,
  sameHash,
  digest,
} from "@/lib/security";
import { isDemo, supabase } from "@/lib/storage";
import { initialize, ownerInput } from "@/lib/setup";
import { isStaging } from "@/lib/staging";
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const token = process.env.OWNER_SETUP_TOKEN;
    if (isStaging() || isDemo() || !token || token.length < 32)
      throw new HttpError(404, "الإعداد غير متاح.");
    await rateLimit("owner-setup", 5, 900);
    const input = ownerInput
      .extend({ token: z.string().min(32).max(256) })
      .parse(await body(request));
    if (!sameHash(digest(token), digest(input.token)))
      throw new HttpError(403, "راجع رمز الإعداد.");
    await initialize(supabase(), input);
    return json({ ok: true }, 201);
  });
}
