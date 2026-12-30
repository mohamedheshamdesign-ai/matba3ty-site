import "server-only";
import { createClient } from "@supabase/supabase-js";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { demoConfig } from "./seed";
import { isStaging, type DemoOutcome } from "./staging";
import { hasPreviewAccess, stagingConfig } from "./staging-server";
import { isPrelaunch } from "./prelaunch";
import { prelaunchConfig } from "./prelaunch-server";
import { validHostedMode } from "./deployment-policy";
import { compactHistory } from "./price-history";
import { importedConfig } from "./catalog-import";
import { defaultCategories, defaultCategoryIdByProduct } from "./categories";
import {
  cleanProductionState, isEmptyProductionBaseline, normalizeStoredConfig,
} from "./production-initialization";
import type { Quotation } from "./quotations";
import type { ShopConfig, Staff, OrderStatus, LineInput } from "./schema";
import type { priceLine } from "./pricing";

export type PricedLine = ReturnType<typeof priceLine>;
export interface Order {
  prelaunch?: true;
  /** Recorded by the team on the public shop, so it is a real order. */
  open?: true;
  sourceQuote?: { number: string; version: number };
  /** The WhatsApp press this order came from. */
  leadId?: string;
  /** Designs the customer uploaded with that press. */
  designFiles?: import("./whatsapp-leads").LeadFile[];
  /** Staff typed the agreed price; the catalogue never set it. */
  typedPrice?: true;
  delivery?: import("./order-status").DeliveryWay;
  design?: import("./order-status").DesignState;
  /** What the customer agreed to pay first. Money received is in `payments`. */
  deposit?: string;
  /** Where the customer came from, as staff wrote it or the link said it. */
  cameFrom?: import("./customer-source").CustomerSource;
  /** Days of the first steps; the later ones are in `history`. */
  steps?: { lead?: string; design?: string; proof?: string };
  /** Why it went out late or was printed twice. */
  trouble?: import("./customer-source").Trouble;
  /** When staff finished each message after delivery. */
  followed?: { first?: string; again?: string };
  /** Hashes of private codes given after the first one. */
  moreTokenHashes?: string[];
  demoPayment?: DemoOutcome;
  job?: import("./job-management").Job;
  id: string;
  number: string;
  tokenHash: string;
  sessionHash: string;
  idempotencyKey: string;
  checkoutHash?: string;
  customer: { name: string; phone: string; email: string; address: string };
  lines: PricedLine[];
  subtotal: string;
  shipping: string;
  shippingId?: string;
  shippingName: string;
  discount: string;
  total: string;
  payment: "whatsapp" | "cod" | "transfer" | "paymob";
  providerOrder?: number;
  transactionId?: number;
  paymentStarted?: boolean;
  paymentReversed?: boolean;
  receiptId?: string;
  paymentVerified: boolean;
  /** Money staff wrote down as received or returned. See books.ts. */
  payments?: import("./books").Payment[];
  proof?: {
    id: string;
    sentAt: string;
    approvedAt?: string;
    feedback?: string;
  };
  salesAgent?: string;
  readonly salesAgentIdHash?: string;
  status: OrderStatus;
  createdAt: string;
  history: { status: OrderStatus; date: string }[];
}
export interface Upload {
  prelaunch?: true;
  id: string;
  sessionHash: string;
  name: string;
  size: number;
  contentHash?: string;
  mime: string;
  purpose: "design" | "receipt" | "proof";
  path: string;
  orderId?: string;
  quotationId?: string;
  createdAt: string;
}
export interface Audit {
  id: string;
  date: string;
  actor: string;
  action: string;
  details: string;
}
export type ReorderItem = LineInput & {
  key: string;
  name: string;
  options: string;
  fileName: string;
  price: string;
};
export interface ReorderOperation {
  keyHash: string;
  requestHash: string;
  sessionHash: string;
  orderId: string;
  sourceUploadIds: string[];
  uploadIds: string[];
  copies: Upload[];
  items: ReorderItem[];
  phase: "copying" | "complete";
  createdAt: string;
}
export type OwnerBootstrapState =
  | { id: string; project: string; startedAt: string; credentialVersion: string; username: string; emailHash: string; phase: "reserved" }
  | { id: string; project: string; startedAt: string; credentialVersion: string; username: string; phase: "completed"; userId: string };
export interface State {
  authChanges?: import("./auth-policy").AuthChange[];
  ownerBootstrap?: OwnerBootstrapState;
  ownerReady?: boolean;
  /** Names people here had before a rename, so their activity stays readable. */
  formerStaffNames?: string[];
  stagingProject?: string;
  homeDraft?: import("./home-content").HomeContent;
  previousHome?: import("./home-content").HomeContent;
  media?: import("./store-media").StoreMedia[];
  quotations?: Quotation[];
  whatsappLeads?: import("./whatsapp-leads").WhatsAppLead[];
  /** Phones of customers who asked for no messages. */
  noMessages?: string[];
  /** Hashed codes that open an account when its phone is lost. */
  recoveryCodes?: import("./account-security").RecoveryCodes[];
  /** Where each account signed in from lately. */
  logins?: import("./account-security").Login[];
  expenses?: import("./books").Expense[];
  materials?: import("./books").Material[];
  /** «الإعلانات والتتبّع»: public numbers and switches. Tokens never. */
  tracking?: import("./tracking/settings").TrackingSettings;
  rollRates?: import("./books").RollRate[];
  config: ShopConfig;
  staff: Staff[];
  orders: Order[];
  uploads: Upload[];
  reorderOperations?: ReorderOperation[];
  audit: Audit[];
  priceHistory: import("./price-history").PriceHistoryEntry[];
}
export const isDemo = () =>
  !isStaging() && !isPrelaunch() && process.env.MATBA3TY_DEMO === "true" &&
  (process.env.NODE_ENV !== "production" || process.env.VERCEL_ENV === "preview");
export function canAcceptRequests(state: Pick<State, "staff" | "ownerBootstrap" | "ownerReady" | "config">) {
  if (!isPrelaunch()) return true;
  const owners = state.staff.filter(person => person.role === "owner" && person.active);
  if (!state.config.settings.quoteRequestsEnabled) return false;
  // Legacy owner (created before the bootstrap flow, so no bootstrap record
  // and no ownerReady flag) counts as ready once an active owner exists.
  if (!state.ownerBootstrap) return owners.length > 0;
  if (state.ownerReady !== true) return false;
  const bootstrap = state.ownerBootstrap;
  return bootstrap?.phase === "completed" && owners.some(person => person.id === bootstrap.userId);
}
export function requireCustomerRequests(state: Pick<State, "staff" | "ownerBootstrap" | "config" | "ownerReady">) {
  if (!canAcceptRequests(state)) throw new Error("Customer requests are unavailable until owner setup is complete.");
}
export function supabase() {
  if (!validHostedMode(isStaging(), isPrelaunch())) throw new Error("Invalid hosted deployment mode");
  const preview = isStaging() ? stagingConfig() : isPrelaunch() ? prelaunchConfig() : undefined;
  const url = preview?.url ?? (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = preview?.key ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("راجع البيانات وحاول تاني.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
function withSamples(config: ShopConfig) {
  if (!Array.isArray(config?.products) || !Array.isArray(config?.categories))
    return config;
  if (
    config.products.some((p) => p.id === "printing-stickers") ||
    config.categories.some((c) => c.id === "office-printing-stationary")
  )
    return config;
  const imported = importedConfig();
  // Sample products join the real category system, not the source
  // listing's overlapping categories.
  for (const category of defaultCategories)
    if (!config.categories.some((existing) => existing.id === category.id))
      config.categories.push(structuredClone(category));
  config.products.push(
    ...imported.products
      .filter(
        (item) =>
          !["printing-business-cards", "printing-flyers"].includes(item.id) &&
          !config.products.some((p) => p.id === item.id || p.slug === item.slug),
      )
      .map((item) => ({
        ...item,
        categoryId: defaultCategoryIdByProduct[item.id] ?? item.categoryId,
        otherCategories: [],
      })),
  );
  return config;
}
function initial(): State {
  const config = withSamples(structuredClone(demoConfig));
  return {
    config,
    staff: [],
    orders: [],
    uploads: [],
    audit: [],
    priceHistory: [],
  };
}
const run = process.env.MATBA3TY_TEST_RUN;
const dataPath = process.env.VERCEL
  ? path.join("/tmp", "matba3ty-demo.json")
  : path.join(
      process.cwd(),
      ".data",
      run && /^\d+$/.test(run) ? `test-${run}.json` : "development.json",
    );
async function loadVersioned(): Promise<{ value: State; revision: number }> {
  if (isStaging() && !(await hasPreviewAccess())) throw new Error("Private preview");
  if (isDemo()) {
    try {
      const saved = JSON.parse(await readFile(dataPath, "utf8"));
      withSamples(saved.value.config);
      return saved;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT")
        return { value: initial(), revision: 0 };
      throw error;
    }
  }
  const { data, error } = await supabase()
    .from("shop_state")
    .select("value,revision")
    .eq("id", 1)
    .single();
  if (error || !data) throw new Error("راجع البيانات وحاول تاني.");
  if (data.value.stagingProject !== (isStaging() ? stagingConfig().project : isPrelaunch() ? prelaunchConfig().project : undefined))
    throw new Error("Shop environment mismatch");
  if (isStaging()) withSamples(data.value.config);
  return { value: data.value as State, revision: data.revision as number };
}
// A stored shape from an older writer must never take the shop down:
// fill missing collections and merge the config over safe defaults while
// preserving every real record (orders, staff, prices, settings).
function normalizeState(state: State): State {
  for (const key of ["staff", "orders", "uploads", "audit", "priceHistory"] as const)
    if (!Array.isArray(state[key])) state[key] = [];
  if (state.quotations !== undefined && !Array.isArray(state.quotations))
    state.quotations = [];
  if (state.whatsappLeads !== undefined && !Array.isArray(state.whatsappLeads))
    state.whatsappLeads = [];
  for (const key of ["expenses", "materials", "rollRates", "noMessages"] as const)
    if (state[key] !== undefined && !Array.isArray(state[key])) state[key] = [];
  state.config = normalizeStoredConfig(state.config);
  return state;
}

/** Imported sample products came with one long description for each price. Once
 * a product has its own choices that description contradicts them, so the demo
 * lets it go. The public shop holds none. */
function withoutOldPacks(state: State): State {
  if (isDemo()) for (const product of state.config.products)
    if (product.packs.length && product.customerChoices.length) Object.assign(product, { listed: false, packs: [] });
  return state;
}

// Short in-process read cache: every public page and API read used to pull
// the whole shop_state row from Supabase. Reads within a few seconds reuse
// one normalized snapshot (cloned per caller so nobody can mutate the cached
// copy), concurrent reads share one load, and any mutate invalidates it.
// The cache is keyed by deployment identity and never shared across
// staging/prelaunch/production; the local demo file is never cached because
// tests and tools may rewrite it outside this process.
// Each server instance has its own copy and a save clears only the copy of
// the instance that made it. So an expired copy, or any copy behind a page
// that is about to be stored, is kept only if the row still has its revision.
const READ_CACHE_MS = 5_000;
let readCache: { identity: string; expiresAt: number; revision: number; value: State } | null = null;
let readInFlight: { identity: string; promise: Promise<State> } | null = null;
function stateIdentity(): string | null {
  if (isDemo()) return null;
  if (isStaging()) return `staging:${stagingConfig().project}`;
  if (isPrelaunch()) return `prelaunch:${prelaunchConfig().project}`;
  return "production";
}
export function invalidateStateCache() {
  readCache = null;
  readInFlight = null;
}
async function loadStateFresh(): Promise<{ value: State; revision: number }> {
  const { value, revision } = await (isDemo() ? withDemoSnapshot(loadVersioned) : loadVersioned());
  const state = isPrelaunch() && isEmptyProductionBaseline(value)
    ? { ...value, ...cleanProductionState() } : value;
  return { value: withoutOldPacks(normalizeState(state)), revision };
}
/** The stored revision alone, without the whole document. Unknown on any
 * doubt: the caller then reads everything. */
async function storedRevision(): Promise<number | undefined> {
  // The private preview checks its visitor on every full read.
  if (isStaging()) return;
  try {
    const { data } = await supabase().from("shop_state").select("revision").eq("id", 1).single();
    return data?.revision as number | undefined;
  } catch { return; }
}
async function loadCurrent(identity: string): Promise<{ value: State; revision: number }> {
  const known = readCache;
  return known?.identity === identity && (await storedRevision()) === known.revision ? known : loadStateFresh();
}
export async function readState(): Promise<State> {
  const identity = stateIdentity();
  if (!identity) return (await loadStateFresh()).value;
  const now = Date.now();
  if (readCache?.identity === identity && readCache.expiresAt > now)
    return structuredClone(readCache.value);
  if (readInFlight?.identity === identity)
    return structuredClone(await readInFlight.promise);
  return loadShared(identity);
}
/** For pages that are stored after they are built: never from a copy older
 * than the last save, whichever instance made it. */
export async function readFreshState(): Promise<State> {
  const identity = stateIdentity();
  if (!identity) return (await loadStateFresh()).value;
  // A load already running may have started before the last save, so nobody
  // joins it. Everyone who arrives meanwhile shares the one after it: many
  // pages at once cost two loads, not one each.
  if (!freshRunning) return startFresh(identity);
  freshNext ??= freshRunning.catch(() => undefined).then(() => {
    freshNext = null;
    return startFresh(identity);
  });
  return structuredClone(await freshNext);
}
function startFresh(identity: string): Promise<State> {
  const mine: Promise<State> = loadShared(identity).finally(() => {
    if (freshRunning === mine) freshRunning = null;
  });
  freshRunning = mine;
  return mine;
}
let freshRunning: Promise<State> | null = null;
let freshNext: Promise<State> | null = null;
async function loadShared(identity: string): Promise<State> {
  let revision = 0;
  const promise = loadCurrent(identity).then((current) => { revision = current.revision; return current.value; });
  readInFlight = { identity, promise };
  try {
    const value = await promise;
    // A mutate may have invalidated while this load was in flight; only
    // repopulate when this load is still the current one.
    if (readInFlight?.promise === promise) {
      readCache = { identity, expiresAt: Date.now() + READ_CACHE_MS, revision, value };
      readInFlight = null;
    }
    return structuredClone(value);
  } catch (error) {
    if (readInFlight?.promise === promise) readInFlight = null;
    throw error;
  }
}
// The local demo serves media and admin routes from separate module instances.
// Share the lock, never the decoded data. A read must close its file before
// Windows can replace the snapshot, and a writer owns the entire transaction.
const demoQueue = Symbol.for(`matba3ty.demo.snapshot:${dataPath}`);
function withDemoSnapshot<T>(work: () => Promise<T>): Promise<T> {
  const host = globalThis as typeof globalThis & { [demoQueue]?: Promise<void> };
  const next = (host[demoQueue] ?? Promise.resolve()).then(work);
  host[demoQueue] = next.then(() => undefined, () => undefined);
  return next;
}
let pending: Promise<unknown> = Promise.resolve();
export function mutate<T>(
  operation: (state: State) => T | Promise<T>,
): Promise<T> {
  const commit = async () => {
    try {
      for (let attempt = 0; attempt < 5; attempt++) {
        const current = await loadVersioned();
        if (isPrelaunch() && isEmptyProductionBaseline(current.value))
          current.value = { ...current.value, ...cleanProductionState() };
        withoutOldPacks(normalizeState(current.value));
        const result = await operation(current.value);
        // Cap append-only history inside the single state document.
        current.value.priceHistory = compactHistory(current.value.priceHistory.slice(-50));
        current.value.audit = current.value.audit.slice(-500);
        if (current.value.reorderOperations) {
          const completed = current.value.reorderOperations.filter(op => op.phase === "complete");
          const keep = new Set(completed.slice(-100));
          current.value.reorderOperations = current.value.reorderOperations.filter(
            op => op.phase !== "complete" || keep.has(op));
        }
        if (isDemo()) {
          await mkdir(path.dirname(dataPath), { recursive: true });
          const temporary = `${dataPath}.${randomUUID()}.tmp`;
          await writeFile(
            temporary,
            JSON.stringify({
              value: current.value,
              revision: current.revision + 1,
            }),
            { mode: 0o600 },
          );
          // Local Windows readers may briefly hold the destination open.
          // Retry only the atomic replacement, never the business operation.
          for (let retry = 0; ; retry++) {
            try {
              await rename(temporary, dataPath);
              break;
            } catch (error) {
              const code = (error as NodeJS.ErrnoException).code;
              if (process.platform !== "win32" || retry >= 5 ||
                  !["EPERM", "EBUSY", "EACCES"].includes(code ?? "")) {
                console.error("Demo snapshot replacement failed", code, retry);
                throw error;
              }
              await delay(20 * 2 ** retry);
            }
          }
          return result;
        }
        const { data, error } = await supabase().rpc("save_shop_state", {
          expected_revision: current.revision,
          next_value: current.value,
        });
        if (error) throw new Error("راجع البيانات وحاول تاني.");
        if (data === true) return result;
      }
      throw new Error("راجع البيانات وحاول تاني.");
    } finally {
      // Success or failure, the next read must see post-mutation truth.
      // Mutations always load fresh above (never the read cache), so the
      // compare-and-swap revision can never be a stale cached one.
      invalidateStateCache();
    }
  };
  if (isDemo()) return withDemoSnapshot(commit);
  const next = pending.catch(() => undefined).then(commit);
  pending = next;
  return next;
}
export function audit(
  state: State,
  actor: string,
  action: string,
  details: string,
) {
  state.audit.push({
    id: randomUUID(),
    date: new Date().toISOString(),
    actor,
    action,
    details,
  });
}
