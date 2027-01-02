import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Staff } from "../src/lib/schema";
import type { State } from "../src/lib/storage";

// Uploaded pictures and videos live in private storage, not in the shop's
// data. The real Supabase client talks to a stand-in server here.
const fixture = vi.hoisted(() => ({ state: {} as State, actor: undefined as Staff | undefined }));
vi.mock("server-only", () => ({}));
vi.mock("../src/lib/storage", async (load) => ({
  ...await load<typeof import("../src/lib/storage")>(),
  isDemo: () => false,
  readState: async () => structuredClone(fixture.state),
  mutate: async (operation: (state: State) => unknown) => {
    const next = structuredClone(fixture.state);
    const result = await operation(next); fixture.state = next; return result;
  },
}));
vi.mock("../src/lib/security", async (load) => {
  const real = await load<typeof import("../src/lib/security")>();
  return {
    ...real,
    guardOrigin: async () => undefined,
    rateLimit: async () => undefined,
    staff: async (permission?: Parameters<typeof real.authorize>[1]) => {
      if (!fixture.actor) throw new real.HttpError(401, "سجّل الدخول.");
      if (permission) real.authorize(fixture.actor, permission);
      return fixture.actor;
    },
  };
});
import { checkBackup, shopBackup } from "../src/lib/backup";
import { mediaHash, mediaId } from "../src/lib/media-id";
import { cleanProductionState } from "../src/lib/production-initialization";
import { GET as backupRoute } from "../src/app/api/v1/admin/backup/route";
import { POST as upload } from "../src/app/api/v1/admin/media/route";
import { POST as move } from "../src/app/api/v1/admin/media/move/route";
import { GET as serve } from "../src/app/api/v1/media/[id]/route";

const files = new Map<string, { bytes: Buffer; mime: string }>();
let server: Server, bucket = true, gone = "Bucket not found", broken = false, downloads = 0;
const env = { SUPABASE_URL: process.env.SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY };

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const refuse = (status: number, message: string) => response.writeHead(400, { "content-type": "application/json" })
      .end(JSON.stringify({ statusCode: String(status), error: message, message }));
    if (request.headers.authorization !== "Bearer fictional-key") return refuse(403, "Unauthorized");
    if (broken) return response.writeHead(500).end("down");
    const name = request.url!.replace("/storage/v1/object/store-media/", "");
    if (!bucket) return refuse(404, gone);
    if (request.method === "GET") {
      downloads++;
      const file = files.get(name);
      return file ? response.writeHead(200, { "content-type": file.mime }).end(file.bytes) : refuse(404, "Object not found");
    }
    files.set(name, { bytes: Buffer.concat(chunks), mime: String(request.headers["content-type"]) });
    response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ Key: name, Id: randomUUID() }));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fictional-key";
});
afterAll(() => {
  server.close();
  for (const [key, value] of Object.entries(env)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
});

const person = (role: Staff["role"], permissions: Staff["permissions"] = []) =>
  ({ id: randomUUID(), role, active: true, name: "Fictional person", username: role, permissions }) as unknown as Staff;
let owner: Staff;
beforeEach(() => {
  files.clear(); bucket = true; gone = "Bucket not found"; broken = false; downloads = 0;
  owner = person("owner");
  fixture.actor = owner;
  fixture.state = cleanProductionState() as State;
  fixture.state.staff = [owner];
});
let shade = 0;
const picture = () => sharp({ create: { width: 900, height: 600, channels: 3, background: { r: (++shade * 37) % 256, g: (shade * 91) % 256, b: 48 } } }).png().toBuffer();
const send = (bytes: Buffer, mime = "image/png", query = "scope=catalog&slug=flyers&name=x") =>
  upload(new Request(`https://shop.example/api/v1/admin/media?${query}`, { method: "POST", body: new Uint8Array(bytes), headers: { "content-type": mime } }));
const open = (id: string, headers: Record<string, string> = {}) =>
  serve(new Request(`https://shop.example/api/v1/media/${id}`, { headers }), { params: Promise.resolve({ id }) });
const publish = (id: string) => Object.assign(fixture.state.config.products.find((item) => item.id === "flyers")!, { image: id, inquiries: true, hidden: false });
const body = async (response: Response) => Buffer.from(await response.arrayBuffer());
const video = (size = 500) => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypmp42"), Buffer.alloc(size, ++shade)]);
/** A record the way uploads were kept before. */
const older = (scope: "catalog" | "settings", text: string) => {
  const data = Buffer.from(text).toString("base64");
  return { id: mediaId(scope, data), scope, data, width: 300, alt: "وصف قديم" };
};

describe("a picture for one choice", () => {
  const query = "scope=catalog&kind=choice&slug=flyers&name=x";
  const gif = async (frames = 3) => sharp(await Promise.all(Array.from({ length: frames }, (_, at) =>
    sharp({ create: { width: 300, height: 200, channels: 3, background: { r: at * 80, g: 20, b: 90 } } }).png().toBuffer())), { join: { animated: true } }).gif().toBuffer();
  const use = (id: string, shown = true) => {
    const product = fixture.state.config.products.find((item) => item.id === "flyers")!;
    Object.assign(product, { inquiries: shown, active: shown });
    const [first] = product.customerChoices, { values } = fixture.state.config.choiceGroups.find((item) => item.id === first.groupId)!;
    const off = new Set(first.valueOverrides.filter((item) => !item.enabled).map((item) => item.valueId));
    const value = values.find((item) => !off.has(item.id))!;
    first.valueOverrides = [...first.valueOverrides.filter((item) => item.valueId !== value.id), { valueId: value.id, enabled: true, image: id }];
  };

  it("a GIF keeps moving, and stands still when a small copy is asked for", async () => {
    const saved = await send(await gif(), "image/gif", query);
    expect(saved.status).toBe(201);
    const { id } = await saved.json();
    expect(id).toMatch(/-moving-[a-f0-9]{8}$/);
    expect(fixture.state.media![0]).toMatchObject({ kind: "video", mime: "image/webp", width: 300, height: 200 });
    use(id);
    fixture.actor = undefined;
    const moving = await open(id);
    expect(moving.headers.get("content-type")).toBe("image/webp");
    expect((await sharp(await body(moving)).metadata()).pages).toBe(3);
    const still = await serve(new Request(`https://shop.example/api/v1/media/${id}?w=400`), { params: Promise.resolve({ id }) });
    expect((await sharp(await body(still)).metadata()).pages ?? 1).toBe(1);
  });
  it("a GIF is for choices only, and a file that only says it is one is refused", async () => {
    expect((await send(await gif(), "image/gif")).status).toBe(415);
    expect((await send(await picture(), "image/gif", query)).status).toBe(415);
    expect((await send(Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(40)]), "image/gif", query)).status).toBe(400);
    expect(fixture.state.media ?? []).toHaveLength(0);
  });
  it("is public only while a shown product uses it", async () => {
    const { id } = await (await send(await picture(), "image/png", query)).json();
    fixture.actor = undefined;
    expect((await open(id)).status).toBe(404);
    use(id);
    expect((await open(id)).status).toBe(200);
    use(id, false);
    expect((await open(id)).status).toBe(404);
  });
  it("travels with the backup", async () => {
    const { id } = await (await send(await picture(), "image/png", query)).json();
    use(id);
    const copy = () => JSON.parse(JSON.stringify(shopBackup(fixture.state)));
    expect(() => checkBackup(copy())).not.toThrow();
    // A choice pointing at a picture that is not in the backup is caught.
    fixture.state.media = [];
    expect(() => checkBackup(copy())).toThrow();
  });
});

describe("a new upload", () => {
  it("goes to private storage, and the shop's data keeps no copy of it", async () => {
    const saved = await send(await picture());
    expect(saved.status).toBe(201);
    const { id, filename } = await saved.json();
    expect(id).toMatch(/^flyers-printing-egypt-main-[a-f0-9]{8}$/);
    const record = fixture.state.media!.find((item) => item.id === id)!;
    expect(record.data).toBeUndefined();
    expect(record).toMatchObject({ scope: "catalog", hash: expect.stringMatching(/^[a-f0-9]{64}$/), size: expect.any(Number), width: 900 });
    expect([...files]).toHaveLength(1);
    const [name, file] = [...files][0];
    expect(name).toBe(`catalog/${record.hash}`);
    expect(file.mime).toBe("image/webp");
    expect(JSON.stringify(fixture.state)).not.toContain(file.bytes.toString("base64").slice(0, 60));

    publish(id);
    fixture.actor = undefined;
    const shown = await open(filename);
    expect(shown.status).toBe(200);
    expect(shown.headers.get("content-type")).toBe("image/webp");
    expect(shown.headers.get("cache-control")).toContain("public");
    expect((await body(shown)).equals(file.bytes)).toBe(true);
    // Read once, then kept by this server.
    await open(id);
    expect(downloads).toBe(1);
  });

  it("is not repeated when the same picture is sent again", async () => {
    const bytes = await picture();
    const first = await (await send(bytes)).json(), again = await send(bytes);
    expect(again.status).toBe(200);
    expect((await again.json()).id).toBe(first.id);
    expect(fixture.state.media).toHaveLength(1);
  });

  it("plays a video in pieces, as iPhones ask for it", async () => {
    const bytes = video();
    const { id, url } = await (await send(bytes, "video/mp4")).json();
    expect(url).toBe(`/api/v1/media/${id}`);
    expect(fixture.state.media![0]).toMatchObject({ kind: "video", mime: "video/mp4", size: bytes.length });
    const part = await open(id, { range: "bytes=4-7" });
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe(`bytes 4-7/${bytes.length}`);
    expect((await body(part)).toString()).toBe("ftyp");
  });

  it.each(["Bucket not found", "The related resource does not exist"])("is kept inside the shop's data while the storage place does not exist: %s", async (words) => {
    bucket = false; gone = words;
    const saved = await send(await picture());
    expect(saved.status).toBe(201);
    const { id } = await saved.json();
    expect(fixture.state.media![0].data).toBeTruthy();
    publish(id);
    expect((await open(id)).status).toBe(200);
  });

  it("is refused aloud when storage is down, with nothing recorded", async () => {
    broken = true;
    expect((await send(await picture())).status).toBe(503);
    expect(fixture.state.media ?? []).toHaveLength(0);
  });
});

describe("the same rules as before", () => {
  it("checks permission, type and size before anything reaches storage", async () => {
    const bytes = await picture();
    expect((await send(bytes, "image/gif")).status).toBe(415);
    expect((await send(Buffer.from("not a picture"), "image/png")).status).toBe(415);
    expect((await send(Buffer.alloc(3 * 1024 * 1024 + 1), "image/png")).status).toBe(413);
    expect((await send(video(1024 * 1024 + 1), "video/mp4")).status).toBe(413);
    expect((await send(video(), "video/mp4", "scope=settings")).status).toBe(400);
    fixture.actor = person("sales", ["orders"] as never);
    fixture.state.staff.push(fixture.actor);
    expect((await send(bytes)).status).toBe(403);
    fixture.actor = undefined;
    expect((await send(bytes)).status).toBe(401);
    expect(files.size).toBe(0);
    expect(fixture.state.media ?? []).toHaveLength(0);
  });

  it("an unpublished picture opens for its own staff only", async () => {
    const { id } = await (await send(await picture())).json();
    const inside = await open(id);
    expect(inside.status).toBe(200);
    expect(inside.headers.get("cache-control")).toBe("no-store");
    downloads = 0;
    fixture.actor = undefined;
    expect((await open(id)).status).toBe(404);
    fixture.actor = person("sales", ["orders"] as never);
    expect((await open(id)).status).toBe(404);
    expect(downloads).toBe(0);
  });

  it("never serves a file that is not the one saved", async () => {
    const { id } = await (await send(await picture())).json();
    for (const file of files.values()) file.bytes = Buffer.from("another file");
    expect((await open(id)).status).toBe(404);
  });
});

describe("pictures saved before", () => {
  it("open at their address before and after they move", async () => {
    const pictures = [older("catalog", `first ${++shade}`), older("settings", `second ${shade}`)];
    const loop = { ...older("catalog", `loop ${shade}`), kind: "video" as const, mime: "video/webm" };
    fixture.state.media = [...structuredClone(pictures), structuredClone(loop)];
    publish(pictures[0].id);
    const before = await Promise.all(fixture.state.media.map(async ({ id }) => (await body(await open(id))).toString()));

    const moved = await move(new Request("https://shop.example", { method: "POST" }));
    expect(await moved.json()).toEqual({ moved: 3, left: 0 });
    for (const item of fixture.state.media!) {
      expect(item.data).toBeUndefined();
      expect(files.has(`${item.scope}/${item.hash}`)).toBe(true);
    }
    expect(files.get(`catalog/${mediaHash("catalog", loop.data)}`)?.mime).toBe("video/webm");
    expect(fixture.state.media![0]).toMatchObject({ id: pictures[0].id, alt: "وصف قديم", width: 300 });
    expect(await Promise.all(fixture.state.media!.map(async ({ id }) => (await body(await open(id))).toString()))).toEqual(before);
    expect(() => checkBackup(shopBackup(fixture.state))).not.toThrow();
    expect(await (await move(new Request("https://shop.example", { method: "POST" }))).json()).toEqual({ moved: 0, left: 0 });
  });

  it("move a few at a time", async () => {
    fixture.state.media = Array.from({ length: 11 }, (_, index) => older("catalog", `many ${index}`));
    const step = async () => (await move(new Request("https://shop.example", { method: "POST" }))).json();
    expect(await step()).toEqual({ moved: 8, left: 3 });
    expect(await step()).toEqual({ moved: 3, left: 0 });
  });

  it("stay where they are when the move cannot finish", async () => {
    fixture.state.media = [older("catalog", "stays")];
    const before = JSON.stringify(fixture.state);
    const request = () => move(new Request("https://shop.example", { method: "POST" }));
    bucket = false;
    expect((await request()).status).toBe(409);
    bucket = true; broken = true;
    expect((await request()).status).toBe(503);
    broken = false;
    fixture.actor = person("sales", ["settings"] as never);
    fixture.state.staff.push(fixture.actor);
    expect((await request()).status).toBe(403);
    fixture.state.staff.pop();
    expect(JSON.stringify(fixture.state)).toBe(before);
    expect(files.size).toBe(0);
  });
});

describe("a backup", () => {
  it("holds the stored pictures, and one it cannot read stops it", async () => {
    const { id } = await (await send(await picture())).json();
    publish(id);
    const response = await backupRoute();
    expect(response.status).toBe(200);
    const backup = JSON.parse(await response.text());
    expect(Buffer.from(backup.pictures[id], "base64").equals([...files.values()][0].bytes)).toBe(true);
    expect(() => checkBackup(backup)).not.toThrow();
    expect(() => checkBackup({ ...backup, pictures: { [id]: "ZGFtYWdlZA==" } })).toThrow("Missing storefront picture file");
    expect(() => checkBackup({ ...backup, pictures: {} })).toThrow("Missing storefront picture file");
    files.clear();
    expect((await backupRoute()).status).toBe(503);
  });

  it("refuses a stored record whose name does not match its content", async () => {
    const { id } = await (await send(await picture())).json();
    fixture.state.media!.find((item) => item.id === id)!.hash = "a".repeat(64);
    expect(() => checkBackup(shopBackup(fixture.state))).toThrow("Invalid storefront image registry");
    expect((await open(id)).status).toBe(404);
  });
});
