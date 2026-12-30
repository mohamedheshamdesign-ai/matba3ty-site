import { z } from "zod";

export const passwordChangeSchema = z
  .strictObject({
    currentPassword: z.string().min(1).max(300),
    newPassword: z.string().min(12).max(128),
  })
  .refine((input) => input.newPassword !== input.currentPassword);

const appMetadataSchema = z.object({
  must_change_password: z.boolean().optional(),
  credential_version: z.string().regex(/^[a-f0-9]{64}$/).optional(),
}).refine(policy => (policy.must_change_password === undefined) === (policy.credential_version === undefined));
export function credentialVersion(appMetadata: unknown): string | null {
  const policy = appMetadataSchema.safeParse(appMetadata);
  return policy.success ? policy.data.credential_version ?? null : null;
}
export function sameCredentialVersion(left: unknown, right: unknown): boolean {
  const first = appMetadataSchema.safeParse(left);
  const second = appMetadataSchema.safeParse(right);
  return first.success && second.success &&
    first.data.credential_version === second.data.credential_version;
}

export const authChangeSchema = z.strictObject({
  id: z.uuid(),
  userId: z.uuid(),
  credentialVersion: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
  startedAt: z.iso.datetime(),
  phase: z.enum(["reserved", "updating"]),
});
export type AuthChange = z.infer<typeof authChangeSchema>;
const authChangesSchema = z.array(authChangeSchema).refine(
  (changes) => changes.length <= 1 && new Set(changes.map((change) => change.userId)).size === changes.length,
);

export function hasAuthChange(changes: unknown, userId: string): boolean {
  const parsed = authChangesSchema.safeParse(changes === undefined ? [] : changes);
  return !parsed.success || parsed.data.some((change) => change.userId === userId);
}

export function reservePasswordChange(changes: unknown, operation: AuthChange) {
  const parsed = authChangesSchema.safeParse(changes === undefined ? [] : changes);
  const owned = authChangeSchema.safeParse(operation);
  if (!parsed.success || !owned.success || owned.data.phase !== "reserved" ||
      parsed.data.length !== 0) return null;
  return [...parsed.data, owned.data];
}

function ownsAuthChange(change: AuthChange, operation: AuthChange): boolean {
  return change.id === operation.id && change.userId === operation.userId &&
    change.credentialVersion === operation.credentialVersion &&
    change.startedAt === operation.startedAt && change.phase === operation.phase;
}

export function markPasswordChangeUpdating(changes: unknown, operation: AuthChange) {
  const parsed = authChangesSchema.safeParse(changes === undefined ? [] : changes);
  if (!parsed.success || operation.phase !== "reserved" ||
      !parsed.data.some((change) => ownsAuthChange(change, operation))) return null;
  return parsed.data.map((change) => ownsAuthChange(change, operation)
    ? { ...change, phase: "updating" as const } : change);
}

export function releasePasswordChange(changes: unknown, operation: AuthChange) {
  const parsed = authChangesSchema.safeParse(changes === undefined ? [] : changes);
  if (!parsed.success) return null;
  // An acknowledged or unacknowledged prior release is safe to repeat.
  // Another operation owns its own lock; this cleanup must never replace it.
  return parsed.data.filter((change) => !ownsAuthChange(change, operation));
}
const claimsSchema = z.object({
  sub: z.uuid(),
  exp: z.number().int().positive(),
  app_metadata: appMetadataSchema,
  /** How sure the provider is: aal2 means the phone's code was given too. */
  aal: z.string().optional().catch(undefined),
  session_id: z.string().max(100).optional().catch(undefined),
});

export function passwordChangeRequired(appMetadata: unknown): boolean {
  const policy = appMetadataSchema.safeParse(appMetadata);
  return !policy.success || policy.data.must_change_password === true;
}

// This only parses claims. Call it only after getUser(token) verifies the JWT.
export function parseVerifiedStaffClaims(token: string) {
  if (token.length > 16384) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part)))
    return null;
  try {
    const binary = atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"));
    if (btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_") !== parts[1])
      return null;
    const text = new TextDecoder("utf-8", { fatal: true }).decode(
      Uint8Array.from(binary, (character) => character.charCodeAt(0)),
    );
    const claims = claimsSchema.safeParse(JSON.parse(text));
    return claims.success ? claims.data : null;
  } catch {
    return null;
  }
}

export function verifiedStaffTokenMatches(
  token: string,
  user: { id: string; app_metadata: unknown },
): boolean {
  const claims = parseVerifiedStaffClaims(token);
  const current = appMetadataSchema.safeParse(user.app_metadata);
  return !!claims && current.success && claims.sub === user.id &&
    claims.app_metadata.credential_version === current.data.credential_version;
}

function canonicalJson(value: unknown, depth = 0): string | undefined {
  if (depth > 32) return undefined;
  if (value === null || typeof value === "string" || typeof value === "boolean")
    return JSON.stringify(value);
  if (typeof value === "number")
    return Number.isFinite(value) ? JSON.stringify(value) : undefined;
  if (Array.isArray(value)) {
    const entries = value.map((entry) => canonicalJson(entry, depth + 1));
    return entries.every((entry) => entry !== undefined) ? `[${entries.join(",")}]` : undefined;
  }
  if (typeof value !== "object" || !value ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return undefined;
  const record = value as Record<string, unknown>;
  const entries: string[] = [];
  for (const key of Object.keys(record).sort()) {
    const entry = canonicalJson(record[key], depth + 1);
    if (entry === undefined) return undefined;
    entries.push(`${JSON.stringify(key)}:${entry}`);
  }
  return `{${entries.join(",")}}`;
}

export function sameAppMetadata(left: unknown, right: unknown): boolean {
  const first = canonicalJson(left);
  return first !== undefined && first === canonicalJson(right);
}

export function changedPasswordMetadata(
  current: Record<string, unknown>,
  credentialVersion: string,
  operationId: string,
) {
  return {
    ...current,
    must_change_password: false,
    credential_version: credentialVersion,
    password_change_id: operationId,
  };
}
