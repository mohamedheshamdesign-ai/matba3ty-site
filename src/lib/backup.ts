import { createHash } from "node:crypto";
import { z } from "zod";
import { choiceImages } from "./customer-choices";
import { configSchema, lineSchema, staffSchema } from "./schema";
import { sourceIds } from "./customer-source";
import { homeSchema } from "./home-content";
import { authChangeSchema } from "./auth-policy";
import { maxRegistryBytes, mediaHash, mediaIsIntact } from "./media-id";
import { isBundledImage } from "./product-image";
import { storedExpenses, storedMaterials, storedPayments, storedRollRates } from "./books";
import type { State } from "./storage";
import { isSafeUploadPath } from "./upload-path";

const format = "matba3ty-backup-v1";

function checksum(state: unknown) {
  return createHash("sha256").update(JSON.stringify(state)).digest("hex");
}

/** `pictures` holds the files kept in storage, by their record's id, so a
 * downloaded backup is still whole on its own. */
export function shopBackup(full: State, pictures?: Record<string, string>) {
  // Who signed in from which device is not part of the shop, and the person
  // taking a backup may not be the owner.
  const { logins: _logins, ...state } = full;
  void _logins;
  return {
    format,
    exportedAt: new Date().toISOString(),
    state,
    stateSha256: checksum(state),
    ...(pictures && { pictures }),
  };
}

// Parse only fields needed to check links. Preserve the full original JSON for restore.
const snapshot = z.object({
  authChanges: z.array(authChangeSchema).max(1)
    .refine(changes => new Set(changes.map(change => change.userId)).size === changes.length).optional(),
  homeDraft: homeSchema.optional(),
  previousHome: homeSchema.optional(),
  media: z.array(z.object({id:z.string().regex(/^[a-z0-9-]{1,200}$/),scope:z.enum(["settings","catalog"]),data:z.string().min(1).optional(),hash:z.string().optional(),size:z.number().optional(),kind:z.enum(["image","video"]).optional()})).default([]),
  expenses: storedExpenses.optional(),
  materials: storedMaterials.optional(),
  rollRates: storedRollRates.optional(),
  noMessages: z.array(z.string().max(20)).optional(),
  config: configSchema,
  staff: z.array(staffSchema),
  audit: z.array(z.object({ action: z.string(), date: z.string() })),
  priceHistory: z.array(z.object({ date: z.string() })),
  orders: z.array(
    z.object({
      id: z.uuid(),
      number: z.string().min(1),
      sourceQuote:z.object({number:z.string(),version:z.int().positive()}).optional(),
      typedPrice: z.literal(true).optional(),
      designFiles: z.array(z.object({ id: z.uuid() })).optional(),
      lines: z
        .array(z.object({ input: z.object({ uploadId: z.uuid().optional() }) }))
        .min(1),
      receiptId: z.uuid().optional(),
      proof: z.object({ id: z.uuid() }).optional(),
      payments: storedPayments.optional(),
      cameFrom: z.enum(sourceIds).optional(),
      steps: z.object({ lead: z.string().optional(), design: z.string().optional(), proof: z.string().optional() }).optional(),
      trouble: z.object({ kind: z.string(), reason: z.string(), at: z.string() }).optional(),
      followed: z.object({ first: z.string().optional(), again: z.string().optional() }).optional(),
    }),
  ),
  quotations: z
    .array(
      z.object({
        number: z.string().min(1),
        orderNumber:z.string().min(1).optional(),
        version:z.number().optional(),
        status:z.string().optional(),
        items: z.array(z.object({ files: z.array(z.uuid()) })).min(1),
      }),
    )
    .optional(),
  uploads: z.array(
    z.object({
      id: z.uuid(),
      path: z.string().min(1),
      sessionHash:z.string().optional(),
      contentHash:z.string().regex(/^[a-f0-9]{64}$/).optional(),
      size:z.number().int().positive().max(20*1024*1024).optional(),
      name:z.string().optional(),
      purpose: z.enum(["design", "receipt", "proof"]),
      orderId: z.uuid().optional(),
      quotationId: z.string().optional(),
    }),
  ),
  reorderOperations: z.array(z.object({
    keyHash: z.string().regex(/^[a-f0-9]{64}$/),
    requestHash: z.string().regex(/^[a-f0-9]{64}$/),
    sessionHash: z.string().regex(/^[a-f0-9]{64}$/),
    orderId: z.uuid(),
    sourceUploadIds: z.array(z.uuid()).min(1).max(20),
    uploadIds: z.array(z.uuid()).min(1).max(20),
    copies: z.array(z.object({
      id: z.uuid(), path: z.string(), sessionHash: z.string().regex(/^[a-f0-9]{64}$/),
      contentHash: z.string().regex(/^[a-f0-9]{64}$/), size: z.int().positive().max(20*1024*1024),
      name: z.string(), mime: z.string(), purpose: z.literal("design"),
      orderId: z.uuid().optional(), quotationId: z.string().optional(), createdAt: z.iso.datetime(),
    })).min(1).max(20),
    items: z.array(lineSchema.extend({ key: z.uuid(), name: z.string(), options: z.string(), fileName: z.string(), price: z.string() })).min(1).max(20),
    phase: z.enum(["copying", "complete"]),
    createdAt: z.iso.datetime(),
  })).optional(),
});

export function checkBackup(raw: unknown) {
  const backup = z
    .object({
      format: z.literal(format),
      exportedAt: z.iso.datetime(),
      stateSha256: z.string().optional(),
      state: z.record(z.string(), z.unknown()),
      pictures: z.record(z.string(), z.string()).optional(),
    })
    .parse(raw);
  if (
    backup.stateSha256 !== undefined &&
    checksum(backup.state) !== backup.stateSha256
  )
    throw new Error("Backup checksum mismatch");

  const { orders, uploads, quotations = [], reorderOperations = [], media, config, homeDraft, previousHome } = snapshot.parse(backup.state);
  if (uploads.some(file => !isSafeUploadPath(file)))
    throw new Error("Invalid private upload path");
  const assets = new Map(media.map(item=>[item.id,item.scope]));
  if (assets.size!==media.length || Buffer.byteLength(JSON.stringify(media))>maxRegistryBytes || !media.every(mediaIsIntact))
    throw new Error("Invalid storefront image registry");
  const { pictures } = backup;
  if (pictures && media.some(item=>item.data===undefined && mediaHash(item.scope,pictures[item.id]??"")!==item.hash))
    throw new Error("Missing storefront picture file");
  // Uploaded pictures carry a content hash in their name; the rest ship with the site.
  const uploaded=(key:string)=>/^media-[a-f0-9]{64}$|-printing-egypt-[a-z-]+-[a-f0-9]{8}$/.test(key)&&!isBundledImage(key);
  for(const product of config.products) for(const key of [product.image,...(product.gallery||[]),...choiceImages(product)])
    if(uploaded(key)&&assets.get(key)!=="catalog")throw new Error("Missing product image");
  for(const home of [config.settings.home,homeDraft,previousHome]) if(home) for(const key of [home.heroImage,home.promoImage])
    if(uploaded(key)&&assets.get(key)!=="settings")throw new Error("Missing homepage image");
  for(const {photo} of config.offers) if(uploaded(photo)&&assets.get(photo)!=="catalog")throw new Error("Missing offer picture");
  for(const {photo} of config.work) if(uploaded(photo)&&!assets.has(photo))throw new Error("Missing work photo");
  const files = new Map(uploads.map((file) => [file.id, file]));
  const orderIds = new Set(orders.map((order) => order.id));
  const quoteNumbers = new Set(quotations.map((quote) => quote.number));
  if (
    files.size !== uploads.length ||
    new Set(uploads.map(file => file.path)).size !== uploads.length ||
    orderIds.size !== orders.length ||
    new Set(orders.map((order) => order.number)).size !== orders.length ||
    quoteNumbers.size !== quotations.length
  )
    throw new Error("Duplicate record identifier");

  const linked = new Set<string>();
  const byQuote = new Map(quotations.map(q=>[q.number,q]));
  const byOrder = new Map(orders.map(o=>[o.number,o]));
  const plannedReorderIds = new Set<string>();
  const plannedReorderPaths = new Set<string>();
  if (new Set(reorderOperations.map(operation => operation.keyHash)).size !== reorderOperations.length)
    throw new Error("Duplicate reorder operation key");
  for (const operation of reorderOperations) {
    const order = orders.find(item => item.id === operation.orderId);
    if (!order || operation.sourceUploadIds.length !== operation.uploadIds.length ||
        operation.uploadIds.length !== operation.items.length || operation.copies.length !== operation.uploadIds.length ||
        JSON.stringify(operation.sourceUploadIds) !== JSON.stringify(order.lines.map(line => line.input.uploadId)) ||
        new Set(operation.uploadIds).size !== operation.uploadIds.length)
      throw new Error("Invalid reorder operation");
    for (let index = 0; index < operation.uploadIds.length; index++) {
      const source = files.get(operation.sourceUploadIds[index]);
      const planned = operation.copies[index];
      const copy = operation.phase === "complete" ? files.get(operation.uploadIds[index]) : planned;
      if (plannedReorderIds.has(planned.id) || plannedReorderPaths.has(planned.path) ||
          !source || source.orderId !== operation.orderId || source.purpose !== "design" ||
          !copy || copy.purpose !== "design" || copy.sessionHash !== operation.sessionHash ||
          planned.id !== operation.uploadIds[index] || !isSafeUploadPath(planned) ||
          planned.size !== source.size || planned.contentHash !== source.contentHash ||
          planned.orderId || planned.quotationId ||
          (operation.phase === "copying" && (files.has(planned.id) || uploads.some(file => file.path === planned.path))) ||
          copy.path !== `${operation.sessionHash}/${copy.id}` ||
          (operation.phase === "complete" && (copy.path !== planned.path || copy.contentHash !== planned.contentHash || copy.size !== planned.size)) ||
          operation.items[index].uploadId !== copy.id)
        throw new Error("Invalid reorder upload reference");
      plannedReorderIds.add(planned.id);
      plannedReorderPaths.add(planned.path);
    }
  }
  function checkLink(
    id: string,
    purpose: State["uploads"][number]["purpose"],
    orderId?: string,
    quotationId?: string,
  ) {
    const file = files.get(id);
    if (
      !file ||
      linked.has(id) ||
      file.purpose !== purpose ||
      file.orderId !== orderId ||
      file.quotationId !== quotationId
    )
      throw new Error("Missing, reused or mismatched attachment");
    linked.add(id);
  }
  /** One uploaded design may serve two products, or a repeated order. The
   * record that holds it links it; any other only needs it to exist. */
  function checkDesigns(ids: string[], orderId?: string, quotationId?: string) {
    for (const id of new Set(ids)) {
      const file = files.get(id);
      const elsewhere = file && (file.orderId || file.quotationId) &&
        (file.orderId !== orderId || file.quotationId !== quotationId);
      if (!elsewhere) checkLink(id, "design", orderId, quotationId);
      else if (file.purpose !== "design") throw new Error("Missing, reused or mismatched attachment");
    }
  }
  for (const order of orders) {
    if (order.sourceQuote) {
      const q=byQuote.get(order.sourceQuote.number);
      if (q?.orderNumber!==order.number || q.version!==order.sourceQuote.version || q.status!=='accepted')
        throw new Error('Unmatched quote conversion');
    }
    for (const line of order.lines) {
      // An order staff wrote down may start before its artwork arrives.
      if (!line.input.uploadId) {
        if (order.typedPrice) continue;
        throw new Error("Missing, reused or mismatched attachment");
      }
      checkLink(line.input.uploadId, "design", order.id);
      const file=files.get(line.input.uploadId)!;
      if(order.sourceQuote && (!file.sessionHash || file.path!==`${file.sessionHash}/${file.id}`))
        throw new Error('Converted order artwork is missing its original upload');
    }
    checkDesigns((order.designFiles ?? []).map(({ id }) => id), order.id);
    if (order.receiptId) checkLink(order.receiptId, "receipt", order.id);
    if (order.proof) checkLink(order.proof.id, "proof", order.id);
  }
  for (const quote of quotations) {
    if (quote.orderNumber && byOrder.get(quote.orderNumber)?.sourceQuote?.number!==quote.number)
      throw new Error('Unmatched order conversion');
    checkDesigns(quote.items.flatMap((item) => item.files), undefined, quote.number);
  }
  for (const file of uploads) {
    // Earlier proof versions remain attached after a replacement is published.
    if (
      file.purpose === "proof" &&
      file.orderId &&
      orderIds.has(file.orderId) &&
      !file.quotationId
    )
      continue;
    if ((file.orderId || file.quotationId) && !linked.has(file.id))
      throw new Error("Attachment points to a missing record");
  }
  return {
    checksum: backup.stateSha256 === undefined ? "unavailable" : "matched",
    orders: orders.length,
    quotations: quotations.length,
    uploads: uploads.length,
    distinctObjects: new Set(uploads.map((file) => file.path)).size,
  };
}
