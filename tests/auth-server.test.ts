import { randomBytes, randomUUID } from "node:crypto";
import { beforeEach, afterEach, expect, test, vi } from "vitest";
import { demoConfig } from "../src/lib/seed";
import type { State } from "../src/lib/storage";

const fixture = vi.hoisted(() => ({
  jar: new Map<string, string>(), user: {} as { id: string; email: string; app_metadata: Record<string, unknown> },
  state: {} as State, password: "", reads: 0, updates: 0, issued: 0, failUpdate: false,
  onSignIn: undefined as (() => Promise<void>) | undefined,
  onUpdate: undefined as (() => Promise<void>) | undefined, insideMutation: false, signOutError: false,
}));
function token() {
  return `header.${Buffer.from(JSON.stringify({ sub: fixture.user.id, exp: Math.floor(Date.now() / 1000) + 600,
    app_metadata: fixture.user.app_metadata, issued: ++fixture.issued })).toString("base64url")}.signature`;
}
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => fixture.jar.has(name) ? { value: fixture.jar.get(name)! } : undefined,
    set: (name: string, value: string) => fixture.jar.set(name, value), delete: (name: string) => fixture.jar.delete(name) }),
  headers: async () => new Headers(),
}));
vi.mock("../src/lib/storage", () => ({
  isDemo: () => false,
  readState: async () => { fixture.reads++; return structuredClone(fixture.state); },
  mutate: async (operation: (state: State) => unknown) => { const state = structuredClone(fixture.state); fixture.insideMutation = true; try { const value = operation(state); fixture.state = state; return value; } finally { fixture.insideMutation = false; } },
  supabase: () => ({
    rpc: async () => ({ data: true, error: null }),
    auth: {
      getUser: async () => ({ data: { user: structuredClone(fixture.user) }, error: null }),
      signInWithPassword: async ({ password }: { password: string }) => {
        if (password !== fixture.password) return { data: { session: null, user: null }, error: { message: "fictional denied" } };
        await fixture.onSignIn?.();
        return { data: { user: structuredClone(fixture.user), session: { access_token: token(), expires_in: 600 } }, error: null };
      },
      admin: {
        getUserById: async () => ({ data: { user: structuredClone(fixture.user) }, error: null }),
        updateUserById: async (_id: string, value: { password: string; app_metadata: Record<string, unknown> }) => {
          expect(fixture.insideMutation).toBe(false);
          fixture.updates++;
          await fixture.onUpdate?.();
          fixture.password = value.password; fixture.user.app_metadata = value.app_metadata;
          if (fixture.failUpdate) throw Error("Fictional response lost after commit");
          return { data: { user: structuredClone(fixture.user) }, error: null };
        },
        signOut: async () => ({ error: fixture.signOutError ? { message: "Fictional revocation failure" } : null }),
      },
    },
  }),
}));
import { POST as login, GET as status, DELETE as logout } from "../src/app/api/v1/auth/route";
import { POST as change } from "../src/app/api/v1/auth/password/route";
import { staff, staffLoginProof } from "../src/lib/security";

const origin = "https://fictional.example.invalid";
const request = (path: string, body: unknown) => new Request(origin + path, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) });
beforeEach(() => {
  vi.stubEnv("SITE_URL", origin); vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", randomBytes(32).toString("hex"));
  fixture.jar.clear(); fixture.reads = 0; fixture.updates = 0; fixture.issued = 0; fixture.failUpdate = false;
  fixture.onSignIn = undefined; fixture.onUpdate = undefined;
  fixture.signOutError = false; fixture.insideMutation = false;
  fixture.password = "fictional-initial-only";
  fixture.user = { id: randomUUID(), email: "staff@example.invalid", app_metadata: { credential_version: randomBytes(32).toString("hex"), must_change_password: true, unrelated: "preserved" } };
  fixture.state = { config: structuredClone(demoConfig), staff: [{ id: fixture.user.id, username: "fictional-admin", name: "Fictional owner", role: "owner", permissions: [], active: true }], orders: [], uploads: [], audit: [], priceHistory: [] };
});
afterEach(() => vi.unstubAllEnvs());
async function signIn() {
  const response = await login(request("/api/v1/auth", { email: "fictional-admin", password: fixture.password }));
  expect(response.status).toBe(200);
}
test("bootstrap login grants only status/password access and denies privileged data before state read", async () => {
  await signIn();
  const before = fixture.reads;
  await expect(staff()).rejects.toMatchObject({ status: 428 });
  expect(fixture.reads).toBe(before);
  expect(await (await status()).json()).toMatchObject({ passwordChangeRequired: true, accountRecoveryRequired: false });
});
test("successful rotation preserves policy, clears cookies, rejects old cookie pairs and allows new-password login", async () => {
  await signIn(); const oldCookies = new Map(fixture.jar);
  const response = await change(request("/api/v1/auth/password", { currentPassword: fixture.password, newPassword: "fictional-replacement-123" }));
  expect(response.status).toBe(200); expect(fixture.updates).toBe(1);
  expect(fixture.state.authChanges).toEqual([]);
  expect(fixture.user.app_metadata).toMatchObject({ must_change_password: false, unrelated: "preserved" });
  expect(fixture.jar.size).toBe(0);
  for (const [key, value] of oldCookies) fixture.jar.set(key, value);
  await expect(staff()).rejects.toMatchObject({ status: 401 });
  expect((await change(request("/api/v1/auth/password", { currentPassword: "fictional-initial-only", newPassword: "fictional-another-123" }))).status).toBe(401);
  await signIn(); expect((await staff()).id).toBe(fixture.user.id);
});
test("competing rotation cannot overwrite the winner and no provider call executes inside a state callback", async () => {
  await signIn();
  let release!: () => void, entered!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const started = new Promise<void>(resolve => { entered = resolve; });
  fixture.onUpdate = async () => { entered(); await hold; };
  const first = change(request("/api/v1/auth/password", { currentPassword: fixture.password, newPassword: "fictional-winner-123" }));
  await started;
  const second = await change(request("/api/v1/auth/password", { currentPassword: fixture.password, newPassword: "fictional-loser-123" }));
  expect(second.status).toBe(409); expect(fixture.updates).toBe(1);
  release(); expect((await first).status).toBe(200); expect(fixture.password).toBe("fictional-winner-123");
});
test("lost update response keeps a durable hold and refuses password replay", async () => {
  await signIn(); fixture.failUpdate = true;
  const payload = { currentPassword: fixture.password, newPassword: "fictional-replacement-123" };
  expect((await change(request("/api/v1/auth/password", payload))).status).toBe(503);
  expect(fixture.state.authChanges).toHaveLength(1);
  expect(fixture.state.authChanges![0].phase).toBe("updating");
  expect(fixture.jar.size).toBe(0);
  expect((await change(request("/api/v1/auth/password", payload))).status).not.toBe(200);
  expect(fixture.updates).toBe(1);
});
test("failed global revocation is reported after unconditional local logout", async () => {
  await signIn(); fixture.signOutError = true;
  const response = await logout(new Request(origin + "/api/v1/auth", { method: "DELETE", headers: { origin } }));
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ localSignedOut: true, globalRevocationUnconfirmed: true });
  expect(fixture.jar.size).toBe(0);
});
test("delayed bootstrap login spanning a generation change cannot obtain an application proof", async () => {
  fixture.onSignIn = async () => { fixture.user.app_metadata = { credential_version: randomBytes(32).toString("hex"), must_change_password: false }; };
  expect((await login(request("/api/v1/auth", { email: "fictional-admin", password: fixture.password }))).status).toBe(401);
  expect(fixture.jar.has("mt_login_proof")).toBe(false);
});
test("provider refresh and mixed token/proof cookies do not become application login", async () => {
  await signIn(); fixture.user.app_metadata.must_change_password = false;
  const fresh = token(); fixture.jar.set("mt_access", fresh);
  await expect(staff()).rejects.toMatchObject({ status: 401 });
  fixture.jar.set("mt_login_proof", staffLoginProof(fresh, fixture.user));
  fixture.state.staff[0].active = false;
  await expect(staff()).rejects.toMatchObject({ status: 403 });
});
