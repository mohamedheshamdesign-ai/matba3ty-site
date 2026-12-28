import { after } from "next/server";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, rateLimit } from "@/lib/security";
import { recordWhatsAppLead } from "@/lib/whatsapp-leads";
import { notifyOwner } from "@/lib/notifications";

// Public, best-effort: records a WhatsApp order click for the dashboard.
// The client never waits on this before opening wa.me.
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    // Egyptian mobile networks put many customers behind one address, so
    // the limit stops floods without dropping real enquiries.
    await rateLimit("whatsapp-lead-ip", 120, 3600);
    const lead = await recordWhatsAppLead(await body(request));
    // after() keeps the serverless function alive until the notice is sent.
    after(() => notifyOwner("whatsapp.lead", [lead.productName, lead.customerName, lead.customerPhone, lead.choices].filter(Boolean).join(" — ")));
    return json({ ok: true, id: lead.id }, 201);
  });
}
