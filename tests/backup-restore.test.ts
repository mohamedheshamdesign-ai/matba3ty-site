import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "../src/app/api/v1/admin/backup/route";
import { checkBackup, shopBackup } from "../src/lib/backup";
import { createOrder } from "../src/lib/orders";
import { calculateOrder } from "../src/lib/orders";
import { requestQuote } from "../src/lib/quotations";
import { demoConfig } from "../src/lib/seed";
import * as security from "../src/lib/security";
import * as storage from "../src/lib/storage";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

async function fixture() {
  const sessionHash = security.digest("fictional buyer");
  const state: storage.State = {
    config: structuredClone(demoConfig),
    orders: [],
    audit: [],
    priceHistory: [],
    staff: [
      {
        id: randomUUID(),
        name: "Test Owner",
        role: "owner",
        active: true,
        permissions: [],
      },
    ],
    uploads: [1, 2].map(() => ({
      id: randomUUID(),
      sessionHash,
      path: randomUUID(),
      name: "test.pdf",
      mime: "application/pdf",
      size: 16,
      purpose: "design",
      createdAt: new Date().toISOString(),
    })),
  };
  vi.stubEnv("MATBA3TY_DEMO", "true");
  vi.spyOn(storage, "mutate").mockImplementation(async (operation) =>
    operation(state),
  );
  vi.spyOn(security, "staff").mockResolvedValue(state.staff[0]);
  const customer = {
    name: "Fake Buyer",
    address: "Fictional street 123",
    email: "",
    phone: "01000000000",
  };
  const order = {
    lines: [
      {
        productId: "business-cards",
        sizeId: "card",
        paperId: "coated-350",
        quantity: 250,
        sides: 2,
        finishingIds: [],
        uploadId: state.uploads[0].id,
      },
    ],
    customer,
    payment: "cod",
    shippingId: "cairo",
    idempotencyKey: randomUUID(),
  };
  await createOrder(
    {
      ...order,
      expectedTotal: calculateOrder(state, order, sessionHash).total,
    },
    sessionHash,
  );
  requestQuote(
    state,
    {
      key: randomUUID(),
      ...customer,
      destination: "Test town",
      items: [
        {
          product: "",
          quantity: 10,
          notes: "Test job",
          files: [state.uploads[1].id],
        },
      ],
    },
    sessionHash,
  );
  return state;
}

it("restores the dashboard export in a fresh database and preserves the full shop document", async () => {
  const original = await fixture();
  const response = await GET();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const exported = await response.json();
  expect(checkBackup(exported)).toEqual({
    checksum: "matched",
    orders: 1,
    quotations: 1,
    uploads: 2,
    distinctObjects: 2,
  });
  expect(original.audit.at(-1)?.action).toBe("backup.exported");
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema storage;
      create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);`);
    await db.exec(
      await readFile("supabase/migrations/202612140001_shop.sql", "utf8"),
    );
    const insert = () =>
      db.query("insert into shop_state (id,value) values (1,$1::jsonb)", [
        JSON.stringify(exported.state),
      ]);
    await insert();
    await expect(insert()).rejects.toMatchObject({ code: "23505" });
    const restored = await db.query<{ value: storage.State }>(
      "select value from shop_state where id = 1",
    );
    expect(restored.rows[0].value).toStrictEqual(
      JSON.parse(JSON.stringify(original)),
    );
    expect(checkBackup(shopBackup(restored.rows[0].value))).toEqual(
      checkBackup(exported),
    );
  } finally {
    await db.close();
  }
}, 30000);

it("flags changes, incomplete links and duplicate IDs while accepting legacy backups", async () => {
  const state = await fixture();
  const exported = shopBackup(state);
  expect(checkBackup({ ...exported, stateSha256: undefined }).checksum).toBe(
    "unavailable",
  );
  state.orders[0].total = "1";
  expect(() => checkBackup(exported)).toThrow(/checksum/);
  state.uploads.push(state.uploads[0]);
  expect(() => checkBackup(shopBackup(state))).toThrow(/Duplicate/);
  state.uploads.pop();
  state.uploads.pop();
  expect(() => checkBackup(shopBackup(state))).toThrow(/attachment/);
});
