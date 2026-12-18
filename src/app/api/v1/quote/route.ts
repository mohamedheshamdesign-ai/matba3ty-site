import { priceLine, publicQuote } from "@/lib/pricing";
import { canAcceptRequests, readState, isDemo } from "@/lib/storage";
import { isStaging } from "@/lib/staging";
import { isPrelaunch } from "@/lib/prelaunch";
import { lineSchema } from "@/lib/schema";
import { currentStaff, guardOrigin, rateLimit, staff, HttpError } from "@/lib/security";
import { body, handle, json } from "@/lib/http";

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("quote-ip", 600, 60);
    const state = await readState();
    const { config } = state;
    if (isPrelaunch() && !canAcceptRequests(state))
      throw new HttpError(503, "استقبال التسعير متوقف مؤقتًا.");
    const input = lineSchema.parse(await body(request));
    const actor = await staff("orders").catch(() => undefined);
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
    if (!isDemo() && !isStaging() && !isPrelaunch() && !config.settings.pricesVerified)
      throw new HttpError(409, "التسعير المباشر متوقف. اطلب عرض سعر للمراجعة.");
    try {
      return json(publicQuote(config, input, canAcceptRequests(state)));
    } catch (error) {
      throw new HttpError(400, (error as Error).message);
    }
  });
}
