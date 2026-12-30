import { z } from "zod";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, staff } from "@/lib/security";
import { sourceIds } from "@/lib/customer-source";
import { setLeadSource, updateWhatsAppLeadStatus } from "@/lib/whatsapp-leads";
import { leadStages, type LeadStage } from "@/lib/lead-status";

export async function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("leads");
    const input = z
      .object({
        id: z.uuid(),
        status: z.enum(Object.keys(leadStages) as [LeadStage, ...LeadStage[]]).optional(),
        cameFrom: z.enum(sourceIds).optional(),
      })
      .refine((value) => !value.status !== !value.cameFrom)
      .parse(await body(request));
    if (input.status) await updateWhatsAppLeadStatus(person, input.id, input.status);
    else await setLeadSource(person, input.id, input.cameFrom!);
    return json({ ok: true });
  });
}
