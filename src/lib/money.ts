// Exact EGP arithmetic for browser code. Prices carry at most two decimal
// places, so every sum runs on whole hundredths: 100.1 + 200.2 is 300.3,
// never 300.29999999999995. Server pricing keeps using decimal.js.

/** Whole hundredths of a pound, or null when the value is not a price. */
function hundredths(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return null;
  // Number.EPSILON scaling makes 1.005 round to 1.01 like the server does.
  return Math.sign(amount) * Math.round(Math.abs(amount) * 100 * (1 + Number.EPSILON));
}

/** A usable selling price (above zero), or null while it is unpriced. */
export function priceOf(value: string | number | null | undefined): number | null {
  const amount = hundredths(value);
  return amount !== null && amount > 0 ? amount / 100 : null;
}

/** Exact sum; null as soon as one part has no price. */
export function addMoney(
  ...values: (string | number | null | undefined)[]
): number | null {
  let total = 0;
  for (const value of values) {
    const amount = hundredths(value);
    if (amount === null) return null;
    total += amount;
  }
  return total / 100;
}

/** Exact price x whole count. */
export function multiplyMoney(
  value: string | number | null | undefined,
  count: number,
): number | null {
  const amount = hundredths(value);
  return amount === null ? null : (amount * count) / 100;
}
