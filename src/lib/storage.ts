import "server-only";
import { createClient } from "@supabase/supabase-js";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { demoConfig } from "./seed";
import { importedConfig } from "./catalog-import";
import type { Quotation } from "./quotations";
import { configSchema } from "./schema";
import type { ShopConfig, Staff, OrderStatus } from "./schema";
import type { priceLine } from "./pricing";

export type PricedLine = ReturnType<typeof priceLine>;
export interface Order {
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
  shippingName: string;
  discount: string;
  total: string;
  payment: "cod" | "transfer" | "paymob";
  providerOrder?: number;
  transactionId?: number;
  paymentStarted?: boolean;
  paymentReversed?: boolean;
  receiptId?: string;
  paymentVerified: boolean;
  proof?: {
    id: string;
    sentAt: string;
    approvedAt?: string;
    feedback?: string;
  };
  salesAgent?: string;
  status: OrderStatus;
  createdAt: string;
  history: { status: OrderStatus; date: string }[];
}
export interface Upload {
  id: string;
  sessionHash: string;
  name: string;
  size: number;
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
export interface State {
  quotations?: Quotation[];
  config: ShopConfig;
  staff: Staff[];
  orders: Order[];
  uploads: Upload[];
  audit: Audit[];
  priceHistory: {
    id: string;
    date: string;
    actor: string;
    before: ShopConfig;
    after: ShopConfig;
  }[];
}
export const isDemo = () =>
  process.env.NODE_ENV !== "production" && process.env.MATBA3TY_DEMO === "true";
export function supabase() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("راجع البيانات وحاول تاني.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
function withSamples(config: ShopConfig) {
  if (
    config.products.some((p) => p.id === "printing-stickers") ||
    config.categories.some((c) => c.id === "office-printing-stationary")
  )
    return config;
  const imported = importedConfig();
  config.categories.push(
    ...imported.categories.filter(
      (c) => !config.categories.some((existing) => existing.id === c.id),
    ),
  );
  config.products.push(
    ...imported.products.filter(
      (item) =>
        !["printing-business-cards", "printing-flyers"].includes(item.id) &&
        !config.products.some((p) => p.id === item.id || p.slug === item.slug),
    ),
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
const dataPath = path.join(
  process.cwd(),
  ".data",
  run && /^\d+$/.test(run) ? `test-${run}.json` : "development.json",
);
async function loadVersioned(): Promise<{ value: State; revision: number }> {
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
  return { value: data.value as State, revision: data.revision as number };
}
export async function readState() {
  const state = (await loadVersioned()).value;
  state.config = configSchema.parse(state.config);
  return state;
}
let pending: Promise<unknown> = Promise.resolve();
export function mutate<T>(
  operation: (state: State) => T | Promise<T>,
): Promise<T> {
  const next = pending
    .catch(() => undefined)
    .then(async () => {
      for (let attempt = 0; attempt < 5; attempt++) {
        const current = await loadVersioned();
        current.value.config = configSchema.parse(current.value.config);
        const result = await operation(current.value);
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
          await rename(temporary, dataPath);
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
    });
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
