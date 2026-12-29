// The private link to one quote or order. The code sits after the # so the
// browser never sends it to a server, a log or another site.
export type PrivateKind = "quote" | "order";

export function privateLink(origin: string, kind: PrivateKind, number: string, token: string): string {
  return `${origin}/track#${kind === "quote" ? "q" : "o"}=${encodeURIComponent(number)}&t=${token}`;
}
export function readPrivateLink(hash: string): { kind: PrivateKind; number: string; token: string } | undefined {
  const parts = new URLSearchParams(hash.replace(/^#/, ""));
  const quote = parts.get("q"), number = quote ?? parts.get("o"), token = parts.get("t") ?? "";
  if (!number || number.length > 32 || !/^[A-Z0-9-]+$/.test(number) || !/^[a-f0-9]{64}$/.test(token)) return;
  return { kind: quote ? "quote" : "order", number, token };
}
