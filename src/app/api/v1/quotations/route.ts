import { after } from "next/server";
import { notifyOwner } from "@/lib/notifications";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, rateLimit, session } from "@/lib/security";
import { mutate, readState } from "@/lib/storage";
import { afterReply, hintSchema, reportQuote } from "@/lib/tracking/server";
import {
  customerView,
  decideQuote,
  findQuote,
  requestQuote,
} from "@/lib/quotations";

export function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const input = await body(request);
    if (input?.action === "prepare") {
      await rateLimit("quotation-prepare", 30, 900);
      await session(true);
      return json({ ready: true });
    }
    await rateLimit("quotation", 30, 900);
    const identity = await session(true);
    if (input?.action === "lookup") {
      const quote = findQuote(await readState(), input, identity);
      return json({ ...customerView(quote), orderNumber: quote.orderNumber });
    }
    await rateLimit("quotation-create", 10, 900, identity);
    const quote = await mutate((state) => requestQuote(state, input, identity));
    const hint = hintSchema.safeParse(input?.tracking), headers = new Headers(request.headers);
    if (hint.success) afterReply(() => reportQuote(headers, hint.data, { number: quote.number, phone: String(input.phone ?? ""), items: input.items }));
    // The notice carries the number only; details stay in the dashboard.
    after(() => notifyOwner("quotation.created", quote.number));
    return json(quote, 201);
  });
}
export function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("quotation-decision", 20, 900);
    const identity = await session(true);
    const input = await body(request);
    const quote = await mutate((state) => decideQuote(state, input, identity));
    if (quote.status === "accepted" || quote.status === "declined") {
      const event = `quotation.${quote.status}` as const;
      after(() => notifyOwner(event, quote.number));
    }
    return json(quote);
  });
}
