import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { State, Upload } from "../src/lib/storage";

const fixture = vi.hoisted(() => {
  class FixtureHttpError extends Error { constructor(public status: number, message: string) { super(message); } }
  return {
    HttpError: FixtureHttpError,
    state: {} as State,
    requestsOpen: true,
    mutationCalls: 0,
    failBeforeCall: -1,
    conflictCall: -1,
    loseAckCall: -1,
    readFailuresAfterAck: 0,
    readFailures: 0,
    copyFailures: 0,
    copyCalls: 0,
    physicalCopyWrites: 0,
    objects: new Map<string, Upload>(),
  };
});

vi.mock("../src/lib/http", () => ({
  body: async (request: Request) => request.json(),
  handle: async (operation: () => Promise<Response>) => {
    try { return await operation(); }
    catch (error) {
      if (error instanceof fixture.HttpError) return Response.json({ error: error.message }, { status: error.status });
      return Response.json({ error: "fictional route failure" }, { status: 503 });
    }
  },
  json: (value: unknown, status = 200) => Response.json(value, { status }),
}));
vi.mock("../src/lib/security", () => ({
  guardOrigin: async () => undefined,
  rateLimit: async () => undefined,
  session: async () => "fictional-buyer-session",
  digest: (value: string) => `digest:${value}`,
  sameHash: (left: string, right: string) => left === right,
  holdsCode: (record: { tokenHash: string }, token: string) => record.tokenHash === `digest:${token}`,
  HttpError: fixture.HttpError,
}));
vi.mock("../src/lib/storage", () => ({
  readState: async () => {
    if (fixture.readFailures > 0) { fixture.readFailures--; throw new Error("fictional state read unavailable"); }
    return structuredClone(fixture.state);
  },
  mutate: async (operation: (state: State) => unknown) => {
    const call = fixture.mutationCalls++;
    const next = structuredClone(fixture.state);
    if (fixture.conflictCall === call) throw new fixture.HttpError(409, "fictional same-key conflict");
    const result = operation(next);
    if (fixture.failBeforeCall === call) throw new Error("fictional mutation rejected before commit");
    fixture.state = next;
    if (fixture.loseAckCall === call) {
      fixture.readFailures = fixture.readFailuresAfterAck;
      throw new Error("fictional ambiguous mutation acknowledgement");
    }
    return result;
  },
  audit: (state: State, actor: string, action: string, details: string) => state.audit.push({
    id: randomUUID(), date: new Date().toISOString(), actor, action, details,
  }),
  canAcceptRequests: () => fixture.requestsOpen,
  requireCustomerRequests: () => { if (!fixture.requestsOpen) throw new Error("fictional paused"); },
}));
vi.mock("../src/lib/orders", () => ({ publicOrder: vi.fn(), transition: vi.fn() }));
vi.mock("../src/lib/pricing", () => ({ publicQuote: () => ({ productName: "Fictional print", options: "Fictional options", quantity: 1, price: "10" }) }));
vi.mock("../src/lib/quotations", () => ({ findQuote: vi.fn() }));
vi.mock("../src/lib/prelaunch", () => ({ isPrelaunch: () => false }));
vi.mock("../src/lib/uploads", () => ({
  copyStoredUploadObject: async (source: Upload, destination: Upload) => {
    fixture.copyCalls++;
    const existing = fixture.objects.get(destination.path);
    if (existing && existing.contentHash === source.contentHash && existing.size === source.size)
      return { ...destination, contentHash: source.contentHash };
    if (existing) fixture.objects.delete(destination.path);
    fixture.physicalCopyWrites++;
    fixture.objects.set(destination.path, { ...destination, contentHash: source.contentHash });
    if (fixture.copyFailures > 0) {
      fixture.copyFailures--;
      throw new fixture.HttpError(503, "fictional object acknowledgement lost");
    }
    return { ...destination, contentHash: source.contentHash };
  },
  storedUploadIsIntact: async () => true,
  download: vi.fn(),
}));
import { PATCH } from "../src/app/api/v1/tracking/route";

beforeEach(() => {
  const uploadId = randomUUID();
  const orderId = randomUUID();
  const sessionHash = "fictional-original-session";
  fixture.state = {
    config: {} as State["config"],
    staff: [],
    orders: [{
      id: orderId, number: "FICTIONAL-1", tokenHash: "digest:fictional-order-token", sessionHash,
      idempotencyKey: randomUUID(), customer: { name: "Fictional buyer", phone: "01000000000", email: "", address: "Fictional address" },
      lines: [{ input: { uploadId, quantity: 1 } }], subtotal: "10", shipping: "0", shippingName: "Fictional delivery",
      discount: "0", total: "10", payment: "cod", paymentVerified: false, status: "new", createdAt: new Date().toISOString(), history: [],
    }],
    uploads: [{
      id: uploadId, sessionHash, path: `${sessionHash}/${uploadId}`, name: "fictional.pdf", size: 20,
      contentHash: "a".repeat(64), mime: "application/pdf", purpose: "design", orderId,
      createdAt: new Date().toISOString(),
    }],
    quotations: [], audit: [], priceHistory: [], reorderOperations: [],
  } as unknown as State;
  fixture.requestsOpen = true;
  fixture.mutationCalls = 0;
  fixture.failBeforeCall = -1;
  fixture.conflictCall = -1;
  fixture.loseAckCall = -1;
  fixture.readFailuresAfterAck = 0;
  fixture.readFailures = 0;
  fixture.copyFailures = 0;
  fixture.copyCalls = 0;
  fixture.physicalCopyWrites = 0;
  fixture.objects.clear();
});
afterEach(() => vi.clearAllMocks());

function request() {
  return new Request("https://fictional.example.invalid/api/v1/tracking", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ number: "FICTIONAL-1", token: "fictional-order-token", action: "reorder",
      reorderKey: "11111111-1111-4111-8111-111111111111" }),
  });
}

test("reorder uses a distinct path and commits copied metadata with the returned cart", async () => {
  const response = await PATCH(request());
  expect(response.status).toBe(200);
  const body = await response.json();
  const upload = fixture.state.uploads.at(-1)!;
  expect(body.items[0].uploadId).toBe(upload.id);
  expect(upload.path).toBe(`${upload.sessionHash}/${upload.id}`);
  expect(upload.path).not.toBe(fixture.state.uploads[0].path);
  expect(fixture.objects.has(upload.path)).toBe(true);
});

test("failed reservation creates no object and the same key can safely retry", async () => {
  fixture.failBeforeCall = 0;
  const response = await PATCH(request());
  expect(response.status).toBe(503);
  expect(fixture.state.uploads).toHaveLength(1);
  expect(fixture.objects.size).toBe(0);
  fixture.failBeforeCall = -1;
  expect((await PATCH(request())).status).toBe(200);
  expect(fixture.state.uploads).toHaveLength(2);
});

test("preserves a reservation conflict status for a same-key concurrent request", async () => {
  fixture.conflictCall = 0;
  expect((await PATCH(request())).status).toBe(409);
  expect(fixture.objects.size).toBe(0);
});

test("preserves a completion conflict and safely retries its reserved object", async () => {
  fixture.conflictCall = 1;
  expect((await PATCH(request())).status).toBe(409);
  expect(fixture.state.reorderOperations![0].phase).toBe("copying");
  expect(fixture.objects.size).toBe(1);
  expect(fixture.physicalCopyWrites).toBe(1);
  fixture.conflictCall = -1;
  expect((await PATCH(request())).status).toBe(200);
  expect(fixture.state.reorderOperations![0].phase).toBe("complete");
  expect(fixture.physicalCopyWrites).toBe(1);
});

test("lost state acknowledgement returns the committed reorder without deleting its object", async () => {
  fixture.loseAckCall = 1;
  const response = await PATCH(request());
  expect(response.status).toBe(200);
  expect(fixture.state.uploads).toHaveLength(2);
  expect(fixture.objects.size).toBe(1);
});

test("uncertain completed response can be retried without new copies or duplicate audit", async () => {
  fixture.loseAckCall = 1;
  fixture.readFailuresAfterAck = 3;
  const response = await PATCH(request());
  expect(response.status).toBe(503);
  expect(fixture.state.uploads).toHaveLength(2);
  expect(fixture.objects.size).toBe(1);
  const originalKey = fixture.state.reorderOperations![0].items[0].key;
  const retry = await PATCH(request());
  expect(retry.status).toBe(200);
  expect((await retry.json()).items[0].key).toBe(originalKey);
  expect(fixture.state.uploads).toHaveLength(2);
  expect(fixture.copyCalls).toBe(2);
  expect(fixture.physicalCopyWrites).toBe(1);
  expect(fixture.state.audit.filter(item => item.action === "cart.reordered")).toHaveLength(1);
});

test("ambiguous object copy remains recorded and the same operation resumes", async () => {
  fixture.copyFailures = 1;
  const response = await PATCH(request());
  expect(response.status).toBe(503);
  expect(fixture.state.uploads).toHaveLength(1);
  expect(fixture.state.reorderOperations![0].copies).toHaveLength(1);
  expect(fixture.state.reorderOperations![0].phase).toBe("copying");
  expect(fixture.objects.size).toBe(1);
  const retry = await PATCH(request());
  expect(retry.status).toBe(200);
  expect(fixture.state.uploads).toHaveLength(2);
  expect(fixture.state.reorderOperations![0].phase).toBe("complete");
  expect(fixture.state.audit.filter(item => item.action === "cart.reordered")).toHaveLength(1);
});

test("reorder recovery refuses a reserved destination hash that no longer matches its source", async () => {
  fixture.copyFailures = 1;
  expect((await PATCH(request())).status).toBe(503);
  const operation = fixture.state.reorderOperations![0];
  operation.copies[0].contentHash = "b".repeat(64);
  fixture.copyFailures = 0;
  expect((await PATCH(request())).status).toBe(503);
  expect(fixture.state.reorderOperations![0].phase).toBe("copying");
  expect(fixture.state.uploads).toHaveLength(1);
});

test("reorder recovery refuses a destination reserved by another pending operation", async () => {
  fixture.copyFailures = 1;
  expect((await PATCH(request())).status).toBe(503);
  const original = fixture.state.reorderOperations![0];
  fixture.state.reorderOperations!.push({
    ...structuredClone(original), keyHash: "digest:second-operation", requestHash: "digest:other-request",
  });
  const writesBeforeRetry = fixture.physicalCopyWrites;
  expect((await PATCH(request())).status).toBe(409);
  expect(fixture.physicalCopyWrites).toBe(writesBeforeRetry);
  expect(fixture.state.uploads).toHaveLength(1);
});

test.each(["missing", "corrupt"] as const)("completed same-key retry verifies and repairs a %s private copy", async condition => {
  const first = await PATCH(request());
  expect(first.status).toBe(200);
  const copy = fixture.state.reorderOperations![0].copies[0];
  if (condition === "missing") fixture.objects.delete(copy.path);
  else fixture.objects.set(copy.path, { ...copy, contentHash: "b".repeat(64) });
  const retry = await PATCH(request());
  expect(retry.status).toBe(200);
  expect(fixture.objects.get(copy.path)?.contentHash).toBe(fixture.state.uploads.at(-1)?.contentHash);
  expect(fixture.state.uploads).toHaveLength(2);
  expect(fixture.copyCalls).toBe(2);
  expect(fixture.physicalCopyWrites).toBe(2);
});

test("concurrent identical reorder requests share the same operation and item IDs", async () => {
  const [first, second] = await Promise.all([PATCH(request()), PATCH(request())]);
  expect(first.status).toBe(200);
  expect(second.status).toBe(200);
  expect((await first.json()).items[0].key).toBe((await second.json()).items[0].key);
  expect(fixture.state.uploads).toHaveLength(2);
  expect(fixture.state.reorderOperations).toHaveLength(1);
  expect(fixture.state.audit.filter(item => item.action === "cart.reordered")).toHaveLength(1);
});
