import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authChangeSchema } from "./auth-policy";
import { checkBackup, shopBackup } from "./backup";
import { configSchema, staffSchema, type Staff } from "./schema";
import type { State } from "./storage";
import {
  assertProductionProject, cleanProductionState, isEmptyProductionBaseline,
  normalizeStoredConfig, productionProject, setupRecoveryMessage,
} from "./production-initialization";

export const ownerInput = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]{3,32}$/),
  email: z.email(),
  password: z.string().min(12).max(100),
});

const reservationFields = {
  id: z.uuid(), project: z.literal(productionProject), startedAt: z.iso.datetime(),
  credentialVersion: z.string().regex(/^[a-f0-9]{64}$/),
  username: z.string().regex(/^[a-z0-9_-]{3,32}$/),
};
const reservationSchema = z.strictObject({ ...reservationFields, emailHash: z.string().regex(/^[a-f0-9]{64}$/), phase: z.literal("reserved") });
const completedBootstrapSchema = z.strictObject({ ...reservationFields, phase: z.literal("completed"), userId: z.uuid() });
const bootstrapSchema = z.discriminatedUnion("phase", [
  reservationSchema,
  completedBootstrapSchema,
]);
type Reservation = z.infer<typeof reservationSchema>;
type SetupState = Omit<State, "ownerBootstrap"> & Record<string, unknown> & { ownerBootstrap?: z.infer<typeof bootstrapSchema> };
const stateSchema = z.object({
  stagingProject: z.literal(productionProject), config: configSchema,
  staff: z.array(staffSchema).refine(records =>
    new Set(records.map(person => person.id)).size === records.length &&
    new Set(records.flatMap(person => person.username ? [person.username] : [])).size ===
      records.filter(person => person.username).length),
  orders: z.array(z.record(z.string(), z.unknown())),
  uploads: z.array(z.record(z.string(), z.unknown())),
  quotations: z.array(z.record(z.string(), z.unknown())).optional(),
  audit: z.array(z.object({ id: z.uuid(), date: z.iso.datetime(), actor: z.string(), action: z.string(), details: z.string() })),
  priceHistory: z.array(z.record(z.string(), z.unknown())),
  authChanges: z.array(authChangeSchema).max(1).optional(),
  ownerReady: z.boolean().optional(),
  ownerBootstrap: bootstrapSchema.optional(),
});
const rowSchema = z.object({ id: z.literal(1), value: z.record(z.string(), z.unknown()), revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER - 1) });
type Row = z.infer<typeof rowSchema>;
const recovery = () => new Error(setupRecoveryMessage);

async function readRow(client: SupabaseClient): Promise<Row | null> {
  try {
    const result = await client.from("shop_state").select("id,value,revision").eq("id", 1).maybeSingle();
    if (result.error) throw recovery();
    return result.data === null ? null : rowSchema.parse(result.data);
  } catch {
    throw recovery();
  }
}

async function authIsEmpty(client: SupabaseClient): Promise<boolean> {
  try {
    const result = await client.auth.admin.listUsers({ page: 1, perPage: 1 });
    return !result.error && Array.isArray(result.data?.users) && result.data.users.length === 0;
  } catch { return false; }
}

/** Older writers stored partial configs (missing shipping/discounts/settings).
 * Normalize only the config over safe defaults; every other field stays
 * strictly validated, and unknown retained fields are preserved. */
function readableState(value: unknown): SetupState {
  const record = (typeof value === "object" && value !== null && !Array.isArray(value))
    ? value as Record<string, unknown> : {};
  const normalized = { ...record, config: normalizeStoredConfig(record.config) };
  if (!stateSchema.safeParse(normalized).success) throw recovery();
  return normalized as SetupState;
}

/** For changing accounts: every record and attachment must also be consistent. */
function checkedState(value: unknown): SetupState {
  const state = readableState(value);
  try {
    checkBackup(shopBackup(state));
  } catch {
    throw recovery();
  }
  return state;
}

function availableState(row: Row, initializeEmptyProduction: boolean): SetupState {
  if (row.value.stagingProject !== productionProject || "ownerBootstrap" in row.value) throw recovery();
  if (isEmptyProductionBaseline(row.value)) {
    if (!initializeEmptyProduction) throw recovery();
    return cleanProductionState() as SetupState;
  }
  const state = checkedState(row.value);
  if (state.staff.some(person => person.role === "owner")) throw recovery();
  return state;
}

async function confirmedBootstrapOwner(client: SupabaseClient, state: SetupState, completed: z.infer<typeof completedBootstrapSchema>) {
  const owner = state.staff.find(person => person.id === completed.userId && person.role === "owner" && person.active);
  if (!owner || owner.username !== completed.username) return false;
  try {
    const result = await client.auth.admin.getUserById(completed.userId);
    if (result.error || !result.data.user) return false;
    const auth = z.object({
      id: z.uuid(), email: z.email(), email_confirmed_at: z.string().min(1),
      app_metadata: z.object({
        owner_bootstrap_id: z.literal(completed.id),
        credential_version: z.string().regex(/^[a-f0-9]{64}$/),
        must_change_password: z.boolean(),
      }),
    }).safeParse(result.data.user);
    return auth.success && auth.data.id === completed.userId;
  } catch { return false; }
}

/** Which screen /admin opens with. It decides about the owner account only,
 * so a broken attachment never locks the staff out of the dashboard. */
export async function needsSetup(client: SupabaseClient, project = productionProject): Promise<"new" | "reconcile" | "password-reconcile" | "blocked" | "ready"> {
  assertProductionProject(project);
  const row = await readRow(client);
  if (!row) return await authIsEmpty(client) ? "new" : "blocked";
  if (row.value.stagingProject !== productionProject) return "blocked";
  if ("ownerBootstrap" in row.value) {
    const bootstrap = bootstrapSchema.safeParse(row.value.ownerBootstrap);
    if (!bootstrap.success) return "blocked";
    if (bootstrap.data.phase === "reserved") return "reconcile";
    try {
      const state = readableState(row.value);
      if (state.authChanges?.length) return "password-reconcile";
      return await confirmedBootstrapOwner(client, state, bootstrap.data) ? "ready" : "blocked";
    } catch { return "blocked"; }
  }
  try {
    const state = isEmptyProductionBaseline(row.value) ? cleanProductionState() : readableState(row.value);
    if (state.authChanges?.length) return "password-reconcile";
    if (state.staff.some(person => person.role === "owner" && person.active)) return "ready";
    return await authIsEmpty(client) ? "new" : "blocked";
  } catch { return "blocked"; }
}

async function save(client: SupabaseClient, revision: number, value: SetupState): Promise<boolean> {
  const result = await client.rpc("save_shop_state", { expected_revision: revision, next_value: value });
  if (result.error || typeof result.data !== "boolean") throw recovery();
  return result.data;
}

async function finishOwnerBootstrap(
  client: SupabaseClient,
  operation: Reservation,
  owner: Staff,
  reconciled: boolean,
) {
  const event = {
    id: randomUUID(), date: new Date().toISOString(), actor: "bootstrap",
    action: reconciled ? "shop.owner.reconciled" : "shop.initialized",
    details: `Owner bootstrap ${operation.id}; production details require owner verification.`,
  };
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await readRow(client);
    if (completedState(row, operation, owner)) return;
    const state = reservedState(row, operation);
    if (state.staff.some(person => person.id === owner.id || person.username === owner.username)) throw recovery();
    const value: SetupState = {
      ...state,
      staff: [...state.staff, owner], audit: [...state.audit, event],
      ownerBootstrap: {
        id: operation.id, project: operation.project, startedAt: operation.startedAt,
        credentialVersion: operation.credentialVersion, username: operation.username,
        phase: "completed", userId: owner.id,
      },
      ownerReady: false,
    };
    let saved: boolean;
    try {
      saved = await save(client, row!.revision, value);
    } catch {
      if (completedState(await readRow(client), operation, owner)) return;
      throw recovery();
    }
    if (!saved) continue;
    const readback = await readRow(client);
    if (completedState(readback, operation, owner)) return;
    if (readback?.revision === row!.revision + 1) throw recovery();
    throw recovery();
  }
  throw recovery();
}

export async function reconcilePasswordChange(
  client: SupabaseClient,
  project: string,
  expectedOperation: z.infer<typeof authChangeSchema>,
) {
  assertProductionProject(project);
  const row = await readRow(client);
  if (!row) throw recovery();
  const state = checkedState(row.value);
  const operation = state.authChanges?.[0];
  if (!operation) {
    if (state.authChanges?.length) throw recovery();
    return;
  }
  if (!samePasswordOperation(operation, expectedOperation)) throw recovery();
  const person = state.staff.find(staff => staff.id === operation.userId && staff.active);
  if (!person) throw recovery();

  const getUser = async () => {
    try {
      const result = await client.auth.admin.getUserById(operation.userId);
      if (result.error || !result.data.user) throw recovery();
      const parsed = z.object({
        id: z.uuid(), email: z.email(), email_confirmed_at: z.string().min(1),
        app_metadata: z.object({
          credential_version: z.string().regex(/^[a-f0-9]{64}$/).optional(),
          must_change_password: z.boolean().optional(),
          password_change_id: z.string().optional(),
          password_recovery_id: z.string().optional(),
        }).passthrough(),
      }).safeParse(result.data.user);
      if (!parsed.success || parsed.data.id !== operation.userId) throw recovery();
      return parsed.data;
    } catch { throw recovery(); }
  };
  const matchesCommittedChange = (user: Awaited<ReturnType<typeof getUser>>) =>
    user.app_metadata.password_change_id === operation.id &&
    user.app_metadata.must_change_password === false &&
    /^[a-f0-9]{64}$/.test(user.app_metadata.credential_version ?? "") &&
    user.app_metadata.credential_version !== operation.credentialVersion;
  const user = await getUser();
  const originalGeneration = (user.app_metadata.credential_version ?? null) === operation.credentialVersion;
  if (operation.phase === "reserved" && originalGeneration) {
    await finishPasswordChange(client, operation, false);
    return;
  }
  if (operation.phase === "updating" && matchesCommittedChange(user)) {
    await finishPasswordChange(client, operation, user.app_metadata.must_change_password === false);
    return;
  }
  // An updating operation without its committed Auth marker may still be in
  // flight. No password proof or elapsed timeout can safely release that hold.
  throw recovery();
}

async function finishPasswordChange(client: SupabaseClient, operation: z.infer<typeof authChangeSchema>, ownerReady: boolean) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await readRow(client);
    if (!row) throw recovery();
    const state = checkedState(row.value);
    const pending = state.authChanges?.[0];
    if (!pending) return;
    if (!samePasswordOperation(pending, operation)) throw recovery();
    state.authChanges = state.authChanges!.filter(change => change.id !== operation.id);
    const person = state.staff.find(staff => staff.id === operation.userId && staff.role === "owner" && staff.active);
    if (ownerReady && person) state.ownerReady = true;
    state.audit.push({ id: randomUUID(), date: new Date().toISOString(), actor: "bootstrap",
      action: "auth.password-change.reconciled", details: `Password change recovery ${operation.id}.` });
    if (await save(client, row.revision, state)) return;
  }
  throw recovery();
}

function samePasswordOperation(
  left: z.infer<typeof authChangeSchema>,
  right: z.infer<typeof authChangeSchema>,
) {
  return left.id === right.id && left.userId === right.userId &&
    left.credentialVersion === right.credentialVersion && left.startedAt === right.startedAt &&
    left.phase === right.phase;
}

function sameReservation(value: unknown, operation: Reservation): boolean {
  const parsed = reservationSchema.safeParse(value);
  return parsed.success && Object.entries(operation).every(([key, entry]) =>
    parsed.data[key as keyof Reservation] === entry);
}

function reservedState(row: Row | null, operation: Reservation): SetupState {
  if (!row) throw recovery();
  const state = checkedState(row.value);
  if (!sameReservation(state.ownerBootstrap, operation) || state.staff.some(person => person.role === "owner"))
    throw recovery();
  return state;
}

function completedState(row: Row | null, operation: Reservation, owner: Staff): boolean {
  if (!row) return false;
  try {
    const state = checkedState(row.value);
    const saved = state.ownerBootstrap;
    return saved?.phase === "completed" && saved.userId === owner.id &&
      Object.entries(operation).every(([key, entry]) => key === "phase" || key === "emailHash" || saved[key as keyof typeof saved] === entry) &&
      state.staff.filter(person => person.role === "owner").length === 1 &&
      state.staff.some(person => person.id === owner.id && person.role === "owner" && person.active &&
        person.name === owner.name && person.username === owner.username && person.permissions.length === 0);
  } catch {
    return false;
  }
}

export async function initialize(
  client: SupabaseClient,
  raw: unknown,
  project: string = "",
  options: { initializeEmptyProduction?: true } = {},
) {
  assertProductionProject(project);
  const input = ownerInput.parse(raw);
  // Never create a second Auth identity or attach an unmarked existing identity
  // to the shop. An occupied Auth project needs manual operator reconciliation.
  if (!await authIsEmpty(client)) throw recovery();
  const operation: Reservation = {
    id: randomUUID(), project: productionProject, startedAt: new Date().toISOString(),
    credentialVersion: randomBytes(32).toString("hex"), username: input.username,
    emailHash: createHash("sha256").update(input.email.toLowerCase()).digest("hex"), phase: "reserved",
  };
  let reserved = false;
  // Insert/CAS is the only acquisition authority, including across server instances.
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await readRow(client);
    const state = row ? availableState(row, options.initializeEmptyProduction === true) : cleanProductionState() as SetupState;
    if (state.staff.some(person => person.username === input.username)) throw recovery();
    const value = { ...state, ownerBootstrap: operation };
    try {
      if (row) reserved = await save(client, row.revision, value);
      else {
        const result = await client.from("shop_state").insert({ id: 1, value, revision: 1 });
        if (result.error) throw recovery();
        reserved = true;
      }
    } catch {
      // A lost reservation acknowledgement never authorizes an Auth request.
      throw recovery();
    }
    if (reserved) break;
  }
  if (!reserved) throw recovery();
  reservedState(await readRow(client), operation);

  // Never retry this external write or delete the user after an ambiguous result.
  let owner: Staff;
  try {
    const created = await client.auth.admin.createUser({
      email: input.email, password: input.password, email_confirm: true,
      app_metadata: {
        must_change_password: true, credential_version: operation.credentialVersion,
        owner_bootstrap_id: operation.id,
      },
    });
    const user = z.object({
      id: z.uuid(), email: z.email(), email_confirmed_at: z.string().min(1),
      app_metadata: z.object({
        must_change_password: z.literal(true),
        credential_version: z.literal(operation.credentialVersion),
        owner_bootstrap_id: z.literal(operation.id),
      }),
    }).safeParse(created.data?.user);
    if (created.error || !user.success || user.data.email.toLowerCase() !== input.email.toLowerCase()) throw recovery();
    owner = { id: user.data.id, name: input.username, username: input.username, role: "owner", permissions: [], active: true };
  } catch {
    throw recovery();
  }

  await finishOwnerBootstrap(client, operation, owner, false);
}

export async function reconcileOwnerBootstrap(client: SupabaseClient, project: string) {
  assertProductionProject(project);
  const row = await readRow(client);
  if (!row) throw recovery();
  const state = checkedState(row.value);
  const saved = bootstrapSchema.safeParse(state.ownerBootstrap);
  const completed = saved.success && saved.data.phase === "completed" ? saved.data : undefined;
  if (completed && "userId" in completed) {
    if (await confirmedBootstrapOwner(client, state, completed)) return;
    throw recovery();
  }
  const reserved = reservationSchema.safeParse(state.ownerBootstrap);
  if (!reserved.success || state.staff.some(person => person.role === "owner")) throw recovery();
  reservedState(row, reserved.data);

  const matchingUsers: unknown[] = [];
  try {
    for (let page = 1; page <= 1000; page++) {
      const result = await client.auth.admin.listUsers({ page, perPage: 100 });
      if (result.error || !result.data?.users) throw recovery();
      const users = result.data.users;
      matchingUsers.push(...users.filter(user => user.app_metadata.owner_bootstrap_id === reserved.data.id));
      if (matchingUsers.length > 1) throw recovery();
      if (users.length < 100) break;
      if (page === 1000) throw recovery();
    }
  } catch {
    throw recovery();
  }
  const user = z.object({
    id: z.uuid(), email: z.email(), email_confirmed_at: z.string().min(1),
    app_metadata: z.object({
      must_change_password: z.literal(true),
      credential_version: z.literal(reserved.data.credentialVersion),
      owner_bootstrap_id: z.literal(reserved.data.id),
    }),
  }).safeParse(matchingUsers[0]);
  if (!user.success || createHash("sha256").update(user.data.email.toLowerCase()).digest("hex") !== reserved.data.emailHash)
    throw recovery();
  const owner: Staff = {
    id: user.data.id, name: reserved.data.username, username: reserved.data.username,
    role: "owner", permissions: [], active: true,
  };
  await finishOwnerBootstrap(client, reserved.data, owner, true);
}
