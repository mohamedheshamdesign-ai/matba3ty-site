import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "../src/app/api/v1/admin/backup/route";
import { checkBackup, shopBackup } from "../src/lib/backup";
import { createOrder } from "../src/lib/orders";
import { calculateOrder, reviewId } from "../src/lib/orders";
import { requestQuote } from "../src/lib/quotations";
import { demoConfig } from "../src/lib/seed";
import * as security from "../src/lib/security";
import * as storage from "../src/lib/storage";
import { homeEditor, homeVersion, saveHome } from '../src/lib/home-publishing';
import { configSchema } from '../src/lib/schema';
import { saveJob } from '../src/lib/job-management';
import { publishProof } from '../src/lib/tracking';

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
  const before=calculateOrder(state,order,sessionHash);
  await expect(createOrder({...order,expectedTotal:before.total},sessionHash)).rejects.toMatchObject({status:409});
  await createOrder(
    {
      ...order,
      expectedTotal: before.total, reviewId: reviewId(state,before),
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
  const owner=original.staff[0];
  const data=(await readFile('public/shop/printing-business-cards.webp')).toString('base64');
  original.media=(['catalog','settings'] as const).map(scope=>({scope,data,id:`media-${security.digest(`${scope}:${data}`)}`}));
  original.config.products[0].gallery=[original.media[0].id];
  const {initial,version}=homeEditor(original);
  saveHome(original,{action:'publish',version,value:{...initial,headline:'Published sample',heroImage:original.media[1].id}},owner);
  saveHome(original,{action:'draft',version:homeVersion(original),value:{...initial,headline:'Separate draft',promoImage:original.media[1].id}},owner);
  saveJob(original,{kind:'job',number:original.orders[0].number,value:{version:0,assignee:'Test staff',priority:'urgent',notes:'Test',checked:false}},owner.name);
  const revision=homeVersion(original);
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
    const reloaded=restored.rows[0].value;
    reloaded.config=configSchema.parse(reloaded.config);
    expect(homeVersion(reloaded)).toBe(revision);
    saveHome(reloaded,{action:'publish',version:revision,value:reloaded.homeDraft},owner);
    expect(reloaded.previousHome?.headline).toBe('Published sample');
  } finally {
    await db.close();
  }
}, 30000);

it('resets quality approval and prevents stale edits after proof replacement',async()=>{
  const state=await fixture();
  const order=state.orders[0], actor=state.staff[0];
  order.status='design_review';
  const job={kind:'job',number:order.number,value:{version:0,assignee:'Test',priority:'normal',notes:'',checked:true}};
  saveJob(state,job,actor.name);
  const previous=order.job;
  const id=randomUUID();
  state.uploads.push({...state.uploads[0],id,orderId:undefined,sessionHash:security.digest(actor.id),purpose:'proof'});
  publishProof(state,order.id,id,actor);
  expect(order.job).toMatchObject({checked:false,version:2});
  expect(()=>saveJob(state,{...job,value:previous},actor.name)).toThrow();
});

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
