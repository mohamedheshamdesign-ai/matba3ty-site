import { handle, json } from "@/lib/http";
import { guardOrigin, rateLimit, sameHash, session } from "@/lib/security";
import { readState } from "@/lib/storage";

export function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("history", 90, 900);
    const identity = await session(true);
    const state = await readState();
    const orders = state.orders.filter(o => !o.salesAgent && sameHash(o.sessionHash, identity));
    const quotes = (state.quotations ?? []).filter(q => sameHash(q.sessionHash, identity));
    return json({
      orders: orders.slice(-20).reverse().map(({number, status, createdAt}) => ({number, status, createdAt})),
      quotes: quotes.slice(-20).reverse().map(({number, status, createdAt}) => ({number, status, createdAt})),
    });
  });
}
