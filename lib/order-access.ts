import crypto from "node:crypto";
import { cookies } from "next/headers";
import { get, run } from "@/lib/db";
import { createSignedValue, readSignedValue, sha256 } from "@/lib/secrets";

type AccessEntry = { id: string; token: string };
type AccessCookie = { version: 1; entries: AccessEntry[] };

const ORDER_COOKIE = "mtb_order_access";
const QUOTE_COOKIE = "mtb_quote_access";
const MAX_ENTRIES = 20;

function matchesHash(token: string, expectedHash: string): boolean {
  const actual = Buffer.from(sha256(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return (
    actual.length === expected.length && crypto.timingSafeEqual(actual, expected)
  );
}

async function readAccess(cookieName: string): Promise<AccessCookie> {
  const store = await cookies();
  const value = readSignedValue<AccessCookie>(store.get(cookieName)?.value);
  if (!value || value.version !== 1 || !Array.isArray(value.entries)) {
    return { version: 1, entries: [] };
  }
  return {
    version: 1,
    entries: value.entries.filter(
      (entry) =>
        entry &&
        typeof entry.id === "string" &&
        typeof entry.token === "string",
    ),
  };
}

async function writeAccess(
  cookieName: string,
  cookie: AccessCookie,
): Promise<void> {
  const store = await cookies();
  store.set(
    cookieName,
    createSignedValue({
      version: 1,
      entries: cookie.entries.slice(-MAX_ENTRIES),
    }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 180 * 24 * 60 * 60,
    },
  );
}

async function grant(
  cookieName: string,
  id: string,
  token: string,
): Promise<void> {
  const cookie = await readAccess(cookieName);
  const entries = cookie.entries.filter((entry) => entry.id !== id);
  entries.push({ id, token });
  await writeAccess(cookieName, { version: 1, entries });
}

async function check(
  cookieName: string,
  id: string,
  hash: string | null,
): Promise<boolean> {
  if (!hash) return false;
  const cookie = await readAccess(cookieName);
  const entry = cookie.entries.find((item) => item.id === id);
  if (!entry) return false;
  return matchesHash(entry.token, hash);
}

export async function grantOrderAccess(
  orderId: string,
  token: string,
): Promise<void> {
  await grant(ORDER_COOKIE, orderId, token);
}

export async function hasOrderAccess(
  orderId: string,
  tokenHash: string | null,
): Promise<boolean> {
  return check(ORDER_COOKIE, orderId, tokenHash);
}

export async function grantQuoteAccess(
  quoteId: string,
  token: string,
): Promise<void> {
  await grant(QUOTE_COOKIE, quoteId, token);
}

export async function hasQuoteAccess(
  quoteId: string,
  tokenHash: string | null,
): Promise<boolean> {
  return check(QUOTE_COOKIE, quoteId, tokenHash);
}

/**
 * Grants access after verifying the order number and the phone number used
 * when the order was placed. A fresh token is issued, so any older device
 * cookie for this order stops working.
 */
export async function lookupOrderAccess(
  number: string,
  phone: string,
): Promise<{ ok: boolean; number?: string }> {
  const order = get<{
    id: string;
    number: string;
    phone: string;
    access_token_hash: string;
  }>(
    "SELECT id, number, phone, access_token_hash FROM orders WHERE number = ?",
    number.trim().toUpperCase(),
  );
  if (!order) return { ok: false };
  const digits = (value: string) => value.replace(/[^\d]/g, "");
  if (digits(phone).length < 8 || digits(order.phone) !== digits(phone)) {
    return { ok: false };
  }
  const token = crypto.randomBytes(24).toString("base64url");
  run(
    "UPDATE orders SET access_token_hash = ?, updated_at = ? WHERE id = ?",
    sha256(token),
    new Date().toISOString(),
    order.id,
  );
  await grantOrderAccess(order.id, token);
  return { ok: true, number: order.number };
}
