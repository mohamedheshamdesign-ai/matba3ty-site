import { afterEach, describe, expect, it, vi } from "vitest";
import { checkBackup, shopBackup } from "../src/lib/backup";
import { handle } from "../src/lib/http";
import { seoMediaId } from "../src/lib/image-seo";
import { mediaHash, mediaId, mediaIsIntact } from "../src/lib/media-id";
import { notifyOwner } from "../src/lib/notifications";
import { compactHistory, configChange, priceMoves } from "../src/lib/price-history";
import { cleanProductionState } from "../src/lib/production-initialization";
import { configSchema } from "../src/lib/schema";
import type { State } from "../src/lib/storage";
import { validateFile } from "../src/lib/uploads";
import { exportWorkbook, importWorkbook } from "../src/lib/workbook";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const image = Buffer.from("fictional picture").toString("base64");

describe("dashboard pictures and the backup check agree", () => {
  const stateWith = (id: string, extra: object = {}) => {
    const state = cleanProductionState() as State;
    state.media = [{ id, scope: "catalog", data: image, ...extra }];
    state.config.products[0].image = id;
    return state;
  };

  it("accepts every id the upload code writes", () => {
    const hash = mediaHash("catalog", image);
    for (const id of [mediaId("catalog", image), seoMediaId("printing-business-cards", "main", hash)])
      expect(() => checkBackup(shopBackup(stateWith(id)))).not.toThrow();
    const long = seoMediaId("printing-extra-long-product-name-with-many-descriptive-words", "detail", hash);
    expect(long.length).toBeLessThanOrEqual(70);
    expect(mediaIsIntact({ id: long, scope: "catalog", data: image })).toBe(true);
  });
  it("accepts a video larger than the picture limit", () => {
    const data = Buffer.alloc(900 * 1024, 7).toString("base64");
    const state = cleanProductionState() as State;
    const id = `cards-printing-egypt-video-${mediaHash("catalog", data).slice(0, 8)}`;
    state.media = [{ id, scope: "catalog", data, kind: "video", mime: "video/mp4" }];
    expect(() => checkBackup(shopBackup(state))).not.toThrow();
    state.media[0].kind = "image";
    expect(() => checkBackup(shopBackup(state))).toThrow();
  });
  it("still refuses changed or missing picture content", () => {
    const id = seoMediaId("printing-business-cards", "main", mediaHash("catalog", image));
    const changed = stateWith(id, { data: Buffer.from("other").toString("base64") });
    expect(() => checkBackup(shopBackup(changed))).toThrow();
    const missing = stateWith(id);
    missing.media = [];
    expect(() => checkBackup(shopBackup(missing))).toThrow("Missing product image");
  });
});

describe("change history", () => {
  const before = cleanProductionState().config;
  const after = structuredClone(before);
  after.papers[3].pricePerUnit = "99.5";

  it("keeps only the records that changed", () => {
    const change = configChange(before, after);
    expect(change.changed).toEqual(["papers"]);
    expect(change.after.papers).toEqual([after.papers[3]]);
    expect(JSON.stringify(change).length).toBeLessThan(2_000);
  });
  it("shrinks full entries saved earlier and keeps their price moves", () => {
    const [entry] = compactHistory([{ id: "1", date: "2026-12-01", actor: "Test Owner", before, after }]);
    expect(Object.keys(entry.after)).toEqual(["papers"]);
    expect(priceMoves(entry)).toEqual([
      { name: after.papers[3].name, from: before.papers[3].pricePerUnit, to: "99.5" },
    ]);
    expect(compactHistory([entry])[0]).toBe(entry);
  });
  it("always keeps the field an earlier version of the site reads", () => {
    const change = configChange(before, { ...before, sizes: [{ id: "a5", name: "A5", width: 148, height: 210 }] });
    expect(change.changed).toEqual(["sizes"]);
    expect([change.before.papers, change.after.papers]).toEqual([[], []]);
  });
  it("records added and removed records", () => {
    const shorter = { ...before, papers: before.papers.slice(1) };
    expect(configChange(before, shorter).before.papers).toEqual([before.papers[0]]);
    expect(configChange(before, shorter).after.papers).toEqual([]);
  });
});

describe("customer artwork", () => {
  const pdf = (body: string) => Buffer.from(`%PDF-1.7\n${body}\n%%EOF`, "latin1");
  it("accepts a PDF whose compressed picture happens to spell /JS", () => {
    expect(validateFile("art.pdf", pdf("1 0 obj <<>>\nstream\nab/JS \x01cd\nendstream endobj"), "design"))
      .toBe("application/pdf");
  });
  it("refuses scripts before and after the pictures", () => {
    const picture = "stream\nab\nendstream";
    for (const body of ["<< /JS (x) >>", `${picture} << /JavaScript (x) >>`, `<< /Launch 1 >> ${picture}`])
      expect(() => validateFile("art.pdf", pdf(body), "design")).toThrow();
  });
});

describe("Excel", () => {
  it("imports its own export of the full catalog without changing it", async () => {
    const config = configSchema.parse(cleanProductionState().config);
    const bytes = Buffer.from(await exportWorkbook(config));
    for (const section of ["products", "papers", "categories", "finishing"] as const)
      expect((await importWorkbook(bytes, config, section)).value).toEqual(config[section]);
  });
});

describe("unexpected failures", () => {
  it("logs a reference and never shows the internal text", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handle(async () => { throw new Error("connection string leaked"); });
    const reply = await response.json();
    expect(response.status).toBe(503);
    expect(JSON.stringify(reply)).not.toContain("connection");
    expect(log.mock.calls[0][0]).toContain(reply.reference);
  });
  it("sends the email even when Telegram is down, without logging the token", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "fictional-token");
    vi.stubEnv("TELEGRAM_CHAT_ID", "1");
    vi.stubEnv("RESEND_API_KEY", "fictional-key");
    vi.stubEnv("NOTIFY_EMAIL", "owner@example.test");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      if (url.includes("telegram")) throw new TypeError(`failed ${url}`);
      return new Response(null, { status: 200 });
    });
    await notifyOwner("whatsapp.lead", "test");
    expect(calls).toHaveLength(2);
    expect(JSON.stringify(log.mock.calls)).not.toContain("fictional-token");
  });
});
