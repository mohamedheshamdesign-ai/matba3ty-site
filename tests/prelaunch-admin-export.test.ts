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

test("customer names in work and reviews stay with whoever manages the shop's words", async () => {
  fixture.state.config.reviews = [{ id: "r", name: "عميل تجريبي", text: "كلام لسه من غير إذن", source: "", permission: false, visible: true }];
  fixture.state.config.work = [{ id: "w", photo: "", name: "شغل تجريبي", note: "", productId: "", permission: false, visible: true }];
  fixture.actor = { ...fixture.actor, role: "sales", permissions: ["catalog"] };
  fixture.state.staff = [fixture.actor];
  expect(JSON.stringify(await adminState(fixture.actor))).not.toMatch(/عميل تجريبي|شغل تجريبي/);
  fixture.state.staff = [{ ...fixture.actor, permissions: ["catalog", "settings"] }];
  expect(JSON.stringify(await adminState(fixture.actor))).toContain("كلام لسه من غير إذن");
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

test("WhatsApp leads record complete details; owner always sees them, staff need the leads permission", async () => {
  const lead = await recordWhatsAppLead({
    origin: "cart", customerName: "Fictional visitor", customerPhone: "01000000000",
    customerEmail: "visitor@example.com", destination: "Fictional address",
    source: "utm_source=google · utm_medium=cpc · utm_campaign=spring",
    referrer: "https://example.com/landing", productName: "Fictional cards",
    choices: "130 جرام · وش وضهر", quantity: 500, shownPrice: "300",
    preliminaryPrice: true, orderRef: "MT-TEST-1", notes: "Fictional note",
    page: "/cart",
  });
  expect(lead).toMatchObject({
    status: "new", origin: "cart", customerName: "Fictional visitor",
    customerPhone: "01000000000", customerEmail: "visitor@example.com",
    destination: "Fictional address",
    source: "utm_source=google · utm_medium=cpc · utm_campaign=spring",
    referrer: "https://example.com/landing", productName: "Fictional cards",
    choices: "130 جرام · وش وضهر", quantity: 500,
    orderRef: "MT-TEST-1", notes: "Fictional note",
    page: "/cart",
  });
  // Sent without the configured lines, a price cannot be checked, and staff
  // start an order from this record: it is not kept as a price.
  expect(lead).not.toHaveProperty("shownPrice");
  expect(lead).not.toHaveProperty("preliminaryPrice");
  expect(lead.createdAt).toBeTruthy();
  fixture.state.whatsappLeads = [lead];

  // Owner sees everything always, even with no explicit permissions stored.
  const owner = await adminState(fixture.actor);
  // The link said it was an advert, so nobody has to write it.
  expect(owner.whatsappLeads).toEqual([{ ...lead, cameFrom: "ad" }]);
  expect(owner.permissions).toContain("leads");

  // Sales without the leads grant sees no lead records.
  fixture.actor = { ...fixture.actor, role: "sales", permissions: ["orders"] };
  fixture.state.staff = [fixture.actor];
  const ordinaryOrders = await adminState(fixture.actor);
  expect(ordinaryOrders.whatsappLeads).toEqual([]);
  expect(ordinaryOrders.permissions).not.toContain("leads");

  // Granting leads gives the complete record, contact fields included.
  fixture.actor = { ...fixture.actor, permissions: ["orders", "leads"] };
  fixture.state.staff = [fixture.actor];
  const authorized = await adminState(fixture.actor);
  expect(authorized.whatsappLeads).toEqual([{ ...lead, cameFrom: "ad" }]);
  expect(authorized.permissions).toContain("leads");
});
