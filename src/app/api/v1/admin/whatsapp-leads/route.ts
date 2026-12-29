import { z } from "zod";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, staff } from "@/lib/security";
import { updateWhatsAppLeadStatus } from "@/lib/whatsapp-leads";
import { leadStages, type LeadStage } from "@/lib/lead-status";

export async function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("leads");
    const input = z
      .object({
        id: z.uuid(),
        status: z.enum(Object.keys(leadStages) as [LeadStage, ...LeadStage[]]),
      })
      .parse(await body(request));
    await updateWhatsAppLeadStatus(person, input.id, input.status);
    return json({ ok: true });
  });
}
