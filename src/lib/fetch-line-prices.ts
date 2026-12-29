import type { ChoiceLine } from "@/components/options";
import type { CartSummary } from "./cart-summary";
import type { LinePrice } from "./line-prices";

export interface CartPrices { prices: Map<string, LinePrice>; summary?: CartSummary }

/** Ask the server for current prices, and for the total with the delivery
 * and the code when they are known. Rejects when it cannot answer, so the
 * caller can say the price is unconfirmed instead of trusting an old one. */
export async function fetchLinePrices(
  lines: { key: string; packs?: number; line: ChoiceLine }[],
  extra: { governorate?: string; coupon?: string } = {},
  signal?: AbortSignal,
): Promise<CartPrices> {
  const response = await fetch("/api/v1/line-prices", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lines, ...extra }),
    signal,
  });
  if (!response.ok) throw new Error(`line-prices ${response.status}`);
  const result = (await response.json()) as { lines: LinePrice[]; summary?: CartSummary };
  return { prices: new Map(result.lines.map((line) => [line.key, line])), summary: result.summary };
}
