import Decimal from "decimal.js";

const D = Decimal.clone({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

const CURRENCY_LABELS: Record<string, string> = {
  EGP: "ج.م",
  USD: "$",
  SAR: "ر.س",
  AED: "د.إ",
};

export function toCents(value: string | number | Decimal): number {
  const amount = new D(value);
  if (!amount.isFinite()) throw new Error("Invalid monetary amount");
  return amount.times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

export function fromCents(cents: number): string {
  return new D(cents).div(100).toDecimalPlaces(2).toFixed(2);
}

export function addCents(...values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export function formatNumber(value: string | number, digits = 2): string {
  const amount = new D(value);
  if (!amount.isFinite()) return "—";
  return new Intl.NumberFormat("ar-EG-u-nu-latn", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount.toNumber());
}

export function formatMoney(cents: number, currency = "EGP"): string {
  const label = CURRENCY_LABELS[currency] ?? currency;
  return `${formatNumber(fromCents(cents))} ${label}`;
}

export function formatDecimalMoney(
  value: string | number,
  currency = "EGP",
): string {
  const label = CURRENCY_LABELS[currency] ?? currency;
  return `${formatNumber(value)} ${label}`;
}

export function percentOfCents(cents: number, percent: number): number {
  return new D(cents)
    .times(percent)
    .div(100)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    .toNumber();
}
