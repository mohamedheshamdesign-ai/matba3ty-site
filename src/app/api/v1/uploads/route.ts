import { handle, json } from "@/lib/http";
import { digest, guardOrigin, HttpError, rateLimit, session, staff } from "@/lib/security";
import { assemble, chunkSize, discardParts, savePart, storeUpload, storedUploadIsIntact } from "@/lib/uploads";
import { canAcceptRequests, readState, type Upload } from "@/lib/storage";
import { z } from "zod";
import { isStaging } from "@/lib/staging";
import { isPrelaunch } from "@/lib/prelaunch";

async function allowStaffProofToReachPurpose() {
  if (!isPrelaunch() || canAcceptRequests(await readState())) return;
  try { await staff("orders"); }
  catch { throw new HttpError(503, "استقبال الطلبات متوقف مؤقتًا."); }
}

async function requireOpenCustomerUpload(purpose: "design" | "receipt" | "proof") {
  if (isPrelaunch() && purpose !== "proof" && !canAcceptRequests(await readState()))
    throw new HttpError(503, "استقبال الطلبات متوقف مؤقتًا.");
}

export async function PUT(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("parts", 500, 3600);
    await allowStaffProofToReachPurpose();
    const length = Number(request.headers.get("content-length"));
    if (!length || length > chunkSize + 4096)
      throw new HttpError(413, "حجم الجزء غير مناسب.");
    const form = await request.formData();
      const { attemptId, hash, size, index, name, purpose } = z
      .object({
        attemptId: z.uuid(),
        hash: z.string().regex(/^[a-f0-9]{64}$/),
        size: z.coerce
          .number()
          .int()
          .min(8)
          .max(20 * chunkSize),
        index: z.coerce.number().int().min(0).max(20),
        name: z.string().min(1).max(255),
        purpose: z.enum(["design", "receipt", "proof"]),
      })
      .parse(Object.fromEntries(form));
    if ((isStaging() || isPrelaunch()) && purpose === "receipt") throw new HttpError(403, "رفع الإيصالات متوقف.");
    await requireOpenCustomerUpload(purpose);
    const proofActor = purpose === "proof" ? await staff("orders") : undefined;
    const identity = proofActor ? digest(proofActor.id) : await session(true, true);
    await rateLimit("upload-parts", 450, 3600, identity);
    if (index === Math.ceil(size / chunkSize)) {
      await rateLimit("upload", 30, 3600, identity);
      const existing = (await readState()).uploads.find((upload: Upload) =>
        upload.sessionHash === identity && upload.purpose === purpose &&
        upload.contentHash === hash && upload.size === size &&
        upload.name === name.replace(/[^\p{L}\p{N} ._-]/gu, "_").slice(0, 120) &&
        !upload.orderId && !upload.quotationId);
      if (existing && existing.path === `${identity}/${existing.id}` &&
        await storedUploadIsIntact(existing, hash)) {
        await discardParts(identity, attemptId, purpose, hash, size);
        return json({ id: existing.id, name: existing.name, size: existing.size }, 201);
      }
      const saved = await storeUpload(
        await assemble(identity, attemptId, hash, size, name, purpose),
        purpose,
        identity,
        proofActor,
      );
      await discardParts(identity, attemptId, purpose, hash, size);
      return json(saved, 201);
    }
    const file = form.get("file");
    if (
      !(file instanceof File) ||
      file.size !== Math.min(chunkSize, size - index * chunkSize)
    )
      throw new HttpError(400, "راجع الملف.");
    await savePart(identity, attemptId, hash, index, file, purpose, proofActor);
    return json({ next: index + 1 });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("upload-ip", 60, 3600);
    await allowStaffProofToReachPurpose();
    const declared = Number(request.headers.get("content-length") || 0);
    if (declared > 21 * 1024 * 1024 || declared <= 0)
      throw new HttpError(413, "راجع البيانات وحاول تاني.");
    const form = await request.formData();
    const file = form.get("file");
    const purpose = form.get("purpose");
    if ((isStaging() || isPrelaunch()) && purpose === "receipt") throw new HttpError(403, "رفع الإيصالات متوقف.");
    if (
      !(file instanceof File) ||
      !["design", "receipt", "proof"].includes(String(purpose))
    )
      throw new HttpError(400, "راجع البيانات وحاول تاني.");
    const uploadPurpose = purpose as "design" | "receipt" | "proof";
    await requireOpenCustomerUpload(uploadPurpose);
    const proofActor = uploadPurpose === "proof" ? await staff("orders") : undefined;
    const identity = proofActor ? digest(proofActor.id) : await session(true, true);
    await rateLimit("upload", 15, 3600, identity);
    return json(
      await storeUpload(
        file,
        uploadPurpose,
        identity,
        proofActor,
      ),
      201,
    );
  });
}
