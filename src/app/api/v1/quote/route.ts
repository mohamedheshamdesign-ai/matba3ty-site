import { priceLine, publicQuote } from "@/lib/pricing";
import { canAcceptRequests, readState } from "@/lib/storage";
import { lineSchema } from "@/lib/schema";
import { currentStaff, guardOrigin, rateLimit, staff, HttpError } from "@/lib/security";
import { body, handle, json } from "@/lib/http";

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("quote-ip", 600, 60);
    const state = await readState();
    const { config } = state;
    // Price calculation is display-only and stays open from launch;
    // order/quote intake remains gated by canAcceptRequests elsewhere.
    const input = lineSchema.parse(await body(request));
    const actor = await staff("orders").catch(() => undefined);
    try {
      if (actor) {
        currentStaff(state.staff, actor, "orders", state.authChanges);
        const priced = priceLine(config, input, { staffTechnical: true });
        return json({
          productName: priced.productName,
          options: priced.options,
          technicalOptions: priced.technicalOptions,
          quantity: priced.quantity,
          price: priced.price,
          unitPrice: priced.unitPrice,
          priceState: priced.priceState,
          currency: "EGP",
        });
      }
      return json(publicQuote(config, input, canAcceptRequests(state)));
    } catch (error) {
      if (error instanceof HttpError) throw error;
      // Pricing explains itself in Arabic; anything else is our fault, not
      // something to show a customer.
      const { message } = error as Error;
      if (/[\u0600-\u06FF]/.test(message)) throw new HttpError(400, message);
      throw error;
    }
  });
}
