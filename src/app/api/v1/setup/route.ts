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
import { initialize, ownerInput, reconcileOwnerBootstrap } from "@/lib/setup";
import { isStaging } from "@/lib/staging";
import { isPrelaunch } from "@/lib/prelaunch";
import { prelaunchConfig } from "@/lib/prelaunch-server";
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const token = process.env.OWNER_SETUP_TOKEN;
    if (!isPrelaunch() || isStaging() || isDemo() || !token || token.length < 32)
      throw new HttpError(404, "الإعداد غير متاح.");
    await rateLimit("owner-setup", 5, 900);
    const input = z.object({
      action: z.literal("reconcile").optional(),
      token: z.string().min(32).max(256),
      username: ownerInput.shape.username.optional(),
      email: ownerInput.shape.email.optional(),
      password: ownerInput.shape.password.optional(),
    }).parse(await body(request));
    if (!sameHash(digest(token), digest(input.token)))
      throw new HttpError(403, "راجع رمز الإعداد.");
    const { project } = prelaunchConfig();
    if (input.action === "reconcile") await reconcileOwnerBootstrap(supabase(), project);
    else await initialize(supabase(), ownerInput.parse(input), project, { initializeEmptyProduction: true });
    return json({ ok: true }, 201);
  });
}
