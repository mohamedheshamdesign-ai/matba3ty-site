import { randomUUID } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";

const fixture = vi.hoisted(() => {
  class FixtureHttpError extends Error { constructor(public status: number, message: string) { super(message); } }
  return ({
  operationId: "", userId: "", username: "fictional-owner", version: "", state: {} as Record<string, unknown>,
  appMetadata: {} as Record<string, unknown>, reconcile: vi.fn(), signOut: vi.fn(), HttpError: FixtureHttpError,
  });
});
vi.mock("../src/lib/http", () => ({
  body: async (request: Request) => request.json(),
  handle: async (operation: () => Promise<Response>) => {
    try { return await operation(); }
    catch (error) {
      if (error instanceof fixture.HttpError) return Response.json({ error: error.message }, { status: error.status });
      return Response.json({ error: "fictional error" }, { status: 503 });
    }
  },
  json: (value: unknown, status = 200) => Response.json(value, { status }),
}));
vi.mock("../src/lib/security", () => ({
  digest: (value: string) => `digest:${value}`,
  guardOrigin: async () => undefined,
  HttpError: fixture.HttpError,
  rateLimit: async () => undefined,
}));
vi.mock("../src/lib/auth-policy", () => ({ verifiedStaffTokenMatches: () => true }));
vi.mock("../src/lib/storage", () => ({
  supabase: () => ({
    auth: {
      admin: {
        getUserById: async () => ({ data: { user: { email: "owner@example.invalid" } }, error: null }),
        signOut: fixture.signOut,
      },
      signInWithPassword: async () => ({ data: { user: { id: fixture.userId }, session: { access_token: "fictional-verified-token" } }, error: null }),
      getUser: async () => ({ data: { user: { id: fixture.userId, app_metadata: fixture.appMetadata } }, error: null }),
    },
  }),
  readState: async () => structuredClone(fixture.state),
}));
vi.mock("../src/lib/prelaunch", () => ({ isPrelaunch: () => true }));
vi.mock("../src/lib/prelaunch-server", () => ({ prelaunchConfig: () => ({ project: "lzsholmnnqjuloakzzjb" }) }));
vi.mock("../src/lib/setup", () => ({ reconcilePasswordChange: fixture.reconcile }));
import { POST } from "../src/app/api/v1/auth/recovery/route";

afterEach(() => { vi.clearAllMocks(); });
function prepare(phase: "reserved" | "updating", metadata: (operationId: string, version: string) => Record<string, unknown>) {
  fixture.operationId = randomUUID(); fixture.userId = randomUUID(); fixture.version = "a".repeat(64);
  fixture.appMetadata = metadata(fixture.operationId, fixture.version);
  fixture.state = {
    authChanges: [{ id: fixture.operationId, userId: fixture.userId, credentialVersion: fixture.version,
      startedAt: new Date().toISOString(), phase }],
    ownerReady: false,
    staff: [{ id: fixture.userId, username: fixture.username, role: "owner", active: true, permissions: [] }],
  };
  fixture.reconcile.mockResolvedValue(undefined);
  fixture.signOut.mockResolvedValue({ error: null });
}
const request = (username = "fictional-owner") => new Request("https://www.matba3ty.store/api/v1/auth/recovery", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password: "fictional-current-password" }),
});

test("reconciles a reserved password generation after current-password Auth proof", async () => {
  prepare("reserved", (_id, version) => ({ credential_version: version, must_change_password: true }));
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(fixture.reconcile).toHaveBeenCalledWith(expect.anything(), "lzsholmnnqjuloakzzjb", expect.objectContaining({ id: fixture.operationId, userId: fixture.userId, credentialVersion: fixture.version, phase: "reserved" }));
  expect(fixture.signOut).toHaveBeenCalledWith("fictional-verified-token", "local");
});

test("reconciles only the exact committed operation marker and never replays an Auth update", async () => {
  prepare("updating", id => ({ credential_version: "b".repeat(64), must_change_password: false, password_change_id: id }));
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(fixture.reconcile).toHaveBeenCalledWith(expect.anything(), "lzsholmnnqjuloakzzjb", expect.objectContaining({ id: fixture.operationId, userId: fixture.userId, credentialVersion: fixture.version, phase: "updating" }));
});

test("does not clear a password lock when the Auth generation or operation marker differs", async () => {
  prepare("updating", () => ({ credential_version: "c".repeat(64), must_change_password: false, password_change_id: "another-operation" }));
  const response = await POST(request());
  expect(response.status).toBe(401);
  expect(fixture.reconcile).not.toHaveBeenCalled();
  expect(fixture.signOut).toHaveBeenCalledWith("fictional-verified-token", "local");
});

test("rejects an unrelated identity before attempting password recovery", async () => {
  prepare("reserved", (_id, version) => ({ credential_version: version, must_change_password: true }));
  const response = await POST(request("other-owner"));
  expect(response.status).toBe(401);
  expect(fixture.reconcile).not.toHaveBeenCalled();
});

test("an active non-owner can reconcile only their own exact password operation", async () => {
  prepare("updating", id => ({ credential_version: "b".repeat(64), must_change_password: false, password_change_id: id }));
  (fixture.state.staff as Array<{ role: string }>)[0].role = "sales";
  expect((await POST(request())).status).toBe(200);
  expect(fixture.reconcile).toHaveBeenCalledWith(expect.anything(), "lzsholmnnqjuloakzzjb", expect.objectContaining({ id: fixture.operationId, userId: fixture.userId }));
  expect(fixture.signOut).toHaveBeenCalledWith("fictional-verified-token", "global");
});

test("committed-password recovery keeps the lock when global revocation cannot be confirmed", async () => {
  prepare("updating", id => ({ credential_version: "b".repeat(64), must_change_password: false, password_change_id: id }));
  fixture.signOut.mockResolvedValue({ error: { message: "Fictional revocation unavailable" } });
  expect((await POST(request())).status).toBe(503);
  expect(fixture.reconcile).not.toHaveBeenCalled();
});

test("an unchanged generation cannot release an updating request that may still be in flight", async () => {
  prepare("updating", (_id, version) => ({ credential_version: version, must_change_password: true }));
  expect((await POST(request())).status).toBe(401);
  expect(fixture.reconcile).not.toHaveBeenCalled();
});
