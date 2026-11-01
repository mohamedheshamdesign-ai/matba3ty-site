import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

let cachedSecret: string | null = null;

function readOrCreateLocalSecret(): string {
  const filePath = path.join(process.cwd(), ".data", "session-secret");
  try {
    const existing = fs.readFileSync(filePath, "utf8").trim();
    if (existing.length >= 32) return existing;
  } catch {
    // file does not exist yet
  }
  const generated = crypto.randomBytes(32).toString("hex");
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, generated, { mode: 0o600 });
  return generated;
}

export function getSessionSecret(): string {
  if (cachedSecret) return cachedSecret;
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 32) {
    cachedSecret = fromEnv;
    return cachedSecret;
  }
  cachedSecret = readOrCreateLocalSecret();
  return cachedSecret;
}

export function signValue(value: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(value)
    .digest("base64url");
}

export function createSignedValue(payload: unknown): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  return `${encoded}.${signValue(encoded)}`;
}

export function readSignedValue<T>(token: string | undefined | null): T | null {
  if (!token) return null;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;
  const expected = signValue(encoded);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}
