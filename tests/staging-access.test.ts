import { afterEach, expect, test, vi } from "vitest";
import { cookie, gate, validTicket } from "../src/lib/staging-access";

const origin = "https://preview--fictional.netlify.app";
const config = { origin, password: "fictional-preview-password-for-tests", project: "a".repeat(20) };
const encoder = new TextEncoder();
const form = `password=${config.password}`;
const formHeaders = { origin, "content-type": "application/x-www-form-urlencoded" };

afterEach(() => { vi.useRealTimers(); });

function login(body: string | ReadableStream<Uint8Array> = form, headers: Record<string, string> = {}) {
  const init: RequestInit & { duplex?: "half" } = {
    method: "POST", headers: { ...formHeaders, ...headers }, body,
  };
  if (typeof body !== "string") init.duplex = "half";
  return new Request(origin + "/admin", init);
}

test("preview login accepts an absent length and preserves the origin-bound secure ticket", async () => {
  const response = await gate(login(), config);
  expect(response?.status).toBe(303);
  expect(response?.headers.get("location")).toBe(origin + "/admin");
  const setCookie = response!.headers.get("set-cookie")!;
  expect(setCookie).toContain("HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=43200");
  const ticket = setCookie.split(";")[0].slice(cookie.length + 1);
  expect(await validTicket(config, ticket)).toBe(true);
  expect(await validTicket({ ...config, project: "b".repeat(20) }, ticket)).toBe(false);
  expect(await validTicket({ ...config, origin: "https://preview--other.netlify.app" }, ticket)).toBe(false);
  expect(await validTicket({ ...config, password: "different-fictional-preview-password" }, ticket)).toBe(false);
  const tampered = ticket.slice(0, -1) + (ticket.endsWith("0") ? "1" : "0");
  expect(await validTicket(config, tampered)).toBe(false);
  expect(await gate(new Request(origin + "/api/v1/catalog", {
    headers: { cookie: `${cookie}=${ticket}` },
  }), config)).toBeUndefined();
  vi.useFakeTimers();
  vi.setSystemTime(Date.now() + 13 * 3600 * 1000);
  expect(await validTicket(config, ticket)).toBe(false);
});

test.each([false, true])("preview login accepts exactly 512 actual bytes with declared length %s", async declared => {
  const body = form + "&padding=" + "x".repeat(512 - encoder.encode(form + "&padding=").byteLength);
  const response = await gate(login(body, declared ? { "content-length": "512" } : {}), config);
  expect(response?.status).toBe(303);
});

test.each(["-1", "1.5", "invalid", "513", "9".repeat(40), "", "0", "1", "512"])(
  "preview login rejects invalid or mismatched declared length %j", async length => {
    const response = await gate(login(form, { "content-length": length }), config);
    expect(response?.status).toBe(403);
    expect(response?.headers.get("set-cookie")).toBeNull();
  },
);

test("preview login rejects a multichunk oversized body and cancels without awaiting the source", async () => {
  let cancelled = false;
  let pulls = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulls++;
      controller.enqueue(encoder.encode(pulls === 1 ? form + "&padding=" : "x".repeat(512)));
    },
    cancel() { cancelled = true; return new Promise<void>(() => {}); },
  }, { highWaterMark: 0 });
  const response = await gate(login(stream, { "content-length": "64" }), config);
  expect(response?.status).toBe(403);
  expect(response?.headers.get("set-cookie")).toBeNull();
  expect(cancelled).toBe(true);
  expect(pulls).toBe(2);
});

test.each(["pending", "rejected"])("preview cancels a rejected declared size with a %s cancellation", async outcome => {
  let cancelled = false;
  let pulls = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull() { pulls++; },
    cancel() {
      cancelled = true;
      return outcome === "pending" ? new Promise<void>(() => {}) : Promise.reject(new Error("Fictional cancellation failure"));
    },
  }, { highWaterMark: 0 });
  expect((await gate(login(stream, { "content-length": "513" }), config))?.status).toBe(403);
  expect(cancelled).toBe(true);
  expect(pulls).toBe(0);
});

test.each([512, 513])("preview counts an actual multichunk total of %s bytes", async size => {
  const content = encoder.encode(form + "&padding=" + "x".repeat(size - encoder.encode(form + "&padding=").byteLength));
  let offset = 0;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset === content.byteLength) { controller.close(); return; }
      const end = Math.min(offset + 128, content.byteLength);
      controller.enqueue(content.slice(offset, end));
      offset = end;
    },
    cancel() { cancelled = true; },
  }, { highWaterMark: 0 });
  expect((await gate(login(stream), config))?.status).toBe(size === 512 ? 303 : 403);
  expect(cancelled).toBe(size === 513);
});

test("preview login measures UTF-8 bytes when length is omitted", async () => {
  const body = form + "&padding=" + "\u00e9".repeat(240);
  expect(body.length).toBeLessThan(512);
  expect(encoder.encode(body).byteLength).toBeGreaterThan(512);
  expect((await gate(login(body), config))?.status).toBe(403);
});

test("preview login fails closed after a stream read error or consumed body", async () => {
  let pulls = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (++pulls === 1) controller.enqueue(encoder.encode(form));
      else controller.error(new Error("Fictional interrupted input"));
    },
  }, { highWaterMark: 0 });
  expect((await gate(login(stream), config))?.status).toBe(403);
  const consumed = login();
  await consumed.text();
  expect((await gate(consumed, config))?.status).toBe(403);
});

test("preview denies a locked but unconsumed body", async () => {
  const request = login();
  const reader = request.body!.getReader();
  try {
    expect(request.bodyUsed).toBe(false);
    expect((await gate(request, config))?.status).toBe(403);
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
});

test("preview login rejects wrong origins, invalid passwords and unsupported methods", async () => {
  expect((await gate(login(form, { origin: "https://other.example" }), config))?.status).toBe(403);
  expect((await gate(login("password=fictional-wrong-value"), config))?.status).toBe(401);
  expect((await gate(new Request(origin, { method: "PUT" }), config))?.status).toBe(403);
  expect((await gate(new Request("https://other.example/admin"), config))?.status).toBe(403);
});

test("preview keeps anonymous API, asset and RSC denials and explicit public read exceptions", async () => {
  for (const path of ["/", "/admin", "/api/v1/catalog", "/_next/static/example.js", "/unknown"]) {
    expect((await gate(new Request(origin + path), config))?.status).toBe(401);
  }
  expect((await gate(new Request(origin, { headers: { rsc: "1" } }), config))?.status).toBe(401);
  for (const path of ["/robots.txt", "/offline.html", "/sw.js"]) {
    expect(await gate(new Request(origin + path), config)).toBeUndefined();
    expect(await gate(new Request(origin + path, { method: "HEAD" }), config)).toBeUndefined();
    expect((await gate(new Request(origin + path, { method: "PUT" }), config))?.status).toBe(403);
  }
  expect((await gate(new Request(origin + "/sitemap.xml"), config))?.status).toBe(404);
  expect((await gate(new Request(origin), { ...config, password: "" }))?.status).toBe(503);
});

test("simultaneous preview logins keep independent form readers", async () => {
  const responses = await Promise.all([gate(login(), config), gate(login(), config),
    gate(login(form + "&padding=" + "x".repeat(512)), config)]);
  expect(responses.map(response => response?.status)).toEqual([303, 303, 403]);
});
