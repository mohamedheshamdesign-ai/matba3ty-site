import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { demoConfig } from "../src/lib/seed";
import type { State } from "../src/lib/storage";

type Factor = { id: string; status: string; factor_type: string; created_at: string; updated_at: string };
type User = { id: string; email: string; app_metadata: object; factors: Factor[] };
const fake = vi.hoisted(() => ({
  jar: new Map<string, string>(), state: {} as State, users: [] as User[], password: "fictional-password", phoneCode: "123456",
  ended: [] as string[], limits: [] as string[], failDelete: false, failSave: false, failSignOut: false,
}));
function token(user: User, aal: string, session: string = randomUUID()) {
  return `header.${Buffer.from(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 600, app_metadata: user.app_metadata, aal, session_id: session })).toString("base64url")}.signature`;
}
const claims = (value: string) => JSON.parse(Buffer.from(value.split(".")[1], "base64url").toString()) as { sub: string; aal: string; session_id: string };
const factor = (status: string): Factor => ({ id: randomUUID(), status, factor_type: "totp", created_at: new Date().toISOString(), updated_at: "" });
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => fake.jar.has(name) ? { value: fake.jar.get(name)! } : undefined, has: (name: string) => fake.jar.has(name),
    set: (name: string, value: string) => fake.jar.set(name, value), delete: (name: string) => fake.jar.delete(name) }),
  headers: async () => new Headers({ "user-agent": "Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile" }),
}));
vi.mock("../src/lib/storage", () => ({
  isDemo: () => false,
  readState: async () => structuredClone(fake.state),
  mutate: async (work: (state: State) => unknown) => { if (fake.failSave) throw Error("fictional save failure"); const state = structuredClone(fake.state); const value = work(state); fake.state = state; return value; },
  audit: (state: State, actor: string, action: string, details: string) => state.audit.push({ id: randomUUID(), date: new Date().toISOString(), actor, action, details }),
  supabase: () => {
    let current: { user: User; session: string } | undefined;
    const find = (id: string) => fake.users.find((user) => user.id === id)!;
    return {
      rpc: async (_name: string, { bucket_key }: { bucket_key: string }) => { fake.limits.push(bucket_key); return { data: true, error: null }; },
      auth: {
        getUser: async (value: string) => ({ data: { user: structuredClone(find(claims(value).sub)) }, error: null }),
        signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
          const user = fake.users.find((item) => item.email === email);
          if (!user || password !== fake.password) return { data: { session: null, user: null }, error: { message: "denied" } };
          current = { user, session: randomUUID() };
          return { data: { user: structuredClone(user), session: { access_token: token(user, "aal1", current.session), expires_in: 600 } }, error: null };
        },
        mfa: {
          enroll: async () => { const next = factor("unverified"); current!.user.factors.push(next); return { data: { id: next.id, totp: { qr_code: "data:image/svg+xml;utf-8,<svg/>", secret: "FICTIONALSECRET" } }, error: null }; },
          challengeAndVerify: async ({ factorId, code }: { factorId: string; code: string }) => {
            const found = current!.user.factors.find((item) => item.id === factorId);
            if (!found || code !== fake.phoneCode) return { data: null, error: { message: "invalid" } };
            found.status = "verified";
            return { data: { access_token: token(current!.user, "aal2", current!.session), expires_in: 600 }, error: null };
          },
        },
        admin: {
          getUserById: async (id: string) => ({ data: { user: structuredClone(find(id)) }, error: null }),
          signOut: async (value: string, scope: string) => { if (fake.failSignOut) return { error: { message: "down" } }; fake.ended.push(`${scope}:${claims(value).session_id}`); return { error: null }; },
          mfa: { deleteFactor: async ({ id, userId }: { id: string; userId: string }) => {
            if (fake.failDelete) return { error: { message: "down" } };
            const user = find(userId); user.factors = user.factors.filter((item) => item.id !== id); return { error: null };
          } },
        },
      },
    };
  },
}));
import { POST as login } from "../src/app/api/v1/auth/route";
import { GET as status, POST as security } from "../src/app/api/v1/auth/security/route";
import { DELETE as reset } from "../src/app/api/v1/admin/staff/second-step/route";
import { addLogin, deviceName, hashCode, newRecoveryCodes, type Login } from "../src/lib/account-security";
import { staff } from "../src/lib/security";

const origin = "https://fictional.example.invalid";
const post = (path: string, body: unknown, method = "POST") => new Request(origin + path, { method, headers: { origin, "content-type": "application/json", "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537" }, body: JSON.stringify(body) });
const enter = (username: string, code?: string, password = fake.password) => login(post("/api/v1/auth", { email: username, password, ...(code && { code }) }));
const act = (body: object) => security(post("/api/v1/auth/security", { password: fake.password, ...body }));
const owner = () => fake.users[0];
beforeEach(() => {
  vi.stubEnv("SITE_URL", origin); vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", randomBytes(32).toString("hex"));
  Object.assign(fake, { ended: [], limits: [], failDelete: false, failSave: false, failSignOut: false }); fake.jar.clear();
  fake.users = ["owner", "sales"].map((name) => ({ id: randomUUID(), email: `${name}@example.invalid`, app_metadata: {}, factors: [] }));
  fake.state = { config: demoConfig, orders: [], uploads: [], audit: [], priceHistory: [], staff: [
    { id: fake.users[0].id, username: "owner", name: "مالك تجريبي", role: "owner", permissions: [], active: true },
    { id: fake.users[1].id, username: "sales", name: "موظف تجريبي", role: "sales", permissions: ["orders"], active: true },
  ] };
});
afterEach(() => vi.unstubAllEnvs());

async function switchOn() {
  expect((await enter("owner")).status).toBe(200);
  const { codes, secret } = await (await act({ action: "start" })).json() as { codes: string[]; secret: string };
  expect(secret).toBe("FICTIONALSECRET");
  return codes;
}

test("an account without the second step signs in as before", async () => {
  expect(await (await enter("owner")).json()).toMatchObject({ ok: true });
  expect((await staff()).id).toBe(owner().id);
});

test("the codes exist before the second step does, and a wrong code changes nothing", async () => {
  const codes = await switchOn();
  expect(codes).toHaveLength(8);
  expect(new Set(codes).size).toBe(8);
  // Only hashes are kept, and the password alone still opens the account.
  expect(JSON.stringify(fake.state)).not.toContain(codes[0]);
  expect(fake.state.recoveryCodes![0].hashes).toContain(hashCode(owner().id, codes[0].toLowerCase().replaceAll("-", " ")));
  expect((await act({ action: "confirm", code: "000000" })).status).toBe(401);
  expect(await (await enter("owner")).json()).toMatchObject({ ok: true });
  expect((await act({ action: "confirm", code: "123456" })).status).toBe(200);
  expect(await (await status()).json()).toMatchObject({ secondStep: true, codesReady: true });
  expect(fake.state.audit.at(-1)).toMatchObject({ action: "account.second-step.on" });
  expect((await staff()).id).toBe(owner().id);
});

test("with the second step on, the password alone opens nothing", async () => {
  await switchOn(); await act({ action: "confirm", code: "123456" });
  fake.jar.clear();
  expect(await (await enter("owner")).json()).toEqual({ ok: false, codeRequired: true });
  expect(fake.jar.size).toBe(0);
  expect(fake.ended.at(-1)).toMatch(/^local:/);
  expect((await enter("owner", "999999")).status).toBe(401);
  expect(fake.jar.size).toBe(0);
  expect((await enter("owner", "123456", "wrong")).status).toBe(401);
  expect(await (await enter("owner", "123456")).json()).toMatchObject({ ok: true });
  expect((await staff()).id).toBe(owner().id);
  // A cookie from a session that never gave the code is refused.
  const { staffLoginProof } = await import("../src/lib/security");
  const weak = token(owner(), "aal1");
  fake.jar.set("mt_access", weak); fake.jar.set("mt_login_proof", staffLoginProof(weak, owner() as never));
  await expect(staff()).rejects.toMatchObject({ status: 401 });
});

test("recovery comes first: a saved code opens the account without the phone, once", async () => {
  const codes = await switchOn(); await act({ action: "confirm", code: "123456" });
  fake.jar.clear();
  expect((await enter("owner", "AAAA-BBBB-CCCC-DDDD")).status).toBe(401);
  // The provider being down keeps the code good for the next try.
  fake.failDelete = true;
  expect((await enter("owner", codes[3])).status).toBe(503);
  expect(fake.jar.size).toBe(0);
  fake.failDelete = false;
  expect(await (await enter("owner", codes[3])).json()).toMatchObject({ ok: true });
  expect((await staff()).id).toBe(owner().id);
  expect(owner().factors).toEqual([]);
  expect(fake.state.recoveryCodes).toEqual([]);
  expect(fake.state.audit.at(-1)).toMatchObject({ action: "account.second-step.recovered", actor: "مالك تجريبي" });
  // The rest of the old codes are dead when the second step comes back.
  await act({ action: "start" }); await act({ action: "confirm", code: "123456" });
  expect((await enter("owner", codes[4])).status).toBe(401);
});

test("the phone's code is read the way apps show it, and guessing it leaves recovery open", async () => {
  const codes = await switchOn(); await act({ action: "confirm", code: "123456" });
  for (const code of ["123 456", "١٢٣٤٥٦", "١٢٣ ٤٥٦"]) { fake.jar.clear(); expect((await enter("owner", code)).status).toBe(200); }
  // The keys are hashed, so the two ways in are told apart by their buckets:
  // the last limit a wrong code used is not the one recovery uses.
  fake.jar.clear();
  await enter("owner", "999999"); const guess = fake.limits.at(-1);
  await enter("owner", "888888"); expect(fake.limits.at(-1)).toBe(guess);
  fake.limits = [];
  expect((await enter("owner", codes[0])).status).toBe(200);
  expect(fake.limits.length).toBeGreaterThan(1);
  expect(fake.limits).not.toContain(guess);
});

test("ending the other devices says so when the provider did not answer", async () => {
  await enter("owner");
  expect((await act({ action: "end-others", password: undefined })).status).toBe(200);
  fake.failSignOut = true;
  expect((await act({ action: "end-others", password: undefined })).status).toBe(503);
});

test("a code of one account never opens another", async () => {
  const codes = await switchOn(); await act({ action: "confirm", code: "123456" });
  fake.users[1].factors.push(factor("verified"));
  expect((await enter("sales", codes[0])).status).toBe(401);
});

test("every change to the second step asks for the password again", async () => {
  await switchOn(); await act({ action: "confirm", code: "123456" });
  for (const action of ["codes", "off", "start"]) expect((await act({ action, password: "wrong" })).status).toBe(401);
  expect((await act({ action: "start" })).status).toBe(409);
  const before = fake.state.recoveryCodes![0].hashes;
  const { codes } = await (await act({ action: "codes" })).json() as { codes: string[] };
  expect(fake.state.recoveryCodes![0]).toMatchObject({ on: true });
  expect(fake.state.recoveryCodes![0].hashes).not.toEqual(before);
  expect(codes).toHaveLength(8);
  expect((await act({ action: "off" })).status).toBe(200);
  expect(owner().factors).toEqual([]);
  expect(await (await enter("owner")).json()).toMatchObject({ ok: true });
});

test("only the owner lifts it from somebody else", async () => {
  fake.users[1].factors.push(factor("verified"));
  fake.state.recoveryCodes = [{ userId: fake.users[1].id, hashes: ["x"], on: true }];
  await enter("owner");
  expect((await reset(post("/api/v1/admin/staff/second-step", { id: owner().id }, "DELETE"))).status).toBe(400);
  fake.state.staff[0].role = "sales"; fake.state.staff[0].permissions = ["staff"];
  expect((await reset(post("/api/v1/admin/staff/second-step", { id: fake.users[1].id }, "DELETE"))).status).toBe(403);
  expect(fake.users[1].factors).toHaveLength(1);
  fake.state.staff[0].role = "owner";
  expect((await reset(post("/api/v1/admin/staff/second-step", { id: fake.users[1].id }, "DELETE"))).status).toBe(200);
  expect(fake.users[1].factors).toEqual([]);
  expect(fake.state.recoveryCodes).toEqual([]);
});

test("an ended device is out at once, and only its owner can end it", async () => {
  await enter("owner"); const first = new Map(fake.jar); fake.jar.clear();
  await enter("sales"); const other = fake.state.logins!.find((item) => item.userId === fake.users[1].id)!; fake.jar.clear();
  await enter("owner");
  const { devices } = await (await status()).json() as { devices: { id: string; name: string; current: boolean; open: boolean }[] };
  expect(devices).toHaveLength(2);
  expect(devices.map((device) => device.current)).toEqual([true, false]);
  expect(devices[0].name).toBe("كروم على ويندوز");
  expect((await security(post("/api/v1/auth/security", { action: "end", id: other.id }))).status).toBe(200);
  expect(fake.state.logins!.find((item) => item.id === other.id)!.ended).toBeUndefined();
  await security(post("/api/v1/auth/security", { action: "end", id: devices[1].id }));
  expect((await staff()).id).toBe(owner().id);
  for (const [key, value] of first) fake.jar.set(key, value);
  await expect(staff()).rejects.toMatchObject({ status: 401 });
});

test("a list that cannot be saved does not keep anyone out", async () => {
  fake.failSave = true;
  expect((await enter("owner")).status).toBe(200);
  expect((await staff()).id).toBe(owner().id);
});

test("the list stays short but never forgets a device that is still open", () => {
  const login = (index: number, until: string): Login => ({ id: String(index), userId: "a", name: "x", at: "", until });
  const now = "2026-12-30T12:00:00.000Z";
  let list: Login[] = [];
  for (let index = 0; index < 14; index++) list = addLogin(list, login(index, index === 0 ? "2026-12-31" : "2026-12-01"), now);
  expect(list.filter((item) => item.id !== "0")).toHaveLength(10);
  expect(list.some((item) => item.id === "0")).toBe(true);
  expect(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Version/18 Safari/604")).toBe("سفاري على آيفون");
  expect(newRecoveryCodes().every((code) => /^([A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/.test(code))).toBe(true);
});
