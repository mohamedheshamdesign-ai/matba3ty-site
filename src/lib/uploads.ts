import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { audit, canAcceptRequests, isDemo, mutate, readState, requireCustomerRequests, supabase, type State, type Upload } from "./storage";
import { currentStaff, digest, HttpError } from "./security";
import type { Staff } from "./schema";
import { isPrelaunch } from "./prelaunch";
import { isSafeUploadPath } from "./upload-path";

export function validateFile(
  name: string,
  bytes: Buffer,
  purpose: Upload["purpose"],
) {
  const extension = name.split(".").pop()?.toLowerCase();
  if (bytes.length < 8 || bytes.length > 20 * 1024 * 1024)
    throw new HttpError(400, "راجع البيانات وحاول تاني.");
  const pdf = bytes.subarray(0, 5).toString() === "%PDF-";
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const psd = bytes.subarray(0, 4).toString() === "8BPS";
  const postscript = bytes.subarray(0, 4).toString() === "%!PS";
  const mime =
    extension === "pdf" && pdf
      ? "application/pdf"
      : ["jpg", "jpeg"].includes(extension || "") && jpeg
        ? "image/jpeg"
        : extension === "png" && png
          ? "image/png"
          : extension === "psd" && psd
            ? "image/vnd.adobe.photoshop"
            : extension === "ai" && (pdf || postscript)
              ? "application/postscript"
              : null;
  if (
    !mime ||
    (purpose !== "design" &&
      !["application/pdf", "image/png", "image/jpeg"].includes(mime))
  )
    throw new HttpError(400, "راجع البيانات وحاول تاني.");
  if (
    (pdf || postscript) &&
    /\/(JavaScript|JS|Launch|EmbeddedFile)\b/.test(bytes.toString("latin1"))
  )
    throw new HttpError(400, "راجع البيانات وحاول تاني.");
  return mime;
}
export async function storeUpload(
  file: File,
  purpose: Upload["purpose"],
  sessionHash: string,
  proofActor?: Staff,
) {
  const initialState = await readState();
  if (isPrelaunch() && purpose !== "proof" && !canAcceptRequests(initialState))
    throw new HttpError(503, "استقبال الطلبات غير متاح مؤقتاً.");
  if (purpose === "proof") {
    if (!proofActor) throw new HttpError(403, "راجع صلاحية الحساب.");
    currentStaff(initialState.staff, proofActor, "orders", initialState.authChanges);
  }
  if (file.size > 20 * 1024 * 1024)
    throw new HttpError(400, "راجع البيانات وحاول تاني.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = validateFile(file.name, bytes, purpose);
  const contentHash = createHash("sha256").update(bytes).digest("hex");
  const name = file.name.replace(/[^\p{L}\p{N} ._-]/gu, "_").slice(0, 120);
  const sameFile = (saved: Upload) => saved.sessionHash === sessionHash &&
    saved.purpose === purpose && saved.contentHash === contentHash && saved.name === name && saved.size === bytes.length &&
    !saved.orderId && !saved.quotationId;
  const legacyCandidate = (saved: Upload) => saved.sessionHash === sessionHash && saved.purpose === purpose &&
    saved.contentHash === undefined && saved.name === name && saved.size === bytes.length &&
    !saved.orderId && !saved.quotationId;
  async function finalize(upload: Upload) {
    const authorize = (state: State) => {
      if (isPrelaunch() && purpose !== "proof") {
        try { requireCustomerRequests(state); }
        catch { throw new HttpError(503, "استقبال الطلبات غير متاح مؤقتاً."); }
      }
      if (purpose === "proof") currentStaff(state.staff, proofActor!, "orders", state.authChanges);
    };
    const isRecorded = (state: State) => state.uploads.some(item => item.id === upload.id &&
      item.path === upload.path && item.sessionHash === sessionHash && item.purpose === purpose &&
      item.size === bytes.length && item.contentHash === upload.contentHash &&
      !item.orderId && !item.quotationId) &&
      state.audit.some(item => item.action === "file.uploaded" && item.details === upload.id);
    try {
      await mutate(state => {
        authorize(state);
        const saved = state.uploads.find(item => item.id === upload.id && item.path === upload.path &&
          item.sessionHash === sessionHash && item.purpose === purpose && item.size === bytes.length &&
          item.contentHash === upload.contentHash && !item.orderId && !item.quotationId);
        if (!saved) throw new HttpError(503, "ملف الرفع المحفوظ يحتاج إلى مراجعة.");
        if (!state.audit.some(item => item.action === "file.uploaded" && item.details === upload.id))
          audit(state, purpose === "proof" ? proofActor!.name : "guest", "file.uploaded", upload.id);
      });
    } catch (error) {
      if (error instanceof HttpError && error.status !== 409) throw error;
      const current = await readStateAfterUncertainWrite();
      if (!current) throw new HttpError(503, "تعذّر تأكيد اكتمال رفع الملف. أعد نفس الملف للمحاولة.");
      authorize(current);
      if (!isRecorded(current)) throw new HttpError(503, "تعذّر تأكيد اكتمال رفع الملف. أعد نفس الملف للمحاولة.");
    }
  }
  async function bindLegacyHash(upload: Upload): Promise<Upload> {
    const authorize = (state: State) => {
      if (isPrelaunch() && purpose !== "proof") {
        try { requireCustomerRequests(state); }
        catch { throw new HttpError(503, "استقبال الطلبات غير متاح مؤقتاً."); }
      }
      if (purpose === "proof") currentStaff(state.staff, proofActor!, "orders", state.authChanges);
    };
    try {
      await mutate(state => {
        authorize(state);
        const saved = state.uploads.find(item => item.id === upload.id && item.path === upload.path &&
          item.sessionHash === sessionHash && item.purpose === purpose && item.size === bytes.length &&
          item.contentHash === undefined && !item.orderId && !item.quotationId);
        if (!saved) throw new HttpError(409, "ملف الرفع القديم تغيّر أثناء المحاولة.");
        saved.contentHash = contentHash;
      });
    } catch (error) {
      if (error instanceof HttpError) throw error;
      const current = await readStateAfterUncertainWrite();
      if (!current) throw new HttpError(503, "تعذّر تأكيد سلامة الملف القديم. أعد نفس الملف للمحاولة.");
      authorize(current);
      const saved = current.uploads.find(item => item.id === upload.id && item.path === upload.path &&
        item.sessionHash === sessionHash && item.purpose === purpose && item.size === bytes.length &&
        item.contentHash === contentHash && !item.orderId && !item.quotationId);
      if (!saved) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(503, "تعذّر تأكيد سلامة الملف القديم. أعد نفس الملف للمحاولة.");
      }
    }
    return { ...upload, contentHash };
  }
  async function reuse(upload: Upload) {
    if (!(await verifyOrRepair(upload, bytes, contentHash))) return false;
    const verified = upload.contentHash ? upload : await bindLegacyHash(upload);
    await finalize(verified);
    return { id: verified.id, name: verified.name, size: verified.size };
  }
  const previous = initialState.uploads.find(sameFile);
  if (previous) {
    const result = await reuse(previous);
    if (result) return result;
  }
  for (const legacy of initialState.uploads.filter(legacyCandidate)) {
    const result = await reuse(legacy);
    if (result) return result;
  }
  const id = randomUUID();
  const location = `${sessionHash}/${id}`;
  const record: Upload = {
    ...(isPrelaunch() && { prelaunch: true as const }),
    id,
    sessionHash,
    name,
    size: bytes.length,
    contentHash,
    mime,
    purpose,
    path: location,
    createdAt: new Date().toISOString(),
  };
  let savedId: string;
  try {
    savedId = await mutate((state) => {
      if (isPrelaunch() && purpose !== "proof") {
        try { requireCustomerRequests(state); }
        catch { throw new HttpError(503, "استقبال الطلبات غير متاح مؤقتاً."); }
      }
      if (purpose === "proof") currentStaff(state.staff, proofActor!, "orders", state.authChanges);
      const existing = state.uploads.find(sameFile);
      if (existing) return existing.id;
      state.uploads.push(record);
      return id;
    });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    const current = await readStateAfterUncertainWrite();
    if (!current)
      throw new HttpError(503, "تعذّر التحقق من حفظ محاولة الرفع. أعد نفس الملف لاحقاً.");
    const committed = current.uploads.find(upload => upload.id === id && upload.path === location) ?? current.uploads.find(sameFile);
    if (!committed) throw error;
    savedId = committed.id;
  }
  const current = await readState();
  const reserved = current.uploads.find(upload => upload.id === savedId && upload.sessionHash === sessionHash &&
    upload.purpose === purpose && !upload.orderId && !upload.quotationId);
  if (!reserved) throw new HttpError(503, "تعذّر تأكيد حجز الملف. أعد نفس الملف لاحقاً.");
  if (isPrelaunch() && purpose !== "proof") {
    try { requireCustomerRequests(current); }
    catch { throw new HttpError(503, "استقبال الطلبات غير متاح مؤقتاً."); }
  }
  if (purpose === "proof") currentStaff(current.staff, proofActor!, "orders", current.authChanges);
  if (savedId !== id) {
    const result = await reuse(reserved);
    if (result) return result;
    throw new HttpError(503, "تعذّر تأكيد الملف المحفوظ. أعد نفس الملف لاحقاً.");
  }
  try {
    if (isDemo()) {
      await mkdir(path.dirname(path.join(process.cwd(), ".data", location)), { recursive: true });
      await writeFile(path.join(process.cwd(), ".data", location), bytes, { mode: 0o600 });
    } else {
      const { error } = await supabase().storage.from("private-designs").upload(location, bytes, {
        contentType: "application/octet-stream", upsert: false,
      });
      if (error && !(await storedUploadIsIntact(record, contentHash)))
        throw new Error("Storage did not confirm the reserved object.");
    }
  } catch {
    // The reserved metadata makes an uncertain object write safe to inspect and retry.
    throw new HttpError(503, "تعذّر تأكيد رفع الملف. أعد نفس الملف للمحاولة.");
  }
  if (!(await storedUploadIsIntact(record, contentHash)))
    throw new HttpError(503, "الملف محفوظ للمراجعة. أعد نفس الملف للمحاولة.");
  await finalize(record);
  return { id, name: record.name, size: record.size };
}

async function verifyOrRepair(upload: Upload, bytes: Buffer, expectedHash: string) {
  if (upload.contentHash && upload.contentHash !== expectedHash) return false;
  if (!isSafeUploadPath(upload) || upload.path !== `${upload.sessionHash}/${upload.id}`) return false;
  let saved: Buffer | null = null;
  try {
    if (isDemo()) saved = await readFile(path.join(process.cwd(), ".data", upload.path));
    else {
      const result = await supabase().storage.from("private-designs").download(upload.path);
      if (!result.error && result.data) saved = Buffer.from(await result.data.arrayBuffer());
    }
  } catch { saved = null; }
  if (saved && saved.length === upload.size &&
      createHash("sha256").update(saved).digest("hex") === expectedHash) return true;
  if (upload.contentHash !== expectedHash) return false;
  try {
    if (isDemo()) {
      const target = path.join(process.cwd(), ".data", upload.path);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, bytes, { mode: 0o600 });
      return true;
    }
    const result = await supabase().storage.from("private-designs").upload(upload.path, bytes, {
      contentType: "application/octet-stream", upsert: true,
    });
    return !result.error;
  } catch { return false; }
}

async function readStateAfterUncertainWrite(): Promise<State | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await readState(); }
    catch { /* A later bounded read may resolve a lost acknowledgement. */ }
  }
  return null;
}

async function removeStored(location: string) {
  if (isDemo()) {
    try { await unlink(path.join(process.cwd(), ".data", location)); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new HttpError(503, "تعذّر إكمال تنظيف الملف مؤقتاً.");
    }
    return;
  }
  let removed = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { error } = await supabase().storage.from("private-designs").remove([location]);
      if (!error) { removed = true; break; }
    } catch { /* Retry the same unique path; removal is idempotent. */ }
  }
  if (!removed) throw new HttpError(503, "تعذّر تأكيد تنظيف الملف. اتركه للمراجعة قبل المحاولة تاني.");
}

export async function removeStoredUpload(upload: Upload) {
  if (!isSafeUploadPath(upload) || upload.path !== `${upload.sessionHash}/${upload.id}`)
    throw new HttpError(503, "تعذّر تأكيد تنظيف الملف. اتركه للمراجعة قبل المحاولة تاني.");
  await removeStored(upload.path);
}

export async function copyStoredUploadObject(source: Upload, destination: Upload): Promise<Upload> {
  if (!isSafeUploadPath(source) || source.path !== `${source.sessionHash}/${source.id}` ||
      !isSafeUploadPath(destination) || destination.path !== `${destination.sessionHash}/${destination.id}` ||
      source.path === destination.path || source.purpose !== "design" || destination.purpose !== "design" ||
      !source.contentHash || !/^[a-f0-9]{64}$/.test(source.contentHash) ||
      destination.contentHash !== source.contentHash || destination.size !== source.size)
    throw new HttpError(409, "تعذّر تجهيز ملف إعادة الطلب.");
  let bytes: Buffer;
  try {
    if (isDemo()) bytes = await readFile(path.join(process.cwd(), ".data", source.path));
    else {
      const result = await supabase().storage.from("private-designs").download(source.path);
      if (result.error || !result.data) throw new Error("source missing");
      bytes = Buffer.from(await result.data.arrayBuffer());
    }
  } catch { throw new HttpError(503, "تعذّر قراءة ملف الطلب لإعادة استخدامه."); }
  const contentHash = createHash("sha256").update(bytes).digest("hex");
  if (bytes.length !== source.size || source.contentHash !== contentHash)
    throw new HttpError(503, "ملف الطلب يحتاج إلى مراجعة قبل إعادة استخدامه.");
  const readStoredObject = async (location: string): Promise<Buffer | null> => {
    try {
      if (isDemo()) return await readFile(path.join(process.cwd(), ".data", location));
      const result = await supabase().storage.from("private-designs").download(location);
      return !result.error && result.data ? Buffer.from(await result.data.arrayBuffer()) : null;
    } catch { return null; }
  };
  const matches = (saved: Buffer | null) => !!saved && saved.length === bytes.length &&
    createHash("sha256").update(saved).digest("hex") === contentHash;
  const existing = await readStoredObject(destination.path);
  if (existing && matches(existing)) return { ...destination, size: bytes.length, contentHash };
  if (existing) await removeStored(destination.path);
  try {
    if (isDemo()) {
      await mkdir(path.dirname(path.join(process.cwd(), ".data", destination.path)), { recursive: true });
      await writeFile(path.join(process.cwd(), ".data", destination.path), bytes, { mode: 0o600, flag: "wx" });
    } else {
      const result = await supabase().storage.from("private-designs").upload(destination.path, bytes, {
        contentType: "application/octet-stream", upsert: false,
      });
      if (result.error && !matches(await readStoredObject(destination.path)))
        throw new Error("copy remains unresolved");
    }
    if (!matches(await readStoredObject(destination.path))) throw new Error("copy integrity is unresolved");
  } catch {
    // The caller persists a pending operation and upload record before writing this path.
    // Keep ambiguous bytes discoverable so the same operation can safely resume.
    throw new HttpError(503, "تعذّر تأكيد نسخ ملف إعادة الطلب.");
  }
  return { ...destination, size: bytes.length, contentHash };
}

export async function download(file: Upload) {
  if (!file.sessionHash || !isSafeUploadPath(file) || file.path !== `${file.sessionHash}/${file.id}`)
    throw new HttpError(404, "الملف غير متاح.");
  if (!file.contentHash || !/^[a-f0-9]{64}$/.test(file.contentHash) ||
      !Number.isSafeInteger(file.size) || file.size < 1)
    throw new HttpError(404, "الملف غير متاح.");
  if (isDemo()) {
    const bytes = await readFile(path.join(process.cwd(), ".data", file.path));
    if (bytes.length !== file.size || createHash("sha256").update(bytes).digest("hex") !== file.contentHash)
      throw new HttpError(503, "تعذّر التحقق من سلامة الملف.");
    return { bytes };
  }
  if (!(await storedUploadIsIntact(file, file.contentHash)))
    throw new HttpError(503, "تعذّر التحقق من سلامة الملف.");
  const { data, error } = await supabase()
    .storage.from("private-designs")
    .createSignedUrl(file.path, 60, { download: file.name });
  if (error || !data) throw new HttpError(503, "راجع البيانات وحاول تاني.");
  return { url: data.signedUrl };
}

export async function storedUploadIsIntact(upload: Upload, expectedHash: string) {
  if (upload.contentHash !== expectedHash || !isSafeUploadPath(upload) || upload.path !== `${upload.sessionHash}/${upload.id}`) return false;
  try {
    let bytes: Buffer;
    if (isDemo()) bytes = await readFile(path.join(process.cwd(), ".data", upload.path));
    else {
      const result = await supabase().storage.from("private-designs").download(upload.path);
      if (result.error || !result.data) return false;
      bytes = Buffer.from(await result.data.arrayBuffer());
    }
    return createHash("sha256").update(bytes).digest("hex") === expectedHash && bytes.length === upload.size;
  } catch { return false; }
}

export const chunkSize = 1024 * 1024;
export async function savePart(
  identity: string,
  attemptId: string,
  hash: string,
  index: number,
  file: File,
  purpose: Upload["purpose"],
  proofActor?: Staff,
) {
  const state = await readState();
  if (isPrelaunch() && purpose !== "proof" && !canAcceptRequests(state))
    throw new HttpError(503, "استقبال الطلبات غير متاح مؤقتاً.");
  if (purpose === "proof") {
    if (!proofActor || identity !== digest(proofActor.id)) throw new HttpError(403, "راجع صلاحية الحساب.");
    currentStaff(state.staff, proofActor, "orders", state.authChanges);
  }
  const location = `${identity}/parts/${attemptId}/${purpose}/${hash}/${index}`;
  const bytes = Buffer.from(await file.arrayBuffer());
  const current = await readState();
  if (isPrelaunch() && purpose !== "proof" && !canAcceptRequests(current))
    throw new HttpError(503, "استقبال الطلبات غير متاح مؤقتاً.");
  if (purpose === "proof") {
    if (!proofActor || identity !== digest(proofActor.id)) throw new HttpError(403, "راجع صلاحية الحساب.");
    currentStaff(current.staff, proofActor, "orders", current.authChanges);
  }
  if (isDemo()) {
    const target = path.join(process.cwd(), ".data", location);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, bytes, { mode: 0o600 });
  } else {
    const { error } = await supabase()
      .storage.from("private-designs")
      .upload(location, bytes, {
        contentType: "application/octet-stream",
        upsert: true,
      });
    if (error) throw new HttpError(503, "أعد اختيار الملف لاستكمال الرفع.");
  }
}
export async function assemble(
  identity: string,
  attemptId: string,
  hash: string,
  size: number,
  name: string,
  purpose: Upload["purpose"],
) {
  if (isPrelaunch() && purpose !== "proof" && !canAcceptRequests(await readState()))
    throw new HttpError(503, "استقبال الطلبات غير متاح مؤقتاً.");
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let i = 0; i < Math.ceil(size / chunkSize); i++) {
    const location = `${identity}/parts/${attemptId}/${purpose}/${hash}/${i}`;
    const part = isDemo()
      ? await readFile(path.join(process.cwd(), ".data", location)).catch(
          () => null,
        )
      : (await supabase().storage.from("private-designs").download(location))
          .data;
    if (!part)
      throw new HttpError(409, "أعد اختيار الملف لرفع الأجزاء الناقصة.");
    parts.push(
      new Uint8Array(Buffer.isBuffer(part) ? part : await part.arrayBuffer()),
    );
  }
  const bytes = Buffer.concat(parts);
  if (
    bytes.length !== size ||
    createHash("sha256").update(bytes).digest("hex") !== hash
  )
    throw new HttpError(409, "اختار نفس الملف من جديد.");
  return new File(parts, name);
}

export async function discardParts(identity: string, attemptId: string, purpose: Upload["purpose"], hash: string, size: number) {
  const locations = Array.from({ length: Math.ceil(size / chunkSize) }, (_, index) =>
    `${identity}/parts/${attemptId}/${purpose}/${hash}/${index}`);
  if (isDemo()) {
    await Promise.all(locations.map(async location => {
      try { await unlink(path.join(process.cwd(), ".data", location)); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT")
          throw new HttpError(503, "تعذّر تنظيف أجزاء الملف. أعد المحاولة لاحقاً.");
      }
    }));
    return;
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { error } = await supabase().storage.from("private-designs").remove(locations);
      if (!error) return;
    } catch { /* Retry the same deterministic part paths. */ }
  }
  throw new HttpError(503, "تعذّر تأكيد تنظيف أجزاء الملف. أعد المحاولة لاحقاً.");
}
