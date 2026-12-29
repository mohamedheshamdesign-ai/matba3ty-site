import { handle, json } from "@/lib/http";
import {
  guardOrigin,
  HttpError,
  rateLimit,
  sameHash,
  session,
} from "@/lib/security";
import { readState } from "@/lib/storage";
import { isPrelaunch } from "@/lib/prelaunch";

export function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("history", 90, 900);
    const identity = await session().catch((error) => {
      if (error instanceof HttpError && error.status === 401) return undefined;
      throw error;
    });
    if (!identity) return json({ orders: [], quotes: [] });
    const state = await readState();
    const orders = state.orders.filter(
      (o) => (!isPrelaunch() || o.prelaunch === true) && !o.salesAgent && sameHash(o.sessionHash, identity),
    );
    const quotes = (state.quotations ?? []).filter((q) =>
      (!isPrelaunch() || q.prelaunch === true) && sameHash(q.sessionHash, identity),
    );
    return json({
      orders: orders
        .slice(-20)
        .reverse()
        .map(({ number, status, createdAt, delivery }) => ({
          number,
          status,
          createdAt,
          delivery,
        })),
      quotes: quotes
        .slice(-20)
        .reverse()
        .map(({ number, status, createdAt }) => ({
          number,
          status,
          createdAt,
        })),
    });
  });
}
