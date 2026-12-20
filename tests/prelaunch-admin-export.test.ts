import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { State } from "../src/lib/storage";
import type { Staff } from "../src/lib/schema";

const fixture = vi.hoisted(() => ({ state: {} as State, actor: {} as Staff,
  reads: 0, mutations: 0, authorizations: 0 }));
vi.mock("../src/lib/storage", async load => ({
  ...await load<typeof import("../src/lib/storage")>(),
  readState: async () => { fixture.reads++; return structuredClone(fixture.state); },
  mutate: async (operation: (state: State) => unknown) => {
    fixture.mutations++;
    const next = structuredClone(fixture.state);
    const result = operation(next); fixture.state = next; return result;
  },
}));
vi.mock("../src/lib/security", async load => ({
  ...await load<typeof import("../src/lib/security")>(),
  staff: async () => { fixture.authorizations++; return fixture.actor; },
}));
import { stagingFixtures } from "../src/lib/staging-fixtures";
import { adminState } from "../src/lib/admin";
import { recordWhatsAppLead } from "../src/lib/whatsapp-leads";
import { GET as backup } from "../src/app/api/v1/admin/backup/route";

beforeEach(() => {
  fixture.actor = { id: randomUUID(), role: "owner", active: true, name: "Fictional owner", permissions: [] };
  fixture.state = stagingFixtures(fixture.actor).state;
  fixture.state.audit = [{ id: randomUUID(), date: new Date().toISOString(), actor: "Fictional staff",
    action: "test.fixture", details: "PREVIEW_ONLY_SYNTHETIC" }];
  fixture.reads = 0; fixture.mutations = 0; fixture.authorizations = 0;
});
afterEach(() => vi.unstubAllEnvs());

test("concurrent public backup exports deny before auth or persistence and never return an attachment", async () => {
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "true");
  const before = JSON.stringify(fixture.state);
  for (const response of await Promise.all([backup(), backup(), backup()])) {
    expect(response.status).toBe(403);
    expect(response.headers.get("content-disposition")).toBeNull();
    expect(await response.text()).not.toContain("PREVIEW_ONLY_SYNTHETIC");
  }
  expect(fixture.authorizations).toBe(0);
  expect(fixture.reads).toBe(0); expect(fixture.mutations).toBe(0);
  expect(JSON.stringify(fixture.state)).toBe(before);
});

test("public audit excludes free text while protected owner audit remains complete without mutating storage", async () => {
  const before = JSON.stringify(fixture.state);
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "true");
  expect((await adminState(fixture.actor)).audit).toEqual([]);
  expect(JSON.stringify(fixture.state)).toBe(before);
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "false");
  expect((await adminState(fixture.actor)).audit).toEqual(fixture.state.audit);
  const response = await backup();
  expect(response.status).toBe(200);
  expect(response.headers.get("content-disposition")).toContain("matba3ty-backup.json");
  expect(await response.text()).toContain("PREVIEW_ONLY_SYNTHETIC");
  expect(fixture.authorizations).toBe(1); expect(fixture.mutations).toBe(1);
});

test("WhatsApp click contact fields require the separate leads permission", async () => {
  const lead = await recordWhatsAppLead({
    origin: "product", customerName: "Fictional visitor", customerPhone: "01000000000",
    source: "UNVERIFIED_SOURCE_TAG", productName: "Fictional cards",
  });
  expect(lead).not.toHaveProperty("customerName");
  expect(lead).not.toHaveProperty("customerPhone");
  expect(lead).not.toHaveProperty("source");
  fixture.state.whatsappLeads = [{
    ...lead,
    customerName: "Legacy fictional name",
    customerPhone: "01000000000",
    source: "LEGACY_SOURCE_TAG",
  } as typeof lead];
  fixture.actor = { ...fixture.actor, role: "sales", permissions: ["orders"] };
  fixture.state.staff = [fixture.actor];
  const ordinaryOrders = await adminState(fixture.actor);
  expect(ordinaryOrders.whatsappLeads).toEqual([]);

  fixture.actor = { ...fixture.actor, permissions: ["orders", "leads"] };
  fixture.state.staff = [fixture.actor];
  const authorized = await adminState(fixture.actor);
  expect(authorized.whatsappLeads).toEqual([lead]);
  expect(authorized.permissions).toContain("leads");
});
