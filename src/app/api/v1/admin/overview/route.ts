import { z } from "zod";
import { allowed } from "@/lib/admin";
import { handle, json } from "@/lib/http";
import { isPrelaunch } from "@/lib/prelaunch";
import { currentStaff, HttpError, staff } from "@/lib/security";
import { readOverview } from "@/lib/shop-counts";
import { readState } from "@/lib/storage";

/** Totals only, for whoever looks after the shop's money or its ads. */
export async function GET(request: Request) {
  return handle(async () => {
    const actor = await staff(), state = await readState();
    const person = currentStaff(state.staff, actor, undefined, state.authChanges);
    if (!allowed(person, "finance") && !allowed(person, "marketing")) throw new HttpError(403, "غير مسموح.");
    const days = z.enum(["7", "30", "90"]).default("30").parse(new URL(request.url).searchParams.get("days") ?? undefined);
    if (isPrelaunch()) {
      state.orders = state.orders.filter((order) => order.prelaunch === true);
      state.quotations = state.quotations?.filter((quote) => quote.prelaunch === true);
    }
    return json(await readOverview(state, Number(days)));
  });
}
