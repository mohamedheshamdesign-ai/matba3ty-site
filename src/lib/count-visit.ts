// Tells the shop that somebody came, or opened a product: a plain number with
// nothing about the visitor. Nothing is stored in the browser for it.

let arrived = false;
const tell = (moment: { kind: "visit" } | { kind: "product"; product: string }) => {
  void fetch("/api/v1/count", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(moment) }).catch(() => undefined);
};
/** Coming from another site or typing the address is a visit. A refresh, Back
 * and moving from the shop's own pages are not. */
function isArrival() {
  const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (entry && entry.type !== "navigate") return false;
  try { return !document.referrer || new URL(document.referrer).origin !== location.origin; } catch { return true; }
}
export function countPage(pathname: string) {
  if (!arrived) {
    arrived = true;
    if (isArrival()) tell({ kind: "visit" });
  }
  const product = /^\/products\/([a-z0-9][a-z0-9-]{0,99})\/?$/.exec(pathname)?.[1];
  if (product) tell({ kind: "product", product });
}
