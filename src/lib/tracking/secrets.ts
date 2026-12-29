import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// Platform tokens are locked with a key that lives only in the server's
// environment, so the database alone never opens them.

/** 32 bytes written as 64 hex characters or as base64. */
export function secretsKey(raw = process.env.TRACKING_SECRETS_KEY): Buffer | null {
  const text = raw?.trim();
  if (!text) return null;
  const key = /^[0-9a-f]{64}$/i.test(text) ? Buffer.from(text, "hex") : Buffer.from(text, "base64");
  return key.length === 32 ? key : null;
}
export function lock(token: string, owner: string, key = secretsKey()): string {
  if (!key) throw new Error("no key");
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key, iv);
  // Tied to its platform and account: a row copied to another place is useless.
  cipher.setAAD(Buffer.from(owner));
  const body = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), body.toString("base64")].join(".");
}
export function unlock(stored: string, owner: string, key = secretsKey()): string | null {
  try {
    const [version, iv, tag, body] = stored.split(".");
    if (!key || version !== "v1") return null;
    const open = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"), { authTagLength: 16 });
    open.setAAD(Buffer.from(owner));
    open.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([open.update(Buffer.from(body, "base64")), open.final()]).toString("utf8");
  } catch { return null; }
}
