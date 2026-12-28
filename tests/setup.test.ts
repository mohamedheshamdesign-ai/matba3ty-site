import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, expect, it, vi } from "vitest";
import { seoMediaId } from "../src/lib/image-seo";
import { mediaHash } from "../src/lib/media-id";
import { initialize, reconcilePasswordChange } from "../src/lib/setup";
import { cleanProductionState, productionProject, setupRecoveryMessage } from "../src/lib/production-initialization";

afterEach(() => vi.restoreAllMocks());

function emptyBaseline() {
  return {
    stagingProject: productionProject,
    config: { categories: [], finishing: [], machines: [], papers: [], products: [], sizes: [] },
    staff: [], orders: [], uploads: [], audit: [], priceHistory: [],
  };
}

function backend(initial: { value: Record<string, unknown>; revision: number } | null = {
  value: emptyBaseline(), revision: 2,
}) {
  let row = initial && { id: 1, ...structuredClone(initial) };
  let authCalls = 0;
  let failFinalAck = false;
  let failReservationAck = false;
  const authUsers: Record<string, unknown>[] = [];
  let authResult: ((metadata: Record<string, unknown>, email: string) => Promise<unknown>) | undefined;
  let afterGetUser: (() => void) | undefined;
  const auth = vi.fn(async (input: { email: string; app_metadata: Record<string, unknown> }) => {
    authCalls++;
    const result = authResult
      ? await authResult(input.app_metadata, input.email)
      : { data: { user: { id: randomUUID(), email: input.email, email_confirmed_at: new Date().toISOString(), app_metadata: input.app_metadata } }, error: null };
    const user = (result as { data?: { user?: Record<string, unknown> } } | null)?.data?.user;
    if (user && !authUsers.some(saved => saved.id === user.id)) authUsers.push(structuredClone(user));
    return result;
  });
  const listUsers = vi.fn(async ({ page = 1, perPage = 100 }: { page?: number; perPage?: number } = {}) => ({
    data: { users: structuredClone(authUsers.slice((page - 1) * perPage, page * perPage)) }, error: null,
  }));
  const getUserById = vi.fn(async (id: string) => {
    const user = authUsers.find(saved => saved.id === id);
    afterGetUser?.();
    return user ? { data: { user: structuredClone(user) }, error: null } : { data: { user: null }, error: { message: "not found" } };
  });
  const updateUserById = vi.fn(async (id: string, changes: { app_metadata?: Record<string, unknown> }) => {
    const user = authUsers.find(saved => saved.id === id);
    if (!user) return { data: { user: null }, error: { message: "not found" } };
    Object.assign(user, changes);
    return { data: { user: structuredClone(user) }, error: null };
  });
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: row ? structuredClone(row) : null, error: null }),
    single: async () => ({ data: row ? structuredClone(row) : null, error: null }),
    insert: async (record: { id: number; value: Record<string, unknown>; revision: number }) => {
      if (row) return { error: { message: "duplicate" } };
      row = structuredClone(record);
      return { error: null };
    },
  };
  const rpc = vi.fn(async (_name: string, args: { expected_revision: number; next_value: Record<string, unknown> }) => {
    if (!row || row.revision !== args.expected_revision) return { data: false, error: null };
    row.value = structuredClone(args.next_value);
    row.revision++;
    const phase = (row.value.ownerBootstrap as { phase?: string } | undefined)?.phase;
    if (phase === "reserved" && failReservationAck) {
      failReservationAck = false;
      throw new Error("fictional lost reservation response");
    }
    if (phase === "completed" && failFinalAck) {
      failFinalAck = false;
      throw new Error("fictional lost final response");
    }
    return { data: true, error: null };
  });
  const client = {
    from: () => query,
    rpc,
    auth: { admin: { createUser: auth, listUsers, getUserById, updateUserById } },
  } as unknown as SupabaseClient;
  return {
    client, auth, rpc, listUsers, getUserById, updateUserById,
    row: () => structuredClone(row),
    authCalls: () => authCalls,
    failFinalAcknowledgement: () => { failFinalAck = true; },
    failReservationAcknowledgement: () => { failReservationAck = true; },
    setAuthResult: (fn: typeof authResult) => { authResult = fn; },
    rememberAuthUser: (user: Record<string, unknown>) => { authUsers.push(structuredClone(user)); },
    setValue: (value: Record<string, unknown>) => { if (row) { row.value = structuredClone(value); row.revision++; } },
    afterGetUser: (callback: () => void) => { afterGetUser = callback; },
  };
}

const credentials = () => ({ username: "Fictional-owner", email: "owner@example.invalid", password: "fictional-password-for-tests-123" });

it("initializes the pinned clean production catalog and enforces a first password change", async () => {
  const db = backend();
  await initialize(db.client, credentials(), productionProject, { initializeEmptyProduction: true });
  const row = db.row()!;
  const value = row.value as { stagingProject: string; config: { products: Array<{ active: boolean; inquiries?: boolean; packs: unknown[]; quantities: number[]; sides: number[]; pricing: { method: string; markupPct?: number }; overheadPct: number; priceBreaks: unknown[] }>; papers: unknown[]; sizes: unknown[]; machines: unknown[]; finishing: unknown[]; shipping: Array<{enabled: boolean}>; settings: { pricesVerified: boolean; transferEnabled: boolean; quoteRequestsEnabled: boolean; minimumOrder: string; minJobPrice: string } }; staff: Array<{ id: string; role: string; username?: string }>; orders: unknown[]; quotations: unknown[]; ownerBootstrap: { phase: string; userId: string; id: string; username: string } };
  expect(value.stagingProject).toBe(productionProject);
  expect(value.config.products).toHaveLength(147);
  expect(value.config.products.filter(product => product.active)).toHaveLength(0);
  expect(value.config.products.filter(product => !product.active && product.inquiries)).toHaveLength(147);
  expect(value.config.products.every(product => product.packs.length === 0 && product.quantities.length === 1 &&
    product.quantities[0] === 1 && product.sides.length === 1 && product.sides[0] === 1 &&
    product.pricing.method === "markup" && product.pricing.markupPct === 0 &&
    product.overheadPct === 0 && product.priceBreaks.length === 0)).toBe(true);
  expect(value.config).toMatchObject({ sizes: [], machines: [], shipping: [{ enabled: false }] });
  expect(value.config.papers).toHaveLength(137);
  expect(value.config.finishing).toHaveLength(53);
  expect(value.config.settings).toMatchObject({ pricesVerified: false, transferEnabled: false, quoteRequestsEnabled: false, minimumOrder: "0", minJobPrice: "0" });
  expect(value.orders).toEqual([]);
  expect(value.quotations).toEqual([]);
  expect(value.staff).toHaveLength(1);
  expect(value.staff[0]).toMatchObject({ id: value.ownerBootstrap.userId, role: "owner", username: "fictional-owner" });
  expect(value.ownerBootstrap.phase).toBe("completed");
  expect(value.ownerBootstrap.username).toBe("fictional-owner");
  expect(row.value.ownerReady).toBe(false);
  expect(value.config.settings.quoteRequestsEnabled).toBe(false);
  const authRequest = db.auth.mock.calls[0][0];
  expect(authRequest.app_metadata).toMatchObject({ must_change_password: true, owner_bootstrap_id: value.ownerBootstrap.id });
  expect(authRequest.app_metadata.credential_version).toMatch(/^[a-f0-9]{64}$/);
  expect(JSON.stringify(row)).not.toContain(credentials().password);
});

it.each(["id", "startedAt", "phase"] as const)("does not clear a password lock after the captured %s changes during recovery", async changedField => {
  const ownerId = randomUUID();
  const older = { id: randomUUID(), userId: ownerId, credentialVersion: "a".repeat(64), startedAt: new Date().toISOString(), phase: "updating" as const };
  const initial = cleanProductionState();
  initial.staff = [{ id: ownerId, username: "fictional-owner", name: "Fictional owner", role: "owner", active: true, permissions: [] }];
  initial.ownerReady = true;
  initial.authChanges = [older];
  const db = backend({ value: initial as unknown as Record<string, unknown>, revision: 2 });
  db.rememberAuthUser({ id: ownerId, email: "owner@example.invalid", email_confirmed_at: new Date().toISOString(), app_metadata: {
    credential_version: "c".repeat(64), must_change_password: false, password_change_id: older.id,
  } });
  db.afterGetUser(() => {
    const newerState = structuredClone(db.row()!.value);
    newerState.authChanges = [{
      ...older,
      ...(changedField === "id" ? { id: randomUUID() } : {}),
      ...(changedField === "startedAt" ? { startedAt: new Date(Date.now() + 1).toISOString() } : {}),
      ...(changedField === "phase" ? { phase: "reserved" as const } : {}),
    }];
    db.setValue(newerState);
  });
  await expect(reconcilePasswordChange(db.client, productionProject, older)).rejects.toThrow(setupRecoveryMessage);
  expect(db.row()!.value.authChanges).toHaveLength(1);
  expect(db.rpc).not.toHaveBeenCalled();
  const saved = (db.row()!.value.authChanges as Array<{ id: string; startedAt: string; phase: string }>)[0];
  if (changedField === "id") expect(saved.id).not.toBe(older.id);
  if (changedField === "startedAt") expect(saved.startedAt).not.toBe(older.startedAt);
  if (changedField === "phase") expect(saved.phase).toBe("reserved");
});

it("preserves existing operating history and unrelated fields when adding an owner", async () => {
  const value = {
    ...emptyBaseline(),
    config: (await import("../src/lib/production-initialization")).cleanProductionState().config,
    retainedOperationalMarker: { note: "fictional retained data" },
    audit: [{ id: randomUUID(), date: new Date().toISOString(), actor: "staff", action: "fictional.previous", details: "keep this event" }],
  };
  const db = backend({ value, revision: 8 });
  await initialize(db.client, credentials(), productionProject);
  const saved = db.row()!.value as typeof value & { audit: Array<{ action: string }>; staff: unknown[] };
  expect(saved.retainedOperationalMarker).toEqual(value.retainedOperationalMarker);
  expect(saved.audit.filter(event => event.action === "fictional.previous")).toEqual(value.audit);
  expect(saved.staff).toHaveLength(1);
});

it("initializes a placeholder with retained fields without replacing its records", async () => {
  // An unknown retained field denies the empty-baseline shortcut, but the
  // partial config is normalized over safe defaults and the field survives.
  const value = { ...emptyBaseline(), config: { ...emptyBaseline().config }, secretShopField: "fictional retained value" };
  const db = backend({ value, revision: 2 });
  await initialize(db.client, credentials(), productionProject, { initializeEmptyProduction: true });
  const saved = db.row()!.value as {
    secretShopField: string;
    config: { products: unknown[] };
    staff: Array<{ role: string }>;
  };
  expect(saved.secretShopField).toBe("fictional retained value");
  expect(saved.config.products.length).toBeGreaterThan(0);
  expect(saved.staff.filter(person => person.role === "owner")).toHaveLength(1);
});

it("does not reserve the shop or create a second owner when Auth already has an unmarked identity", async () => {
  const db = backend();
  db.rememberAuthUser({ id: randomUUID(), email: "existing@example.invalid", email_confirmed_at: new Date().toISOString(), app_metadata: {} });
  await expect(initialize(db.client, credentials(), productionProject, { initializeEmptyProduction: true })).rejects.toThrow(setupRecoveryMessage);
  expect(db.authCalls()).toBe(0);
  expect(db.row()?.value.ownerBootstrap).toBeUndefined();
  expect(db.rpc).not.toHaveBeenCalled();
});

it("does not finalize an Auth identity that is not confirmed", async () => {
  const db = backend();
  db.setAuthResult(async (metadata, email) => ({ data: { user: { id: randomUUID(), email, app_metadata: metadata } }, error: null }));
  await expect(initialize(db.client, credentials(), productionProject, { initializeEmptyProduction: true })).rejects.toThrow(setupRecoveryMessage);
  expect((db.row()?.value.ownerBootstrap as { phase: string }).phase).toBe("reserved");
  expect((db.row()?.value.staff as unknown[])).toHaveLength(0);
  expect(db.authCalls()).toBe(1);
});

it("refuses a different project before reserving or creating an Auth user", async () => {
  const db = backend();
  await expect(initialize(db.client, credentials(), "hqaifsdftuchvtqsjyzf")).rejects.toThrow(setupRecoveryMessage);
  expect(db.authCalls()).toBe(0);
  expect(db.row()?.value.ownerBootstrap).toBeUndefined();
});

it("persists a reservation before an ambiguous Auth failure and refuses an unsafe retry", async () => {
  const db = backend();
  db.setAuthResult(async () => { throw new Error("fictional interrupted Auth response"); });
  await expect(initialize(db.client, credentials(), productionProject, { initializeEmptyProduction: true })).rejects.toThrow(setupRecoveryMessage);
  expect((db.row()?.value.ownerBootstrap as { phase: string }).phase).toBe("reserved");
  await expect(initialize(db.client, credentials(), productionProject, { initializeEmptyProduction: true })).rejects.toThrow(setupRecoveryMessage);
  expect(db.authCalls()).toBe(1);
});

it("reconciles a committed Auth user after its create response is lost without creating another user", async () => {
  const db = backend();
  db.setAuthResult(async (metadata, email) => {
    db.rememberAuthUser({
      id: randomUUID(), email, email_confirmed_at: new Date().toISOString(), app_metadata: metadata,
    });
    throw new Error("fictional response lost after Auth committed");
  });
  await expect(initialize(db.client, credentials(), productionProject, { initializeEmptyProduction: true })).rejects.toThrow(setupRecoveryMessage);
  const { reconcileOwnerBootstrap } = await import("../src/lib/setup");
  await Promise.all([
    reconcileOwnerBootstrap(db.client, productionProject),
    reconcileOwnerBootstrap(db.client, productionProject),
  ]);
  expect((db.row()?.value.ownerBootstrap as { phase: string }).phase).toBe("completed");
  expect("emailHash" in (db.row()?.value.ownerBootstrap as Record<string, unknown>)).toBe(false);
  expect((db.row()?.value.staff as Array<{ id: string; username: string }>)[0].username).toBe("fictional-owner");
  expect((db.row()?.value.staff as Array<{ role: string }>).filter(person => person.role === "owner")).toHaveLength(1);
  expect((db.row()?.value.audit as Array<{ action: string }>).filter(event => event.action === "shop.owner.reconciled")).toHaveLength(1);
  expect(db.authCalls()).toBe(1);
  expect(db.listUsers).toHaveBeenCalled();
  const { needsSetup } = await import("../src/lib/setup");
  await expect(needsSetup(db.client, productionProject)).resolves.toBe("ready");
  expect(db.getUserById).toHaveBeenCalled();
});

it("does not create an Auth user when the reservation acknowledgement is lost", async () => {
  const db = backend();
  db.failReservationAcknowledgement();
  await expect(initialize(db.client, credentials(), productionProject, { initializeEmptyProduction: true })).rejects.toThrow(setupRecoveryMessage);
  expect(db.authCalls()).toBe(0);
  expect((db.row()?.value.ownerBootstrap as { phase: string }).phase).toBe("reserved");
});

it("accepts exact readback when the final CAS response is lost", async () => {
  const db = backend();
  db.failFinalAcknowledgement();
  await initialize(db.client, credentials(), productionProject, { initializeEmptyProduction: true });
  expect((db.row()?.value.ownerBootstrap as { phase: string }).phase).toBe("completed");
  expect(db.authCalls()).toBe(1);
});

it("uses one cross-request reservation while the Auth request is in flight", async () => {
  const db = backend();
  let release!: () => void;
  let started!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const entered = new Promise<void>(resolve => { started = resolve; });
  db.setAuthResult(async (metadata, email) => {
    started();
    await waiting;
    return { data: { user: { id: randomUUID(), email, email_confirmed_at: new Date().toISOString(), app_metadata: metadata } }, error: null };
  });
  const first = initialize(db.client, credentials(), productionProject, { initializeEmptyProduction: true });
  await entered;
  await expect(initialize(db.client, { ...credentials(), email: "other@example.invalid" }, productionProject, { initializeEmptyProduction: true })).rejects.toThrow(setupRecoveryMessage);
  release();
  await first;
  expect(db.authCalls()).toBe(1);
});

function passwordRecoveryState(phase: "reserved" | "updating", userId: string, operationId: string, version: string) {
  const state = cleanProductionState();
  state.staff = [{ id: userId, name: "Fictional owner", username: "fictional-owner", role: "owner", permissions: [], active: true }];
  state.ownerReady = false;
  state.authChanges = [{ id: operationId, userId, credentialVersion: version, startedAt: new Date().toISOString(), phase }];
  return state;
}

it("reconciles only the committed password operation and clears its owner hold", async () => {
  const userId = randomUUID(), operationId = randomUUID(), oldVersion = "1".repeat(64), newVersion = "2".repeat(64);
  const value = passwordRecoveryState("updating", userId, operationId, oldVersion);
  const db = backend({ value: value as unknown as Record<string, unknown>, revision: 8 });
  db.rememberAuthUser({ id: userId, email: "owner@example.invalid", email_confirmed_at: new Date().toISOString(),
    app_metadata: { must_change_password: false, credential_version: newVersion, password_change_id: operationId } });
  const { reconcilePasswordChange } = await import("../src/lib/setup");
  await reconcilePasswordChange(db.client, productionProject, value.authChanges![0]);
  const saved = db.row()!.value as { authChanges: unknown[]; ownerReady: boolean; audit: Array<{ action: string }> };
  expect(saved.authChanges).toEqual([]);
  expect(saved.ownerReady).toBe(true);
  expect(saved.audit.at(-1)?.action).toBe("auth.password-change.reconciled");
  expect(db.updateUserById).not.toHaveBeenCalled();
});

it("keeps an updating password lock when Auth does not prove the same operation", async () => {
  const userId = randomUUID(), operationId = randomUUID(), oldVersion = "3".repeat(64);
  const value = passwordRecoveryState("updating", userId, operationId, oldVersion);
  const db = backend({ value: value as unknown as Record<string, unknown>, revision: 8 });
  db.rememberAuthUser({ id: userId, email: "owner@example.invalid", email_confirmed_at: new Date().toISOString(),
    app_metadata: { must_change_password: false, credential_version: "4".repeat(64), password_change_id: "different-operation" } });
  const { reconcilePasswordChange } = await import("../src/lib/setup");
  await expect(reconcilePasswordChange(db.client, productionProject, value.authChanges![0])).rejects.toThrow(setupRecoveryMessage);
  expect((db.row()!.value.authChanges as unknown[])).toHaveLength(1);
  expect(db.rpc).not.toHaveBeenCalled();
});

it("clears a reserved password lock only when Auth still has the original credential generation", async () => {
  const userId = randomUUID(), operationId = randomUUID(), version = "5".repeat(64);
  const value = passwordRecoveryState("reserved", userId, operationId, version);
  const db = backend({ value: value as unknown as Record<string, unknown>, revision: 8 });
  db.rememberAuthUser({ id: userId, email: "owner@example.invalid", email_confirmed_at: new Date().toISOString(),
    app_metadata: { must_change_password: true, credential_version: version } });
  const { reconcilePasswordChange } = await import("../src/lib/setup");
  await reconcilePasswordChange(db.client, productionProject, value.authChanges![0]);
  const saved = db.row()!.value as { authChanges: unknown[]; ownerReady: boolean };
  expect(saved.authChanges).toEqual([]);
  expect(saved.ownerReady).toBe(false);
  expect(db.updateUserById).not.toHaveBeenCalled();
});

it("offers owner setup for a baseline with extra empty keys and initializes it", async () => {
  const value = {
    ...emptyBaseline(),
    quotations: [], media: [], authChanges: [], ownerReady: false,
    config: {
      categories: [], finishing: [], machines: [], papers: [], products: [], sizes: [],
      shipping: [], discounts: [], settings: {},
    },
  };
  const db = backend({ value, revision: 3 });
  const { needsSetup } = await import("../src/lib/setup");
  await expect(needsSetup(db.client)).resolves.toBe("new");
  await initialize(db.client, credentials(), productionProject, { initializeEmptyProduction: true });
  const saved = db.row()!.value as {
    config: { products: unknown[]; settings: { whatsapp: string; quoteRequestsEnabled: boolean } };
    staff: Array<{ role: string }>; orders: unknown[];
  };
  expect(saved.config.products).toHaveLength(147);
  expect(saved.config.settings.whatsapp).toBe("201515775759");
  expect(saved.config.settings.quoteRequestsEnabled).toBe(false);
  expect(saved.staff.filter(person => person.role === "owner")).toHaveLength(1);
  expect(saved.orders).toEqual([]);
});

it("offers owner setup for a partial config with real settings, preserving them", async () => {
  const value = {
    stagingProject: productionProject,
    config: {
      categories: [], finishing: [], machines: [], papers: [], products: [], sizes: [],
      settings: { shopName: "مطبعة تجريبية", whatsapp: "201515775759" },
    },
    staff: [], orders: [], uploads: [], audit: [], priceHistory: [], quotations: [],
  };
  const db = backend({ value, revision: 4 });
  const { needsSetup } = await import("../src/lib/setup");
  await expect(needsSetup(db.client)).resolves.toBe("new");
  await initialize(db.client, credentials(), productionProject, { initializeEmptyProduction: true });
  const saved = db.row()!.value as {
    config: { products: unknown[]; settings: { shopName: string; whatsapp: string } };
  };
  expect(saved.config.settings.shopName).toBe("مطبعة تجريبية");
  expect(saved.config.settings.whatsapp).toBe("201515775759");
  expect(saved.config.products.length).toBeGreaterThan(0);
});

it("opens the dashboard after a product picture was uploaded, and even when one is damaged", async () => {
  const data = Buffer.from("fictional picture").toString("base64");
  const id = seoMediaId("printing-business-cards", "main", mediaHash("catalog", data));
  const value = {
    ...cleanProductionState(),
    staff: [{ id: randomUUID(), name: "Test Owner", role: "owner", active: true, permissions: [] }],
    media: [{ id, scope: "catalog", data }],
  };
  const { needsSetup } = await import("../src/lib/setup");
  await expect(needsSetup(backend({ value, revision: 3 }).client)).resolves.toBe("ready");
  value.media[0].data = "ZGFtYWdlZA==";
  await expect(needsSetup(backend({ value, revision: 3 }).client)).resolves.toBe("ready");
});
