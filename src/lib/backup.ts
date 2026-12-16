import { createHash } from "node:crypto";
import { z } from "zod";
import { configSchema, staffSchema } from "./schema";
import { homeSchema } from "./home-content";
import { authChangeSchema } from "./auth-policy";
import type { State } from "./storage";

const format = "matba3ty-backup-v1";

function checksum(state: unknown) {
  return createHash("sha256").update(JSON.stringify(state)).digest("hex");
}

export function shopBackup(state: State) {
  return {
    format,
    exportedAt: new Date().toISOString(),
    state,
    stateSha256: checksum(state),
  };
}

// Parse only fields needed to check links. Preserve the full original JSON for restore.
const snapshot = z.object({
  authChanges: z.array(authChangeSchema).refine(changes => new Set(changes.map(change => change.userId)).size === changes.length).optional(),
  homeDraft: homeSchema.optional(),
  previousHome: homeSchema.optional(),
  media: z.array(z.object({id:z.string().regex(/^media-[a-f0-9]{64}$/),scope:z.enum(["settings","catalog"]),data:z.string().min(1).max(273068)})).default([]),
  config: configSchema,
  staff: z.array(staffSchema),
  audit: z.array(z.object({ action: z.string(), date: z.string() })),
  priceHistory: z.array(z.object({ date: z.string() })),
  orders: z.array(
    z.object({
      id: z.uuid(),
      number: z.string().min(1),
      sourceQuote:z.object({number:z.string(),version:z.int().positive()}).optional(),
      lines: z
        .array(z.object({ input: z.object({ uploadId: z.uuid() }) }))
        .min(1),
      receiptId: z.uuid().optional(),
      proof: z.object({ id: z.uuid() }).optional(),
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
      purpose: z.enum(["design", "receipt", "proof"]),
      orderId: z.uuid().optional(),
      quotationId: z.string().optional(),
    }),
  ),
});

export function checkBackup(raw: unknown) {
  const backup = z
    .object({
      format: z.literal(format),
      exportedAt: z.iso.datetime(),
      stateSha256: z.string().optional(),
      state: z.record(z.string(), z.unknown()),
    })
    .parse(raw);
  if (
    backup.stateSha256 !== undefined &&
    checksum(backup.state) !== backup.stateSha256
  )
    throw new Error("Backup checksum mismatch");

  const { orders, uploads, quotations = [], media, config, homeDraft, previousHome } = snapshot.parse(backup.state);
  const assets = new Map(media.map(item=>[item.id,item.scope]));
  if (assets.size!==media.length || Buffer.byteLength(JSON.stringify(media))>4*1024*1024 || media.some(item=>
    item.id!==`media-${createHash("sha256").update(`${item.scope}:${item.data}`).digest("hex")}`))
    throw new Error("Invalid storefront image registry");
  for(const product of config.products) for(const key of [product.image,...(product.gallery||[])])
    if(key.startsWith("media-")&&assets.get(key)!=="catalog")throw new Error("Missing product image");
  for(const home of [config.settings.home,homeDraft,previousHome]) if(home) for(const key of [home.heroImage,home.promoImage])
    if(key.startsWith("media-")&&assets.get(key)!=="settings")throw new Error("Missing homepage image");
  const files = new Map(uploads.map((file) => [file.id, file]));
  const orderIds = new Set(orders.map((order) => order.id));
  const quoteNumbers = new Set(quotations.map((quote) => quote.number));
  if (
    files.size !== uploads.length ||
    orderIds.size !== orders.length ||
    new Set(orders.map((order) => order.number)).size !== orders.length ||
    quoteNumbers.size !== quotations.length
  )
    throw new Error("Duplicate record identifier");

  const linked = new Set<string>();
  const byQuote = new Map(quotations.map(q=>[q.number,q]));
  const byOrder = new Map(orders.map(o=>[o.number,o]));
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
  for (const order of orders) {
    if (order.sourceQuote) {
      const q=byQuote.get(order.sourceQuote.number);
      if (q?.orderNumber!==order.number || q.version!==order.sourceQuote.version || q.status!=='accepted')
        throw new Error('Unmatched quote conversion');
    }
    for (const line of order.lines) {
      checkLink(line.input.uploadId, "design", order.id);
      const file=files.get(line.input.uploadId)!;
      if(order.sourceQuote && (!file.sessionHash || file.path!==`${file.sessionHash}/${file.id}`))
        throw new Error('Converted order artwork is missing its original upload');
    }
    if (order.receiptId) checkLink(order.receiptId, "receipt", order.id);
    if (order.proof) checkLink(order.proof.id, "proof", order.id);
  }
  for (const quote of quotations) {
    if (quote.orderNumber && byOrder.get(quote.orderNumber)?.sourceQuote?.number!==quote.number)
      throw new Error('Unmatched order conversion');
    for (const item of quote.items) {
      for (const id of item.files)
        checkLink(id, "design", undefined, quote.number);
    }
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
