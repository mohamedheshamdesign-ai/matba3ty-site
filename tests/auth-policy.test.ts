import { randomBytes, randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { changedPasswordMetadata, hasAuthChange, markPasswordChangeUpdating, passwordChangeRequired,
  passwordChangeSchema, releasePasswordChange, reservePasswordChange,
  sameAppMetadata, verifiedStaffTokenMatches, type AuthChange } from "../src/lib/auth-policy";

test("password rules preserve exact characters and reject unchanged credentials", () => {
  const currentPassword = randomBytes(18).toString("hex");
  const newPassword = ` ${randomBytes(18).toString("hex")} `;
  expect(passwordChangeSchema.parse({ currentPassword, newPassword }).newPassword).toBe(newPassword);
  for (const candidate of [currentPassword, "short", "x".repeat(129)])
    expect(passwordChangeSchema.safeParse({ currentPassword, newPassword: candidate }).success).toBe(false);
});

test("one global durable operation owns password rotation across retries and unconfirmed cleanup", () => {
  const operation: AuthChange = { id: randomUUID(), userId: randomUUID(), credentialVersion: randomBytes(32).toString("hex"), startedAt: new Date().toISOString(), phase: "reserved" };
  const first = reservePasswordChange(undefined, operation)!;
  expect(hasAuthChange(first, operation.userId)).toBe(true);
  expect(reservePasswordChange(first, { ...operation, id: randomUUID() })).toBeNull();
  expect(reservePasswordChange(first, { ...operation, id: randomUUID(), userId: randomUUID() })).toBeNull();
  expect(reservePasswordChange([...first, { ...operation, id: randomUUID(), userId: randomUUID() }], operation)).toBeNull();
  expect(releasePasswordChange(first, { ...operation, id: randomUUID() })).toEqual(first);
  const updating = markPasswordChangeUpdating(first, operation)!;
  expect(releasePasswordChange(updating, operation)).toEqual(updating);
  expect(releasePasswordChange(updating, { ...operation, phase: "updating" })).toEqual([]);
  expect(releasePasswordChange([], operation)).toEqual([]);
  expect(hasAuthChange({ corrupted: true }, operation.userId)).toBe(true);
  expect(first[0].phase).toBe("reserved");
});

test("managed claims require current user/version and metadata changes preserve unrelated policy", () => {
  const user = { id: randomUUID(), app_metadata: { credential_version: randomBytes(32).toString("hex"), must_change_password: true, unrelated: { role: "staff" } } };
  const token = (metadata: unknown, sub = user.id) => `header.${Buffer.from(JSON.stringify({ sub, exp: Math.floor(Date.now() / 1000) + 600, app_metadata: metadata })).toString("base64url")}.signature`;
  expect(passwordChangeRequired(user.app_metadata)).toBe(true);
  expect(verifiedStaffTokenMatches(token(user.app_metadata), user)).toBe(true);
  expect(verifiedStaffTokenMatches(token(user.app_metadata, randomUUID()), user)).toBe(false);
  const updated = changedPasswordMetadata(user.app_metadata, randomBytes(32).toString("hex"), randomUUID());
  expect(updated).toMatchObject({ unrelated: user.app_metadata.unrelated });
  expect(passwordChangeRequired(updated)).toBe(false);
  expect(verifiedStaffTokenMatches(token(user.app_metadata), { ...user, app_metadata: updated })).toBe(false);
  expect(verifiedStaffTokenMatches("not-a-jwt", user)).toBe(false);
  expect(sameAppMetadata({ b: 2, a: 1 }, { a: 1, b: 2 })).toBe(true);
  expect(sameAppMetadata(updated, user.app_metadata)).toBe(false);
});
