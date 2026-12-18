import { createHash, randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Upload } from "../src/lib/storage";
import { digest } from "../src/lib/security";

const fixture = vi.hoisted(() => ({
  uploads: [] as Upload[],
  audit: [] as Array<Record<string, unknown>>,
  objects: new Map<string, Buffer>(),
  staff: [] as Array<{ id: string; name: string; role: "owner"; permissions: never[]; active: boolean }>,
  revokeBeforeCommit: false,
  uploadCalls: 0,
  removeCalls: 0,
  removeFailures: 0,
  removeFailsWithoutCommit: 0,
  mutationCalls: 0,
  mutationResponseLost: false,
  mutationResponseLostCall: -1,
  mutationFailsBeforeCommit: false,
  readFailures: 0,
  readFailuresAfterMutation: 0,
  uploadResponseLost: false,
  uploadFailsWithoutCommit: false,
  signedUrlCalls: 0,
  bindConflictAfterCommitCall: -1,
  attachBeforeMutationCall: -1,
}));
vi.mock("../src/lib/storage", async load => ({
  ...await load<typeof import("../src/lib/storage")>(),
  isDemo: () => false,
  canAcceptRequests: () => true,
  readState: async () => {
    if (fixture.readFailures > 0) { fixture.readFailures--; throw new Error("fictional transient state read failure"); }
    return { uploads: structuredClone(fixture.uploads), staff: structuredClone(fixture.staff),
      authChanges: [], audit: structuredClone(fixture.audit) };
  },
  supabase: () => ({ storage: { from: () => ({
    upload: async (location: string, bytes: Buffer) => {
      fixture.uploadCalls++;
      if (fixture.uploadFailsWithoutCommit) return { error: { message: "fictional upload failed before commit" } };
      fixture.objects.set(location, Buffer.from(bytes));
      if (fixture.uploadResponseLost) return { error: { message: "fictional lost storage acknowledgement" } };
      return { error: null };
    },
    download: async (location: string) => {
      const bytes = fixture.objects.get(location);
      return bytes ? { data: new Blob([Uint8Array.from(bytes)]), error: null } : { data: null, error: { message: "missing" } };
    },
    remove: async (paths: string[]) => {
      fixture.removeCalls++;
      if (fixture.removeFailures > 0) {
        fixture.removeFailures--;
        paths.forEach(location => fixture.objects.delete(location));
        return { data: null, error: { message: "fictional cleanup acknowledgement failure" } };
      }
      if (fixture.removeFailsWithoutCommit > 0) {
        fixture.removeFailsWithoutCommit--;
        return { data: null, error: { message: "fictional cleanup failure before commit" } };
      }
      paths.forEach(location => fixture.objects.delete(location));
      return { data: [], error: null };
    },
    createSignedUrl: async () => {
      fixture.signedUrlCalls++;
      return { data: { signedUrl: "https://fictional.example.invalid/private-proof" }, error: null };
    },
  }) } }),
  mutate: async (operation: (state: unknown) => unknown) => {
    fixture.mutationCalls++;
    const call = fixture.mutationCalls - 1;
    if (fixture.attachBeforeMutationCall === call && fixture.uploads[0])
      fixture.uploads[0].orderId = randomUUID();
    if (fixture.revokeBeforeCommit) fixture.staff[0].active = false;
    if (fixture.mutationFailsBeforeCommit) throw new Error("fictional state write failed before commit");
    const result = operation({ uploads: fixture.uploads, staff: fixture.staff, authChanges: [], audit: fixture.audit });
    if (fixture.bindConflictAfterCommitCall === call)
      throw Object.assign(new Error("fictional concurrent hash-binding conflict"), { status: 409 });
    if (fixture.mutationResponseLost || fixture.mutationResponseLostCall === fixture.mutationCalls - 1) {
      fixture.readFailures = Math.max(fixture.readFailures, fixture.readFailuresAfterMutation || 2);
      throw new Error("fictional lost state acknowledgement after commit");
    }
    return result;
  },
}));
import { copyStoredUploadObject, discardParts, download, savePart, storeUpload, storedUploadIsIntact } from "../src/lib/uploads";

beforeEach(() => {
  fixture.uploads = [];
  fixture.audit = [];
  fixture.objects.clear();
  fixture.uploadCalls = 0;
  fixture.removeCalls = 0;
  fixture.removeFailures = 0;
  fixture.removeFailsWithoutCommit = 0;
  fixture.mutationCalls = 0;
  fixture.mutationResponseLost = false;
  fixture.mutationResponseLostCall = -1;
  fixture.mutationFailsBeforeCommit = false;
  fixture.readFailures = 0;
  fixture.readFailuresAfterMutation = 0;
  fixture.uploadResponseLost = false;
  fixture.uploadFailsWithoutCommit = false;
  fixture.signedUrlCalls = 0;
  fixture.bindConflictAfterCommitCall = -1;
  fixture.attachBeforeMutationCall = -1;
  fixture.revokeBeforeCommit = false;
  fixture.staff = [{ id: randomUUID(), name: "Fictional owner", role: "owner", permissions: [], active: true }];
});
afterEach(() => { vi.unstubAllEnvs(); });

const actor = () => ({ ...fixture.staff[0] });
const ownerDigest = "c".repeat(64);
const proof = () => new File(["%PDF-1.4\n% Fictional content only\n%%EOF\n"], "fictional-proof.pdf");

test.each([false, true])("upload provenance is server-owned in public mode %s and bytes remain unchanged", async publicMode => {
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", String(publicMode));
  const bytes = Buffer.from(await proof().arrayBuffer());
  const result = await storeUpload(proof(), "proof", ownerDigest, actor());
  expect(fixture.uploads).toHaveLength(1);
  expect(fixture.uploads[0].prelaunch).toBe(publicMode ? true : undefined);
  expect(fixture.uploads[0].sessionHash).toBe(ownerDigest);
  expect(fixture.uploads[0].contentHash).toBeTruthy();
  expect(fixture.objects.get(fixture.uploads[0].path)).toEqual(bytes);
  expect(Object.keys(result).sort()).toEqual(["id", "name", "size"]);
  expect(fixture.uploads[0].id).toBe(result.id);
});

test("staff authorization is rechecked at proof metadata commit", async () => {
  fixture.revokeBeforeCommit = true;
  await expect(storeUpload(proof(), "proof", ownerDigest, actor())).rejects.toMatchObject({ status: 403 });
  expect(fixture.uploads).toEqual([]);
  expect(fixture.objects.size).toBe(0);
});

test("proof part storage rechecks staff permission at the object boundary", async () => {
  const proofActor = actor();
  const identity = digest(proofActor.id);
  const attemptId = "33333333-3333-4333-8333-333333333333";
  const hash = "f".repeat(64);
  const part = new File(["fictional-proof-part"], "proof.pdf");
  await savePart(identity, attemptId, hash, 0, part, "proof", proofActor);
  const partPath = `${identity}/parts/${attemptId}/proof/${hash}/0`;
  expect(fixture.objects.has(partPath)).toBe(true);
  fixture.staff[0].active = false;
  await expect(savePart(identity, attemptId, hash, 1, part, "proof", proofActor)).rejects.toMatchObject({ status: 403 });
  expect(fixture.objects.has(`${identity}/parts/${attemptId}/proof/${hash}/1`)).toBe(false);
});

test("proof part permission revoked during async file read blocks the object write", async () => {
  const proofActor = actor();
  const identity = digest(proofActor.id);
  let releaseRead!: (value: ArrayBuffer) => void;
  let signalRead!: () => void;
  const readStarted = new Promise<void>(resolve => { signalRead = resolve; });
  const delayedFile = {
    arrayBuffer: () => new Promise<ArrayBuffer>(resolve => {
      releaseRead = resolve;
      signalRead();
    }),
  } as File;
  const writesBefore = fixture.uploadCalls;
  const saving = savePart(identity, "55555555-5555-4555-8555-555555555555", "a".repeat(64), 0,
    delayedFile, "proof", proofActor);
  await readStarted;
  fixture.staff[0].active = false;
  releaseRead(await new File(["fictional-proof-part"], "proof.pdf").arrayBuffer());
  await expect(saving).rejects.toMatchObject({ status: 403 });
  expect(fixture.uploadCalls).toBe(writesBefore);
  expect(fixture.objects.size).toBe(0);
});

test("retry repairs a missing referenced object before returning its upload ID", async () => {
  const file = proof();
  const saved = await storeUpload(file, "proof", ownerDigest, actor());
  fixture.objects.clear();
  const retry = await storeUpload(file, "proof", ownerDigest, actor());
  expect(retry.id).toBe(saved.id);
  expect(fixture.uploads).toHaveLength(1);
  expect(fixture.objects.get(fixture.uploads[0].path)).toEqual(Buffer.from(await file.arrayBuffer()));
});

test("finalization retry trusts only intact bytes at the exact private object path", async () => {
  const file = proof();
  await storeUpload(file, "proof", ownerDigest, actor());
  const saved = fixture.uploads[0];
  expect(await storedUploadIsIntact(saved, saved.contentHash!)).toBe(true);
  fixture.objects.set(saved.path, Buffer.from("%PDF-1.4\nFictional altered bytes\n"));
  expect(await storedUploadIsIntact(saved, saved.contentHash!)).toBe(false);
  fixture.objects.delete(saved.path);
  expect(await storedUploadIsIntact(saved, saved.contentHash!)).toBe(false);
});

test("legacy matching upload without a content hash is reused only after byte verification", async () => {
  const file = proof();
  const bytes = Buffer.from(await file.arrayBuffer());
  const id = randomUUID();
  const path = `${ownerDigest}/${id}`;
  fixture.objects.set(path, bytes);
  fixture.uploads.push({ id, sessionHash: ownerDigest, name: file.name, size: bytes.length,
    mime: "application/pdf", purpose: "proof", path, createdAt: new Date().toISOString() });
  const saved = await storeUpload(file, "proof", ownerDigest, actor());
  expect(saved.id).toBe(id);
  expect(fixture.uploads).toHaveLength(1);
  expect(fixture.uploads[0].contentHash).toBe(createHash("sha256").update(bytes).digest("hex"));
  expect(fixture.uploadCalls).toBe(0);
  const result = await download(fixture.uploads[0]);
  expect("url" in result).toBe(true);
  expect(fixture.signedUrlCalls).toBe(1);
});

test("concurrent legacy hash binding accepts the exact committed hash after a lost conflict", async () => {
  const file = proof();
  const bytes = Buffer.from(await file.arrayBuffer());
  const id = randomUUID();
  const path = `${ownerDigest}/${id}`;
  fixture.objects.set(path, bytes);
  fixture.uploads.push({ id, sessionHash: ownerDigest, name: file.name, size: bytes.length,
    mime: "application/pdf", purpose: "proof", path, createdAt: new Date().toISOString() });
  fixture.bindConflictAfterCommitCall = 0;
  const saved = await storeUpload(file, "proof", ownerDigest, actor());
  expect(saved.id).toBe(id);
  expect(fixture.uploads[0].contentHash).toBe(createHash("sha256").update(bytes).digest("hex"));
  expect(fixture.audit.filter(item => item.action === "file.uploaded")).toHaveLength(1);
});

test("legacy hash binding does not return an upload that becomes attached before finalization", async () => {
  const file = proof();
  const bytes = Buffer.from(await file.arrayBuffer());
  const id = randomUUID();
  const path = `${ownerDigest}/${id}`;
  fixture.objects.set(path, bytes);
  fixture.uploads.push({ id, sessionHash: ownerDigest, name: file.name, size: bytes.length,
    mime: "application/pdf", purpose: "proof", path, createdAt: new Date().toISOString() });
  fixture.attachBeforeMutationCall = 1;
  await expect(storeUpload(file, "proof", ownerDigest, actor())).rejects.toMatchObject({ status: 503 });
  expect(fixture.uploads[0].contentHash).toBeTruthy();
  expect(fixture.uploads[0].orderId).toBeTruthy();
  expect(fixture.audit).toHaveLength(0);
});

test("lost state acknowledgement is reconciled after bounded transient reads without replaying metadata", async () => {
  fixture.mutationResponseLost = true;
  const result = await storeUpload(proof(), "proof", ownerDigest, actor());
  expect(fixture.mutationCalls).toBe(2);
  expect(fixture.uploads).toHaveLength(1);
  expect(result.id).toBe(fixture.uploads[0].id);
  expect(fixture.objects.size).toBe(1);
});

test("unresolved finalization readback keeps reserved metadata and verified bytes for retry", async () => {
  fixture.mutationResponseLostCall = 1;
  fixture.readFailuresAfterMutation = 3;
  await expect(storeUpload(proof(), "proof", ownerDigest, actor())).rejects.toMatchObject({ status: 503 });
  expect(fixture.uploads).toHaveLength(1);
  expect(fixture.objects.size).toBe(1);
  expect(fixture.removeCalls).toBe(0);
  fixture.readFailures = 0;
  expect((await storeUpload(proof(), "proof", ownerDigest, actor())).id).toBe(fixture.uploads[0].id);
  expect(fixture.audit.filter(item => item.action === "file.uploaded")).toHaveLength(1);
});

test("confirmed reservation failure writes no object and needs no cleanup", async () => {
  fixture.mutationFailsBeforeCommit = true;
  await expect(storeUpload(proof(), "proof", ownerDigest, actor())).rejects.toThrow("fictional state write failed before commit");
  expect(fixture.mutationCalls).toBe(1);
  expect(fixture.uploads).toEqual([]);
  expect(fixture.uploadCalls).toBe(0);
  expect(fixture.removeCalls).toBe(0);
  expect(fixture.objects.size).toBe(0);
});

test("storage response loss verifies committed bytes and retries a missing reserved object", async () => {
  fixture.uploadResponseLost = true;
  const committed = await storeUpload(proof(), "proof", ownerDigest, actor());
  expect(committed.id).toBe(fixture.uploads[0].id);
  expect(fixture.removeCalls).toBe(0);
  expect(fixture.objects.size).toBe(1);
  fixture.uploadResponseLost = false;
  fixture.uploadFailsWithoutCommit = true;
  fixture.uploads = [];
  fixture.audit = [];
  fixture.objects.clear();
  await expect(storeUpload(proof(), "proof", ownerDigest, actor())).rejects.toMatchObject({ status: 503 });
  expect(fixture.uploads).toHaveLength(1);
  expect(fixture.objects.size).toBe(0);
  expect(fixture.removeCalls).toBe(0);
  fixture.uploadFailsWithoutCommit = false;
  const retried = await storeUpload(proof(), "proof", ownerDigest, actor());
  expect(retried.id).toBe(fixture.uploads[0].id);
  expect(fixture.objects.size).toBe(1);
});

test("identical bytes attached to an existing order receive a separate upload path", async () => {
  const file = proof();
  const first = await storeUpload(file, "proof", ownerDigest, actor());
  fixture.uploads[0].orderId = randomUUID();
  const second = await storeUpload(file, "proof", ownerDigest, actor());
  expect(second.id).not.toBe(first.id);
  expect(fixture.uploads).toHaveLength(2);
  expect(fixture.uploads[0].path).not.toBe(fixture.uploads[1].path);
});

test("parallel chunk attempts with identical bytes keep independent parts and cleanup", async () => {
  const identity = ownerDigest;
  const hash = "d".repeat(64);
  const first = "11111111-1111-4111-8111-111111111111";
  const second = "22222222-2222-4222-8222-222222222222";
  const part = new File(["fictional-chunk"], "part.bin");
  await savePart(identity, first, hash, 0, part, "design");
  await savePart(identity, second, hash, 0, part, "design");
  await discardParts(identity, first, "design", hash, part.size);
  expect(fixture.objects.has(`${identity}/parts/${first}/design/${hash}/0`)).toBe(false);
  expect(fixture.objects.get(`${identity}/parts/${second}/design/${hash}/0`)).toEqual(Buffer.from(await part.arrayBuffer()));
});

test("chunk parts from different purposes cannot collide under a reused attempt ID", async () => {
  const proofActor = actor();
  const identity = digest(proofActor.id);
  const attemptId = "44444444-4444-4444-8444-444444444444";
  const hash = "9".repeat(64);
  const part = new File(["fictional-shared-bytes"], "part.pdf");
  await savePart(identity, attemptId, hash, 0, part, "design");
  await savePart(identity, attemptId, hash, 0, part, "proof", proofActor);
  await discardParts(identity, attemptId, "design", hash, part.size);
  expect(fixture.objects.has(`${identity}/parts/${attemptId}/design/${hash}/0`)).toBe(false);
  expect(fixture.objects.get(`${identity}/parts/${attemptId}/proof/${hash}/0`)).toEqual(Buffer.from(await part.arrayBuffer()));
});

test("reorder object copy creates a new bound path with verified original bytes", async () => {
  const sourceFile = proof();
  await storeUpload(sourceFile, "design", ownerDigest, actor());
  const source = fixture.uploads[0];
  const id = randomUUID();
  const newBuyerDigest = "e".repeat(64);
  const destination = { ...source, id, sessionHash: newBuyerDigest, path: `${newBuyerDigest}/${id}`,
    orderId: undefined, quotationId: undefined };
  const saved = await copyStoredUploadObject(source, destination);
  expect(saved.path).not.toBe(source.path);
  expect(saved.contentHash).toBe(source.contentHash);
  expect(fixture.objects.get(saved.path)).toEqual(fixture.objects.get(source.path));
});

test("reorder refuses same-size legacy artwork without a trustworthy source hash", async () => {
  const sourceFile = proof();
  await storeUpload(sourceFile, "design", ownerDigest, actor());
  const source = fixture.uploads[0];
  const id = randomUUID();
  const newBuyerDigest = "e".repeat(64);
  const destination = { ...source, id, sessionHash: newBuyerDigest, path: `${newBuyerDigest}/${id}`,
    orderId: undefined, quotationId: undefined };
  source.contentHash = undefined;
  const original = fixture.objects.get(source.path)!;
  fixture.objects.set(source.path, Buffer.from(original.map((value, index) => index === 8 ? value ^ 1 : value)));
  await expect(copyStoredUploadObject(source, destination)).rejects.toMatchObject({ status: 409 });
  expect(fixture.objects.has(destination.path)).toBe(false);
});

test("legacy unbound paths cannot receive private signed download URLs", async () => {
  const legacy = { id: randomUUID(), path: "legacy/order/proof.pdf", name: "fictional.pdf", size: 20,
    mime: "application/pdf", purpose: "proof" as const, orderId: randomUUID(), createdAt: new Date().toISOString() } as Upload;
  await expect(download(legacy)).rejects.toMatchObject({ status: 404 });
});

test("canonical hashless legacy files cannot receive private signed download URLs", async () => {
  const id = randomUUID();
  const legacy = { id, sessionHash: ownerDigest, path: `${ownerDigest}/${id}`, name: "fictional.pdf", size: 20,
    mime: "application/pdf", purpose: "proof" as const, orderId: randomUUID(), createdAt: new Date().toISOString() };
  fixture.objects.set(legacy.path, Buffer.from("fictional legacy proof bytes"));
  await expect(download(legacy)).rejects.toMatchObject({ status: 404 });
  expect(fixture.signedUrlCalls).toBe(0);
});

test("corrupt proof bytes are rejected before requesting a signed download URL", async () => {
  const saved = await storeUpload(proof(), "proof", ownerDigest, actor());
  const upload = fixture.uploads.find(item => item.id === saved.id)!;
  fixture.objects.set(upload.path, Buffer.from("fictional corrupted bytes"));
  await expect(download(upload)).rejects.toMatchObject({ status: 503 });
  expect(fixture.signedUrlCalls).toBe(0);
});
