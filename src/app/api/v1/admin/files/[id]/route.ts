import { handle } from "@/lib/http";
import { allowed } from "@/lib/admin";
import { currentStaff, HttpError, staff } from "@/lib/security";
import { readState } from "@/lib/storage";
import { download } from "@/lib/uploads";
import { isPrelaunch } from "@/lib/prelaunch";
export async function GET(
  _: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handle(async () => {
    const person = await staff();
    const { id } = await context.params;
    const state = await readState();
    /** Uploaded with a WhatsApp order that nobody turned into an order yet. */
    const asked = state.whatsappLeads?.some((lead) => lead.files?.some((item) => item.id === id)) ?? false;
    const file = state.uploads.find(
      (item) => item.id === id && (item.orderId || item.quotationId || asked) &&
        (!isPrelaunch() || (asked && item.prelaunch === true) ||
          (item.orderId && state.orders.some(order => order.id === item.orderId && order.prelaunch === true)) ||
          (item.quotationId && state.quotations?.some(quote => quote.number === item.quotationId && quote.prelaunch === true))),
    );
    // Whoever answers WhatsApp orders sees the design that came with one.
    const scope = file?.purpose === "receipt" ? "finance"
      : asked && !allowed(person, "orders") ? "leads" : "orders";
    if (!file || !allowed(person, scope)) throw new HttpError(404, "الملف مش متاح.");
    currentStaff(state.staff, person, scope, state.authChanges);
    const result = await download(file);
    if ("url" in result && result.url)
      return new Response(null, { status: 302, headers: { Location: result.url, "Cache-Control": "no-store" } });
    return new Response(new Uint8Array(result.bytes!), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
