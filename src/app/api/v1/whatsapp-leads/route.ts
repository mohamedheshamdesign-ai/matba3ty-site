import { body, handle, json } from "@/lib/http";
import { guardOrigin, rateLimit } from "@/lib/security";
import { recordWhatsAppLead } from "@/lib/whatsapp-leads";
import { notifyOwner } from "@/lib/notifications";

// Public, best-effort: records a WhatsApp order click for the dashboard.
// The client never waits on this before opening wa.me.
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("whatsapp-lead-ip", 60, 3600);
    const lead = await recordWhatsAppLead(await body(request));
    void notifyOwner("whatsapp.lead", [lead.productName, lead.customerName, lead.customerPhone, lead.choices].filter(Boolean).join(" — "));
    return json({ ok: true, id: lead.id }, 201);
  });
}
