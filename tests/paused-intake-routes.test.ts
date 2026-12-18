import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanProductionState } from "../src/lib/production-initialization";

const fixture = vi.hoisted(() => {
  class FixtureHttpError extends Error { constructor(public status: number, message: string) { super(message); } }
  return ({
  session: vi.fn(), staff: vi.fn(), readState: vi.fn(),
  body: vi.fn(async (request: Request) => request.json()),
  handledBody: vi.fn(),
  savePart: vi.fn(),
  assemble: vi.fn(),
  storeUpload: vi.fn(),
  storedUploadIsIntact: vi.fn(),
  prelaunch: true,
  HttpError: FixtureHttpError,
  });
});
vi.mock("../src/lib/http", () => ({
  body: fixture.body,
  handle: async (operation: () => Promise<Response>) => {
    try { return await operation(); }
    catch (error) {
      if (error instanceof fixture.HttpError) return Response.json({ error: error.message }, { status: error.status });
      return Response.json({ error: "fictional error" }, { status: 503 });
    }
  },
  json: (value: unknown, status = 200) => Response.json(value, { status }),
}));
vi.mock("../src/lib/security", () => ({
  guardOrigin: async () => undefined,
  rateLimit: async () => undefined,
  session: fixture.session,
  staff: fixture.staff,
  digest: (value: string) => `digest:${value}`,
  HttpError: fixture.HttpError,
  currentStaff: () => undefined,
}));
vi.mock("../src/lib/storage", () => ({
  canAcceptRequests: () => false,
  readState: fixture.readState,
  isDemo: () => false,
}));
vi.mock("../src/lib/prelaunch", () => ({ isPrelaunch: () => fixture.prelaunch }));
vi.mock("../src/lib/staging", () => ({ isStaging: () => false }));
vi.mock("../src/lib/orders", () => ({ createOrder: fixture.handledBody, calculateOrder: fixture.handledBody,
  conversionSource: fixture.handledBody, reviewId: fixture.handledBody }));
vi.mock("../src/lib/pricing", () => ({ publicQuote: fixture.handledBody }));
vi.mock("../src/lib/uploads", () => ({
  assemble: fixture.assemble, chunkSize: 1024 * 1024, discardParts: fixture.handledBody,
  savePart: fixture.savePart, storeUpload: fixture.storeUpload,
  storedUploadIsIntact: fixture.storedUploadIsIntact,
}));

import { POST as quote } from "../src/app/api/v1/quote/route";
import { POST as order } from "../src/app/api/v1/orders/route";
import { POST as preview } from "../src/app/api/v1/orders/preview/route";
import { POST as upload, PUT as chunk } from "../src/app/api/v1/uploads/route";

beforeEach(() => {
  vi.clearAllMocks();
  fixture.readState.mockResolvedValue(cleanProductionState());
  fixture.prelaunch = true;
  fixture.session.mockResolvedValue("fictional-session");
  fixture.staff.mockRejectedValue(new fixture.HttpError(401, "fictional not staff"));
  fixture.savePart.mockResolvedValue(undefined);
  fixture.assemble.mockResolvedValue(new File(["%PDF-1.4\nfictional-proof\n"], "fictional-proof.pdf"));
  fixture.storeUpload.mockResolvedValue({ id: "fictional-upload-id", name: "fictional-proof.pdf", size: 27 });
  fixture.storedUploadIsIntact.mockResolvedValue(false);
});
afterEach(() => { vi.unstubAllEnvs(); });
const jsonRequest = (path: string, value: unknown) => new Request(`https://www.matba3ty.store${path}`, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(value),
});

test("price calculation stays open while intake is paused", async () => {
  fixture.readState.mockResolvedValue(cleanProductionState());
  fixture.handledBody.mockReturnValue({ price: "450", currency: "EGP" });
  const response = await quote(jsonRequest("/api/v1/quote", {
    productId: "business-cards", sizeId: "size-9x5", paperId: "paper-350",
    sides: 1, finishingIds: [], quantity: 100,
  }));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ price: "450", currency: "EGP" });
});

test("paused order intake returns 503 before session or order parsing", async () => {
  fixture.readState.mockResolvedValue(cleanProductionState());
  const response = await order(jsonRequest("/api/v1/orders", {}));
  expect(response.status).toBe(503);
  expect(fixture.session).not.toHaveBeenCalled();
  expect(fixture.handledBody).not.toHaveBeenCalled();
});

test("paused order preview rejects an empty object before checkout validation", async () => {
  fixture.readState.mockResolvedValue(cleanProductionState());
  const response = await preview(jsonRequest("/api/v1/orders/preview", {}));
  expect(response.status).toBe(503);
  expect(fixture.handledBody).not.toHaveBeenCalled();
});

test("paused order preview returns the pause response before malformed JSON errors", async () => {
  fixture.readState.mockResolvedValue(cleanProductionState());
  const response = await preview(new Request("https://www.matba3ty.store/api/v1/orders/preview", {
    method: "POST", headers: { "content-type": "application/json" }, body: "{malformed",
  }));
  expect(response.status).toBe(503);
  expect(fixture.handledBody).not.toHaveBeenCalled();
});

test("paused guest uploads fail before multipart validation while staff proof authorization remains separate", async () => {
  fixture.readState.mockResolvedValue(cleanProductionState());
  const post = await upload(new Request("https://www.matba3ty.store/api/v1/uploads", { method: "POST", headers: { "content-length": "1" } }));
  const put = await chunk(new Request("https://www.matba3ty.store/api/v1/uploads", { method: "PUT", headers: { "content-length": "1" } }));
  expect(post.status).toBe(503);
  expect(put.status).toBe(503);
  expect(fixture.body).not.toHaveBeenCalled();
  expect(fixture.handledBody).not.toHaveBeenCalled();
});

test("authorized staff can upload a proof while customer intake is paused", async () => {
  const staff = { id: "fictional-staff-id", name: "Fictional staff" };
  fixture.staff.mockResolvedValue(staff);
  const form = new FormData();
  form.set("purpose", "proof");
  form.set("file", new File(["%PDF-1.4\nfictional-proof\n"], "fictional-proof.pdf", { type: "application/pdf" }));
  const response = await upload(new Request("https://www.matba3ty.store/api/v1/uploads", {
    method: "POST", headers: { "content-length": "512" }, body: form,
  }));
  expect(response.status).toBe(201);
  expect(fixture.storeUpload).toHaveBeenCalledWith(expect.any(File), "proof", "digest:fictional-staff-id", staff);
});

test("authorized staff can save proof chunks while customer intake is paused", async () => {
  const staff = { id: "fictional-staff-id", name: "Fictional staff" };
  fixture.staff.mockResolvedValue(staff);
  const bytes = "%PDF-1.4\nfictional-proof\n";
  const form = new FormData();
  form.set("hash", "a".repeat(64));
  form.set("attemptId", "33333333-3333-4333-8333-333333333333");
  form.set("size", String(new TextEncoder().encode(bytes).length));
  form.set("index", "0");
  form.set("name", "fictional-proof.pdf");
  form.set("purpose", "proof");
  form.set("file", new File([bytes], "part.bin"));
  const response = await chunk(new Request("https://www.matba3ty.store/api/v1/uploads", {
    method: "PUT", headers: { "content-length": "512" }, body: form,
  }));
  expect(response.status).toBe(200);
  expect(fixture.savePart).toHaveBeenCalledWith("digest:fictional-staff-id", "33333333-3333-4333-8333-333333333333", "a".repeat(64), 0, expect.any(File), "proof", staff);
});

const savedUpload = (name = "fictional-design.pdf", size = 32) => ({
  id: "11111111-1111-4111-8111-111111111111", sessionHash: "fictional-session", name, size,
  contentHash: "b".repeat(64), mime: "application/pdf", purpose: "design" as const,
  path: "fictional-session/11111111-1111-4111-8111-111111111111", createdAt: "2026-12-17T00:00:00.000Z",
});
const finalizeRequest = (name = "fictional-design.pdf", size = 32) => {
  const form = new FormData();
  form.set("hash", "b".repeat(64));
  form.set("attemptId", "33333333-3333-4333-8333-333333333333");
  form.set("size", String(size));
  form.set("index", String(Math.ceil(size / (1024 * 1024))));
  form.set("name", name);
  form.set("purpose", "design");
  return new Request("https://www.matba3ty.store/api/v1/uploads", {
    method: "PUT", headers: { "content-length": "512" }, body: form,
  });
};

test("chunk finalization retry reuses an upload ID only after exact metadata and object checks", async () => {
  fixture.prelaunch = false;
  fixture.readState.mockResolvedValue({ ...cleanProductionState(), uploads: [savedUpload()] });
  fixture.storedUploadIsIntact.mockResolvedValue(true);
  const response = await chunk(finalizeRequest());
  expect(response.status).toBe(201);
  expect(await response.json()).toMatchObject({ id: "11111111-1111-4111-8111-111111111111", name: "fictional-design.pdf", size: 32 });
  expect(fixture.assemble).not.toHaveBeenCalled();
  expect(fixture.storeUpload).not.toHaveBeenCalled();
});

test("missing object without complete parts cannot return a saved upload as successful", async () => {
  fixture.prelaunch = false;
  fixture.readState.mockResolvedValue({ ...cleanProductionState(), uploads: [savedUpload()] });
  fixture.assemble.mockRejectedValue(new fixture.HttpError(409, "fictional parts missing"));
  const response = await chunk(finalizeRequest());
  expect(response.status).toBe(409);
  expect(fixture.assemble).toHaveBeenCalledOnce();
  expect(fixture.storeUpload).not.toHaveBeenCalled();
});

test.each(["other-name.pdf", "fictional-design.pdf"]) ("different finalization metadata goes through assembly instead of returning stale ID (%s)", async name => {
  fixture.prelaunch = false;
  fixture.readState.mockResolvedValue({ ...cleanProductionState(), uploads: [savedUpload()] });
  fixture.assemble.mockResolvedValue(new File(["%PDF-1.4\nfictional-new-upload\n"], name));
  fixture.storeUpload.mockResolvedValue({ id: "22222222-2222-4222-8222-222222222222", name, size: name === "other-name.pdf" ? 32 : 33 });
  const response = await chunk(finalizeRequest(name, name === "other-name.pdf" ? 32 : 33));
  expect(response.status).toBe(201);
  expect((await response.json()).id).toBe("22222222-2222-4222-8222-222222222222");
  expect(fixture.assemble).toHaveBeenCalledOnce();
});
