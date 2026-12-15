import { z } from "zod";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, HttpError, rateLimit } from "@/lib/security";
import { isStaging } from "@/lib/staging";
import { audit, mutate } from "@/lib/storage";

export function POST(request: Request) {
  return handle(async () => {
    if (!isStaging()) throw new HttpError(404, "غير متاح.");
    await guardOrigin(request);
    await rateLimit("demo-contact", 60, 900);
    const { channel } = z.object({ channel: z.enum(["phone", "email", "whatsapp"]) }).strict().parse(await body(request));
    await mutate(state => audit(state, "staging", "notification.preview", `demo.${channel}`));
    return json({ logged: true, sent: false });
  });
}
