import { z } from "zod";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, HttpError, staff } from "@/lib/security";
import { updateWhatsAppLeadStatus, whatsappLeadStatuses } from "@/lib/whatsapp-leads";

export async function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("leads");
    const input = z
      .object({
        id: z.uuid(),
        status: z.enum(whatsappLeadStatuses),
      })
      .parse(await body(request));
    const found = await updateWhatsAppLeadStatus(person.name, input.id, input.status);
    if (!found) throw new HttpError(404, "طلب الواتساب ده مش موجود.");
    return json({ ok: true });
  });
}
