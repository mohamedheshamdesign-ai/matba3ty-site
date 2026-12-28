import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { State } from "../src/lib/storage";
import type { Staff } from "../src/lib/schema";
const fixture = vi.hoisted(() => ({ state: {} as State, actor: {} as Staff, downloads: 0,
  beforeMutation: undefined as (() => void) | undefined }));
vi.mock("../src/lib/storage", async load => ({
  ...await load<typeof import("../src/lib/storage")>(),
  isDemo: () => false,
  readState: async () => structuredClone(fixture.state),
  mutate: async (operation: (state: State) => unknown) => {
    fixture.beforeMutation?.();
    const next = structuredClone(fixture.state);
    const result = operation(next); fixture.state = next; return result;
  },
}));
vi.mock("../src/lib/security", async load => ({
  ...await load<typeof import("../src/lib/security")>(),
  guardOrigin: async () => undefined,
  staff: async () => fixture.actor,
}));
vi.mock("../src/lib/uploads", async load => ({
  ...await load<typeof import("../src/lib/uploads")>(),
  download: async () => { fixture.downloads++; return { bytes: Buffer.from("fictional artwork") }; },
}));
import { stagingFixtures } from "../src/lib/staging-fixtures";
import { requestQuote, offerQuote } from "../src/lib/quotations";
import { saveJob } from "../src/lib/job-management";
import { publishProof } from "../src/lib/tracking";
import { saveStoreMedia } from "../src/lib/store-media";
import { digest } from "../src/lib/security";
import { PATCH as changeOrder } from "../src/app/api/v1/admin/orders/route";
import { GET as getFile } from "../src/app/api/v1/admin/files/[id]/route";
import { POST as createStaff } from "../src/app/api/v1/admin/staff/route";

beforeEach(() => {
  fixture.actor = { id: randomUUID(), role: "owner", active: true, name: "Fictional owner", permissions: [] };
  fixture.state = stagingFixtures(fixture.actor).state;
  fixture.downloads = 0; fixture.beforeMutation = undefined;
});
afterEach(() => vi.unstubAllEnvs());
const publicMode = () => vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "true");
test("matching legacy quotation replay conflicts without returning its data or creating a duplicate", () => {
  const identity = digest("fictional buyer");
  const input = { key: randomUUID(), name: "Fictional buyer", phone: "01000000000", destination: "Fictional address", items: [{ product: "flyers", quantity: 250, notes: "Fictional request", files: [] }] };
  const first = requestQuote(fixture.state, input, identity);
  const before = JSON.stringify(fixture.state); publicMode();
  expect(() => requestQuote(fixture.state, input, identity)).toThrow(expect.objectContaining({ status: 409 }));
  expect(JSON.stringify(fixture.state)).toBe(before);
  fixture.state.quotations!.find(quote => quote.number === first.number)!.prelaunch = true;
  expect(requestQuote(fixture.state, input, identity)).toMatchObject({ number: first.number });
});
test("otherwise valid offers, drafts and proof updates cannot reach hidden preview records", () => {
  const pending = fixture.state.quotations!.find(quote => quote.status === "pending")!;
  const draft = { kind: "draft", number: pending.number, value: { total: "100", terms: "Fictional draft", amounts: [...pending.items.map(() => ""), ""], explain: false, version: 0 } };
  const offer = { number: pending.number, version: pending.version, total: "100", message: "Fictional terms" };
  const order = fixture.state.orders.find(item => item.status === "design_review")!;
  const file = fixture.state.uploads.find(item => item.purpose === "proof")!;
  file.orderId = undefined; file.sessionHash = digest(fixture.actor.id);
  publicMode(); const before = JSON.stringify(fixture.state);
  expect(() => offerQuote(fixture.state, offer, fixture.actor.name)).toThrow(expect.objectContaining({ status: 409 }));
  expect(() => saveJob(fixture.state, draft, fixture.actor.name)).toThrow(expect.objectContaining({ status: 404 }));
  expect(() => publishProof(fixture.state, order.id, file.id, fixture.actor)).toThrow(expect.objectContaining({ status: 409 }));
  expect(JSON.stringify(fixture.state)).toBe(before);
  pending.prelaunch = true; order.prelaunch = true;
  expect(saveJob(fixture.state, draft, fixture.actor.name).version).toBe(1);
  expect(offerQuote(fixture.state, { ...offer, draftVersion: 1 }, fixture.actor.name).status).toBe("offered");
  const beforeProof = JSON.stringify(fixture.state);
  expect(() => publishProof(fixture.state, order.id, file.id, fixture.actor)).toThrow(expect.objectContaining({ status: 409 }));
  expect(JSON.stringify(fixture.state)).toBe(beforeProof);
  file.prelaunch = true;
  expect(publishProof(fixture.state, order.id, file.id, fixture.actor)).toEqual({ ok: true });
});
test("protected administration can deliberately publish its proof to a public order", () => {
  const order = fixture.state.orders.find(item => item.status === "design_review")!;
  order.prelaunch = true;
  const file = fixture.state.uploads.find(item => item.purpose === "proof")!;
  file.orderId = undefined; file.sessionHash = digest(fixture.actor.id);
  expect(publishProof(fixture.state, order.id, file.id, fixture.actor)).toEqual({ ok: true });
  const after = JSON.stringify(fixture.state);
  expect(() => publishProof(fixture.state, order.id, file.id, fixture.actor)).toThrow(expect.objectContaining({ status: 409 }));
  expect(JSON.stringify(fixture.state)).toBe(after);
});
test("direct admin mutation and private file requests enforce the public-record boundary", async () => {
  const order = fixture.state.orders[0]; order.status = "new";
  const file = fixture.state.uploads.find(item => item.orderId === order.id)!;
  publicMode(); const before = JSON.stringify(fixture.state);
  const request = () => new Request("https://fictional.example.invalid/api/v1/admin/orders", { method: "PATCH", body: JSON.stringify({ id: order.id, status: "cancelled" }) });
  expect((await changeOrder(request())).status).toBe(404);
  expect((await getFile(new Request("https://fictional.example.invalid"), { params: Promise.resolve({ id: file.id }) })).status).toBe(404);
  expect(fixture.downloads).toBe(0); expect(JSON.stringify(fixture.state)).toBe(before);
  fixture.state.orders[0].prelaunch = true;
  expect((await changeOrder(request())).status).toBe(200);
  expect((await getFile(new Request("https://fictional.example.invalid"), { params: Promise.resolve({ id: file.id }) })).status).toBe(200);
  expect(fixture.downloads).toBe(1);
});
test("only the super admin creates accounts on the public site, and bad input stops before the provider", async () => {
  publicMode(); const before = JSON.stringify(fixture.state);
  const request = () => new Request("https://fictional.example.invalid/api/v1/admin/staff", { method: "POST", body: "{}" });
  expect((await createStaff(request())).status).toBe(400);
  fixture.actor = { ...fixture.actor, role: "sales", permissions: ["staff"] };
  expect((await createStaff(request())).status).toBe(403);
  expect(JSON.stringify(fixture.state)).toBe(before);
});
test("a password-change hold introduced after media encoding prevents insertion and deduplication", async () => {
  const bytes = stagingFixtures(fixture.actor).objects[0].bytes;
  const first = await saveStoreMedia(fixture.actor, "catalog", bytes, "image/png");
  expect(first.created).toBe(true);
  fixture.beforeMutation = () => { fixture.state.authChanges = [{ id: randomUUID(), userId: fixture.actor.id, credentialVersion: null, startedAt: new Date().toISOString(), phase: "reserved" }]; };
  const media = JSON.stringify(fixture.state.media), audit = JSON.stringify(fixture.state.audit);
  await expect(saveStoreMedia(fixture.actor, "catalog", bytes, "image/png")).rejects.toMatchObject({ status: 428 });
  expect(JSON.stringify(fixture.state.media)).toBe(media); expect(JSON.stringify(fixture.state.audit)).toBe(audit);
});
