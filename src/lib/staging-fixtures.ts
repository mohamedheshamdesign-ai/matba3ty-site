import "server-only";
import { crc32, deflateSync } from "node:zlib";
import Decimal from "decimal.js";
import { importedConfig } from "./catalog-import";
import { saveJob } from "./job-management";
import { transition } from "./orders";
import { priceLine } from "./pricing";
import { decideQuote, offerQuote, type Quotation } from "./quotations";
import { configSchema, staffSchema, type OrderStatus, type Staff } from "./schema";
import { digest } from "./security";
import { demoConfig } from "./seed";
import { audit, type Order, type State, type Upload } from "./storage";
import { customerAction, publishProof } from "./tracking";
import { validateFile } from "./uploads";
import { homeEditor } from "./home-publishing";

type StagingObject = { path: string; bytes: Buffer; contentType: string };

function previewConfig() {
  // Match the local demo's withSamples merge. Cards and flyers already have calculators.
  const imported = importedConfig();
  const inquiries = imported.products.filter(
    (p) => p.id !== "printing-business-cards" && p.id !== "printing-flyers",
  );
  const config = configSchema.parse({
    ...demoConfig,
    categories: [...demoConfig.categories, ...imported.categories],
    products: [...demoConfig.products, ...inquiries],
    settings: {
      ...demoConfig.settings,
      pricesVerified: false,
      transferEnabled: false,
      transferInstructions: "",
      whatsapp: "",
      email: "",
      address: "",
    },
  });
  if (config.products.length !== 25 || config.products.filter((p) => p.active).length !== 4)
    throw new Error("Review the staging catalog against the original 25 products.");
  return config;
}

// Small RGB print swatches. Each scanline starts with PNG filter 0.
function swatches(width: number, height: number) {
  function chunk(type: string, data: Buffer) {
    const result = Buffer.alloc(data.length + 12);
    result.writeUInt32BE(data.length);
    result.write(type, 4, "ascii");
    data.copy(result, 8);
    result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4);
    return result;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const inks = [0x00aeef, 0xec008c, 0xffe600, 0x172039];
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++)
    row.writeUIntBE(inks[Math.floor((x * inks.length) / width)], 1 + x * 3, 3);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(Array<Buffer>(height).fill(row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// These records have no browser session or usable tracking code. The preimages
// are outside the accepted cookie and tracking input formats.
function fixtureIdentity(reference: string) {
  const sessionHash = digest(`staging:${reference}`);
  return { sessionHash, tokenHash: digest(`disabled:${sessionHash}`) };
}

function buyer(label: string) {
  return { name: `عميل تجريبي · ${label}`, phone: `بدون اتصال · ${label}` };
}

export function stagingFixtures(owner: Staff): { state: State; objects: StagingObject[] } {
  const actor = staffSchema.parse(owner);
  if (!actor.active || actor.role !== "owner")
    throw new Error("Staging requires an active owner.");

  const config = previewConfig();
  const objects: StagingObject[] = [];
  const quotations: Quotation[] = [];
  const state: State = {
    config, staff: [actor], orders: [], quotations, uploads: [], audit: [], priceHistory: [],
  };
  config.settings.home = homeEditor(state).initial;
  // Stable references and event times let an interrupted seed be compared on retry.
  let sequence = 0;
  const uuid = () => `f17e0001-0000-4000-8000-${String(++sequence).padStart(12, "0")}`;
  const time = (index = state.audit.length) =>
    new Date(Date.UTC(2026, 11, 15, 6, index * 5)).toISOString();

  function artwork(sessionHash: string, purpose: "design" | "proof", width: number, height: number) {
    const id = uuid();
    const path = `${sessionHash}/${id}`;
    const name = `staging-${purpose}-${objects.length + 1}.png`;
    const bytes = swatches(width, height);
    const file: Upload = {
      id, path, name, sessionHash, purpose, createdAt: time(),
      mime: validateFile(name, bytes, purpose), size: bytes.length,
    };
    state.uploads.push(file);
    objects.push({ path, bytes, contentType: "application/octet-stream" });
    audit(state, purpose === "proof" ? actor.name : "guest", "file.uploaded", id);
    return file;
  }

  function advance(order: Order, status: OrderStatus) {
    transition(order, status);
    order.history.at(-1)!.date = time();
    audit(state, actor.name, "order.status.changed", `${order.number}: ${status}`);
  }

  // Use historical records because checkout and quote submission require a dialable phone.
  const jobs = [
    ["delivered", "business-cards", 500, "منى عادل"],
    ["ready", "appointment", 250, "حسن فهمي"],
    ["production", "flyers", 500, "دينا طارق"],
    ["approved", "thank-you", 250, "عمر أحمد"],
    ["design_review", "business-cards", 1000, "سارة سمير"],
    ["new", "flyers", 250, "منى عادل"],
  ] as const;
  for (const [target, productId, quantity, label] of jobs) {
    const number = `MT-F${String(state.orders.length + 1).padStart(9, "0")}`;
    const identity = fixtureIdentity(number);
    const product = config.products.find((p) => p.id === productId)!;
    const size = config.sizes.find((s) => s.id === product.sizeIds[0])!;
    const design = artwork(identity.sessionHash, "design", size.width, size.height);
    const line = priceLine(config, {
      productId, quantity, sizeId: size.id, paperId: product.paperIds[0],
      sides: 1, finishingIds: [], uploadId: design.id,
      artworkNote: "عينة ألوان للتجربة فقط. ممنوع الطباعة أو الشحن.",
    });
    const zone = config.shipping[0];
    const createdAt = time();
    line.snapshot.date = createdAt;
    const order: Order = {
      id: uuid(), number, ...identity, idempotencyKey: uuid(), createdAt,
      customer: { ...buyer(label), email: "", address: "عنوان تجريبي فقط · لا يوجد تسليم" },
      lines: [line], subtotal: line.price, discount: "0",
      shippingId: zone.id, shippingName: zone.name, shipping: zone.fee,
      total: new Decimal(line.price).plus(zone.fee).toString(),
      payment: "cod", paymentVerified: false,
      status: "new", history: [{ status: "new", date: createdAt }],
    };
    design.orderId = order.id;
    state.orders.push(order);
    audit(state, "guest", "order.created", number);
    if (target === "new") continue;

    advance(order, "design_review");
    const proof = artwork(digest(actor.id), "proof", size.width, size.height);
    publishProof(state, order.id, proof.id, actor);
    order.proof!.sentAt = time(state.audit.length - 1);
    order.steps = { proof: order.proof!.sentAt };
    audit(state, "staging", "notification.preview", `${number} · المعاينة جاهزة · لم يُرسل إشعار`);
    const decisionAt = time();
    customerAction(state, {
      number, token: "", proofId: proof.id,
      ...(target === "design_review"
        ? { action: "revise" as const, feedback: "ممكن نوسّع هامش عينة الألوان؟" }
        : { action: "approve" as const }),
    }, identity.sessionHash);
    if (target === "design_review") continue;
    order.proof!.approvedAt = decisionAt;
    order.history.at(-1)!.date = decisionAt;
    if (target === "approved") continue;

    advance(order, "production");
    saveJob(state, {
      kind: "job", number,
      value: {
        version: order.job!.version, assignee: "فريق الإنتاج التجريبي", due: "2026-12-16",
        priority: target === "production" ? "urgent" : "normal",
        checked: target !== "production", notes: "مراجعة تجريبية للكمية والألوان فقط.",
      },
    }, actor.name);
    if (target === "production") continue;
    advance(order, "ready");
    if (target === "ready") continue;
    advance(order, "shipped");
    advance(order, "delivered");
  }

  const briefs = [
    ["accepted", "printing-letterheads", "أمل سامي", 210, 297, "960"],
    ["offered", "printing-presentation-folders", "علي ياسر", 220, 310, "1250"],
    ["pending", "printing-stickers", "ندى أحمد", 50, 50, ""],
  ] as const;
  for (const [target, product, label, width, height, total] of briefs) {
    const number = `Q-F${String(quotations.length + 1).padStart(11, "0")}`;
    const identity = fixtureIdentity(number);
    const file = artwork(identity.sessionHash, "design", width, height);
    const title = config.products.find((p) => p.id === product && p.inquiries)!.name;
    file.quotationId = number;
    quotations.push({
      key: uuid(), number, ...identity, ...buyer(label), createdAt: time(),
      destination: "نقطة استلام تجريبية", status: "pending", version: 1,
      items: [{ product, title, quantity: 250, width, height, files: [file.id],
        notes: "عينة للتسعير فقط. راجع المقاس والخامة قبل التنفيذ." }],
    });
    audit(state, "guest", "quotation.created", number);
    if (target === "pending") continue;
    const offer = offerQuote(state, {
      number, version: 1, total, message: "عرض تجريبي شامل التسليم، بدون دفع أو تنفيذ فعلي.",
    }, actor.name);
    audit(state, "staging", "notification.preview", `${number} · العرض جاهز · لم يُرسل إشعار`);
    if (target === "accepted")
      decideQuote(state, { number, version: offer.version, decision: target }, identity.sessionHash);
  }

  // Domain actions generate their own UUIDs and timestamps. Normalize only this local copy.
  state.audit.forEach((event, index) => {
    event.id = uuid();
    event.date = time(index);
  });
  return { state, objects };
}
