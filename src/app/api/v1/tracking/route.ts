import { after } from "next/server";
import { body, handle, json } from "@/lib/http";
import { notifyOwner } from "@/lib/notifications";
import { digest, guardOrigin, HttpError, rateLimit, session } from "@/lib/security";
import { audit, mutate, readState, type ReorderOperation, type State } from "@/lib/storage";
import { publicOrder } from "@/lib/orders";
import {
  customerAction,
  decisionInput,
  prepareReorderUploads,
  reorderItems,
  trackedOrder,
  trackingInput,
  type Decision,
} from "@/lib/tracking";
import { copyStoredUploadObject, download, storedUploadIsIntact } from "@/lib/uploads";

async function readAfterUncertainMutation(): Promise<State | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await readState(); }
    catch { /* Keep copied objects while the state write remains uncertain. */ }
  }
  return null;
}

function reorderHashes(input: Decision, identity: string) {
  const requestHash = digest(JSON.stringify({
    number: input.number,
    token: digest(input.token),
    sourceQuote: input.sourceQuote ? {
      number: input.sourceQuote.number,
      token: digest(input.sourceQuote.token),
    } : null,
  }));
  return { keyHash: digest(`${identity}:${input.reorderKey}`), requestHash };
}

function checkedReorderOperation(
  state: State,
  input: Decision,
  identity: string,
  orderId: string,
  keyHash: string,
  requestHash: string,
): ReorderOperation | undefined {
  const operation = state.reorderOperations?.find(item => item.keyHash === keyHash);
  if (!operation) return undefined;
  const order = state.orders.find(item => item.id === orderId);
  if (operation.sessionHash !== identity || operation.orderId !== orderId || operation.requestHash !== requestHash ||
      !order || JSON.stringify(operation.sourceUploadIds) !== JSON.stringify(order.lines.map(line => line.input.uploadId)) ||
      operation.sourceUploadIds.length !== operation.uploadIds.length ||
      operation.uploadIds.length !== operation.items.length ||
      operation.uploadIds.length !== operation.copies.length ||
      new Set(operation.uploadIds).size !== operation.uploadIds.length)
    throw new HttpError(409, "مفتاح إعادة الطلب مستخدم لطلب مختلف.");
  for (let index = 0; index < operation.uploadIds.length; index++) {
    const copy = operation.copies[index];
    if (operation.items[index].uploadId !== operation.uploadIds[index] || copy.id !== operation.uploadIds[index] ||
        copy.sessionHash !== identity || copy.path !== `${identity}/${copy.id}` || copy.purpose !== "design" ||
        !copy.contentHash || !/^[a-f0-9]{64}$/.test(copy.contentHash) || copy.orderId || copy.quotationId)
      throw new HttpError(409, "بيانات إعادة الطلب تحتاج إلى مراجعة.");
  }
  if (input.action !== "reorder") throw new HttpError(400, "راجع الطلب.");
  return operation;
}

async function ensureReorderObjects(state: State, operation: ReorderOperation, identity: string) {
  for (let index = 0; index < operation.uploadIds.length; index++) {
    const source = state.uploads.find(file =>
      file.id === operation.sourceUploadIds[index] && file.orderId === operation.orderId && file.purpose === "design");
    const planned = operation.copies[index];
    const saved = operation.phase === "complete"
      ? state.uploads.find(file => file.id === operation.uploadIds[index])
      : planned;
    const destinationReferences = state.uploads.filter(file =>
      file.id === planned.id || file.path === planned.path);
    const otherOperationUsesDestination = (state.reorderOperations ?? []).some(candidate =>
      candidate.keyHash !== operation.keyHash && candidate.copies.some(copy =>
        copy.id === planned.id || copy.path === planned.path));
    if (otherOperationUsesDestination ||
        (operation.phase === "copying" && destinationReferences.length > 0) ||
        (operation.phase === "complete" && (destinationReferences.length !== 1 ||
          destinationReferences[0].id !== planned.id || destinationReferences[0].path !== planned.path)))
      throw new HttpError(409, "ملف إعادة الطلب مستخدم بالفعل. راجع حالة الطلب.");
    if (!source || !saved || saved.id !== planned.id || saved.sessionHash !== identity ||
        saved.path !== planned.path || saved.contentHash !== planned.contentHash || saved.size !== planned.size ||
        planned.contentHash !== source.contentHash || planned.size !== source.size ||
        saved.purpose !== "design" || saved.orderId || saved.quotationId)
      throw new HttpError(503, "ملفات إعادة الطلب تحتاج إلى مراجعة.");
    await copyStoredUploadObject(source, saved);
  }
}

async function reorder(input: Decision, identity: string) {
  if (input.action !== "reorder" || !input.reorderKey)
    throw new HttpError(400, "راجع الطلب.");
  const initial = await readState();
  const originalOrder = trackedOrder(initial, input, identity, true);
  const { keyHash, requestHash } = reorderHashes(input, identity);
  let operation = checkedReorderOperation(initial, input, identity, originalOrder.id, keyHash, requestHash);

  if (operation?.phase === "complete") {
    await ensureReorderObjects(initial, operation, identity);
    return json({ items: operation.items });
  }
  if (!operation) {
    const plan = prepareReorderUploads(initial, input, identity);
    for (const { source } of plan.values()) {
      if (!source.contentHash || !(await storedUploadIsIntact(source, source.contentHash)))
        throw new HttpError(409, "ملف الطلب يحتاج إلى رفع جديد قبل إعادة الطلب.");
    }
    try {
      operation = await mutate(state => {
        const currentOrder = trackedOrder(state, input, identity, true);
        if (currentOrder.id !== originalOrder.id) throw new HttpError(409, "حدّث الطلب قبل إعادة المحاولة.");
        const existing = checkedReorderOperation(state, input, identity, currentOrder.id, keyHash, requestHash);
        if (existing) return existing;
        const items = reorderItems(state, input, identity, plan);
        const copies = [...plan.values()].map(entry => entry.copy);
        const reserved: ReorderOperation = {
          keyHash,
          requestHash,
          sessionHash: identity,
          orderId: currentOrder.id,
          sourceUploadIds: currentOrder.lines.map(line => line.input.uploadId!),
          uploadIds: items.map(item => item.uploadId!),
          copies,
          items,
          phase: "copying",
          createdAt: new Date().toISOString(),
        };
        state.reorderOperations ??= [];
        state.reorderOperations.push(reserved);
        return reserved;
      });
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(503, "تعذّر تأكيد بدء إعادة الطلب. أعد المحاولة بنفس الجلسة.");
    }
  }
  if (!operation) throw new HttpError(503, "تعذّر تأكيد إعادة الطلب. أعد المحاولة بنفس الجلسة.");
  if (operation.phase === "complete") {
    await ensureReorderObjects(await readState(), operation, identity);
    return json({ items: operation.items });
  }

  const pendingState = await readState();
  const authorizedOrder = trackedOrder(pendingState, input, identity, true);
  if (authorizedOrder.id !== operation.orderId)
    throw new HttpError(409, "حدّث الطلب قبل إعادة المحاولة.");
  await ensureReorderObjects(pendingState, operation, identity);

  try {
    operation = await mutate(state => {
      const current = checkedReorderOperation(state, input, identity, authorizedOrder.id, keyHash, requestHash);
      if (!current) throw new HttpError(409, "تعذّر تأكيد عملية إعادة الطلب.");
      if (current.phase === "complete") return current;
      const currentOrder = trackedOrder(state, input, identity, true);
      if (currentOrder.id !== current.orderId) throw new HttpError(409, "حدّث الطلب قبل إعادة المحاولة.");
      for (const copy of current.copies) {
        if (state.uploads.some(upload => upload.id === copy.id || upload.path === copy.path))
          throw new HttpError(409, "ملف إعادة الطلب مستخدم بالفعل. راجع حالة الطلب.");
      }
      state.uploads.push(...current.copies);
      current.phase = "complete";
      audit(state, "guest", "cart.reordered", currentOrder.number);
      return current;
    });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    const confirmed = await readAfterUncertainMutation();
    operation = confirmed?.reorderOperations?.find(item => item.keyHash === keyHash);
    if (operation?.phase !== "complete" || operation.requestHash !== requestHash || operation.sessionHash !== identity)
      throw new HttpError(503, "تعذّر تأكيد إعادة الطلب. أعد المحاولة بنفس الطلب.");
  }
  return json({ items: operation.items });
}

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("tracking-ip", 60, 900);
    const identity = await session(true);
    await rateLimit("tracking", 15, 900, identity);
    const input = trackingInput.parse(await body(request));
    const order = trackedOrder(await readState(), input, identity, true);
    return json(publicOrder(order));
  });
}

export async function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("customer-action", 60, 900);
    const identity = await session(true);
    const input = decisionInput.parse(await body(request));
    if (input.action === "reorder") return reorder(input, identity);
    if (input.action !== "download") {
      const result = await mutate((state) => customerAction(state, input, identity));
      const event = input.action === "approve" ? "proof.approve" as const : "proof.revise" as const;
      // The notice carries the number only; the words stay in the dashboard.
      after(() => notifyOwner(event, input.number));
      return json(result);
    }
    const state = await readState();
    const order = trackedOrder(state, input, identity, true);
    const file = state.uploads.find(
      (f) =>
        f.orderId === order.id &&
        f.purpose === "proof" &&
        f.id === order.proof?.id &&
        f.id === input.proofId,
    );
    if (!file) throw new HttpError(404, "حدّث الطلب لمراجعة آخر نسخة.");
    const result = await download(file);
    if (result.url) return json({ url: result.url });
    return new Response(new Uint8Array(result.bytes!), {
      headers: { "Content-Type": file.mime, "Cache-Control": "no-store" },
    });
  });
}
