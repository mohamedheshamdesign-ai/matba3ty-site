import type { ChoiceLine } from "@/components/options";
import type { LinePrice } from "./line-prices";

/** Ask the server for current prices. Rejects when it cannot answer, so the
 * caller can say the price is unconfirmed instead of trusting an old one. */
export async function fetchLinePrices(
  lines: { key: string; packs?: number; line: ChoiceLine }[],
  signal?: AbortSignal,
): Promise<Map<string, LinePrice>> {
  const response = await fetch("/api/v1/line-prices", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lines }),
    signal,
  });
  if (!response.ok) throw new Error(`line-prices ${response.status}`);
  const result = (await response.json()) as { lines: LinePrice[] };
  return new Map(result.lines.map((line) => [line.key, line]));
}
