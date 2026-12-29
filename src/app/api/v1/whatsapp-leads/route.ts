import { after } from "next/server";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, rateLimit, session } from "@/lib/security";
import { recordWhatsAppLead } from "@/lib/whatsapp-leads";
import { notifyOwner } from "@/lib/notifications";
import { isOrderPress } from "@/lib/record-whatsapp";
import { afterReply, hintSchema, reportLead } from "@/lib/tracking/server";

// Public, best-effort: records a WhatsApp order click for the dashboard.
// The client never waits on this before opening wa.me.
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    // Egyptian mobile networks put many customers behind one address, so
    // the limit stops floods without dropping real enquiries.
    await rateLimit("whatsapp-lead-ip", 120, 3600);
    const input = await body(request);
    // An uploaded design joins only for the visitor who uploaded it.
    const identity = input?.files?.length ? await session().catch(() => undefined) : undefined;
    const lead = await recordWhatsAppLead(input, identity);
    // Measuring is an extra: a hint nobody can read never costs the lead.
    const hint = hintSchema.safeParse(input?.tracking), headers = new Headers(request.headers);
    if (hint.success) afterReply(() => reportLead(headers, hint.data, lead, isOrderPress(input) ? input : null));
    // after() keeps the serverless function alive until the notice is sent.
    after(() => notifyOwner("whatsapp.lead", [lead.productName, lead.customerName, lead.customerPhone, lead.choices].filter(Boolean).join(" — ")));
    return json({ ok: true, id: lead.id }, 201);
  });
}
