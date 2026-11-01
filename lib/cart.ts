import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getProductById, type ProductWithCategory } from "@/lib/catalog";
import { toCents } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { createSignedValue, readSignedValue } from "@/lib/secrets";
import { calculateProductPrice } from "@/lib/pricing/service";
import type { PricingInput } from "@/lib/pricing/types";

const CART_COOKIE = "mtb_cart";
const MAX_ITEMS = 20;

export type CartOptions = Omit<
  PricingInput,
  | "quantity"
  | "manualPrice"
  | "manualReason"
  | "paperPriceOverride"
  | "paperOverrideReason"
>;

export type CartItem = {
  id: string;
  productId: string;
  quantity: number;
  options: CartOptions;
};

export type Cart = { version: 1; items: CartItem[] };

export type PricedCartLine = {
  item: CartItem;
  product: ProductWithCategory | null;
  ok: boolean;
  errors: { code: string; message: string }[];
  priceCents: number;
  price: string | null;
  unitPrice: string | null;
  currency: string;
  ruleVersion?: number;
  warnings: { code: string; message: string }[];
};

export type PricedCart = {
  lines: PricedCartLine[];
  subtotalCents: number;
  currency: string;
  valid: boolean;
  itemCount: number;
};

function emptyCart(): Cart {
  return { version: 1, items: [] };
}

export async function readCart(): Promise<Cart> {
  const store = await cookies();
  const raw = store.get(CART_COOKIE)?.value;
  const cart = readSignedValue<Cart>(raw);
  if (!cart || cart.version !== 1 || !Array.isArray(cart.items)) return emptyCart();
  return {
    version: 1,
    items: cart.items
      .filter(
        (item) =>
          item &&
          typeof item.id === "string" &&
          typeof item.productId === "string" &&
          Number.isInteger(item.quantity) &&
          item.quantity > 0,
      )
      .slice(0, MAX_ITEMS),
  };
}

export async function writeCart(cart: Cart): Promise<void> {
  const store = await cookies();
  const safe: Cart = {
    version: 1,
    items: cart.items.slice(0, MAX_ITEMS),
  };
  store.set(CART_COOKIE, createSignedValue(safe), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
  });
}

export async function clearCart(): Promise<void> {
  const store = await cookies();
  store.delete(CART_COOKIE);
}

export async function getCartItemCount(): Promise<number> {
  const cart = await readCart();
  return cart.items.reduce((total, item) => total + item.quantity, 0);
}

export function addItemToCart(
  cart: Cart,
  productId: string,
  quantity: number,
  options: CartOptions,
): Cart {
  const normalizedOptions = options ?? {};
  const existing = cart.items.find(
    (item) =>
      item.productId === productId &&
      JSON.stringify(item.options) === JSON.stringify(normalizedOptions),
  );
  if (existing) {
    existing.quantity = Math.min(existing.quantity + quantity, 1_000_000);
    return cart;
  }
  if (cart.items.length >= MAX_ITEMS) {
    throw new Error("عدد المنتجات في السلة وصل للحد الأقصى");
  }
  cart.items.push({
    id: crypto.randomUUID(),
    productId,
    quantity,
    options: normalizedOptions,
  });
  return cart;
}

export function priceCart(cart: Cart): PricedCart {
  const settings = getSettings();
  const currency = settings.currency || "EGP";
  const lines: PricedCartLine[] = cart.items.map((item) => {
    const product = getProductById(item.productId) ?? null;
    if (!product) {
      return {
        item,
        product: null,
        ok: false,
        errors: [{ code: "NOT_FOUND", message: "هذا المنتج لم يعد متاحاً" }],
        priceCents: 0,
        price: null,
        unitPrice: null,
        currency,
        warnings: [],
      };
    }
    const calculation = calculateProductPrice({
      productId: item.productId,
      pricingInput: { ...item.options, quantity: item.quantity },
    });
    if (!calculation.ok || !calculation.result.actualPrice) {
      const errors = calculation.result.errors.map((error) =>
        [
          "MISSING_CONFIG",
          "INVALID_CONFIG",
          "UNSUPPORTED_RULE",
          "CONFLICTING_RULE",
          "MISSING_TABLE_ENTRY",
          "PRICING_INCOMPLETE",
          "INVALID_UNIT",
        ].includes(error.code)
          ? {
              code: "PRICING_INCOMPLETE",
              message: "السعر غير مكتمل لهذا الاختيار. احذف العنصر واطلب عرض سعر.",
            }
          : { code: error.code, message: error.message },
      );
      return {
        item,
        product,
        ok: false,
        errors,
        priceCents: 0,
        price: null,
        unitPrice: null,
        currency,
        warnings: [],
        ruleVersion: calculation.rule?.version,
      };
    }
    const priceCents = toCents(calculation.result.actualPrice);
    return {
      item,
      product,
      ok: true,
      errors: [],
      priceCents,
      price: calculation.result.actualPrice,
      unitPrice: calculation.result.unitPrice ?? null,
      currency,
      warnings: calculation.result.warnings
        .filter((warning) =>
          ["PRINT_SHEETS_DEFAULTED", "REPEAT_IGNORED"].includes(warning.code),
        )
        .map((warning) => ({
          code: warning.code,
          message: warning.message,
        })),
      ruleVersion: calculation.rule?.version,
    };
  });

  return {
    lines,
    subtotalCents: lines
      .filter((line) => line.ok)
      .reduce((total, line) => total + line.priceCents, 0),
    currency,
    valid: lines.length > 0 && lines.every((line) => line.ok),
    itemCount: cart.items.reduce((total, item) => total + item.quantity, 0),
  };
}
