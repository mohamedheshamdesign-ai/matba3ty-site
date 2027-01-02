import "server-only";
import Decimal from "decimal.js";
import { randomUUID } from "node:crypto";
import {
  configSchema,
  money,
  staffSchema,
  type ShopConfig,
  type Staff,
  type Permission,
} from "./schema";
import { audit, canAcceptRequests, mutate, readState, type Order } from "./storage";
import { authorize, currentStaff, digest, HttpError } from "./security";
import { publicCatalog } from "./pricing";
import { egp } from "./client";
import { staffView } from "./quotations";
import { notificationChannels } from "./notifications";
import { homeEditor } from "./home-publishing";
import { checkImages, mediaToMove } from "./store-media";
import { isStaging } from "./staging";
import { publicAudit } from "./audit-view";
import { sourceOfLead, sourceOfOrder } from "./customer-source";
import { followMessage, followUps, isLate } from "./order-run";
import type { WhatsAppLead } from "./whatsapp-leads";
import { isPrelaunch, reviewOnly } from "./prelaunch";
import { mergeMasterData } from "./master-data-seed";
import { priceApprovalSummary, shownStart } from "./price-approval";
import { withCopyFixes } from "./copy-fixes";
import { withPaperFixes } from "./paper-fixes";
import { choiceImages } from "./customer-choices";
import { withChoiceSetup, type SetupPick } from "./choice-setup";
import type { PriceSheet } from "./price-sheet";
import { withSizes, type SizeAnswer } from "./product-size";
import { explainConfigError } from "./config-errors";
import { compactHistory, configChange, priceMoves } from "./price-history";
import { costMissing, monthBooks, orderMoney } from "./books";

export const sections = [
  "papers",
  "sizes",
  "machines",
  "finishing",
  "categories",
  "products",
  "choiceGroups",
  "priceTables",
  "shipping",
  "discounts",
  "settings",
  "work",
  "reviews",
  "starters",
  "offers",
] as const;
/** What the shop looks like and says belongs to the settings permission. */
const sectionPermission = (section: (typeof sections)[number]): Permission =>
  ["settings", "work", "reviews"].includes(section) ? "settings" : "catalog";
export type Section = (typeof sections)[number];
export function allowed(person: Staff, permission: Permission) {
  try {
    return authorize(person, permission);
  } catch {
    return false;
  }
}
export function configVersion(config: ShopConfig) {
  return digest(JSON.stringify(config));
}
export function orderView(order: Order, finance: boolean, orders: boolean, lead?: WhatsAppLead) {
  if (!orders && !finance) throw new HttpError(403, "غير مسموح.");
  return {
    id: order.id, number: order.number, status: order.status,
    reviewOnly: reviewOnly(order),
    createdAt: order.createdAt, history: order.history,
    subtotal: order.subtotal, discount: order.discount, shipping: order.shipping,
    shippingName: order.shippingName, total: order.total,
    payment: order.payment, paymentVerified: order.paymentVerified,
    demoPayment: order.demoPayment,
    paymentReversed: order.paymentReversed,
    paymentStarted: order.paymentStarted,
    // Whoever hands the job over must know what is left to collect; who paid
    // what, and when, stays with the finance permission.
    money: orderMoney(order),
    payments: finance ? order.payments ?? [] : undefined,
    receiptId: finance ? order.receiptId : undefined,
    customer: orders ? order.customer : undefined,
    proof: orders ? order.proof : undefined,
    job: orders ? order.job : undefined,
    sourceQuote: orders ? order.sourceQuote : undefined,
    typedPrice: order.typedPrice,
    delivery: order.delivery,
    design: orders ? order.design : undefined,
    deposit: order.deposit,
    cameFrom: orders ? sourceOfOrder(order, lead) : undefined,
    trouble: orders ? order.trouble : undefined,
    late: isLate(order),
    designFiles: orders ? order.designFiles : undefined,
    lines: order.lines.map(({ productName, options, quantity, price, unitPrice, input, cost, profit, snapshot }) => ({
      productName, options, quantity, price, unitPrice,
      input: orders ? input : undefined,
      ...(orders && finance ? { cost, profit, snapshot } : {}),
    })),
  };
}
export function report(state: {orders: Order[]; quotations?: {status: import('./quotations').Quotation['status']}[]}) {
  const active = state.orders.filter((order) => order.status !== "cancelled");
  const delivered = active.filter((order) => order.status === "delivered");
  const sum = (orders: Order[], field: "total" | "discount" | "shipping") =>
    orders.reduce((total, order) => total.plus(order[field]), new Decimal(0));
  const cost = delivered.reduce(
    (total, order) =>
      total.plus(
        order.lines.reduce(
          (value, line) => value.plus(line.cost),
          new Decimal(0),
        ),
      ),
    new Decimal(0),
  );
  const retained = delivered.filter(order => !order.paymentReversed);
  const revenue = sum(retained, "total").minus(sum(retained, "shipping"));
  const reversals = state.orders.filter(order=>order.paymentReversed);
  const products = new Map<string,{name:string; orders:number; quantity:number; value:Decimal}>();
  const phoneGroups = new Map<string, number>();
  for (const order of retained) {
    const phone = order.customer.phone;
    phoneGroups.set(phone, (phoneGroups.get(phone) ?? 0) + 1);
    const counted = new Set<string>();
    for (const line of order.lines) {
      // Something staff typed has no product, so it is counted by its name.
      const key = line.input.productId === "custom" ? `custom:${line.productName}` : line.input.productId;
      const product = products.get(key) ?? {name:line.productName, orders:0, quantity:0, value:new Decimal(0)};
      if (!counted.has(key)) product.orders++;
      counted.add(key);
      product.quantity += line.quantity;
      product.value = product.value.plus(line.price);
      products.set(key,product);
    }
  }
  const quotes = state.quotations ?? [];
  const accepted = quotes.filter(q=>q.status==='accepted').length;
  const decisions = accepted + quotes.filter(q=>q.status==='declined').length;
  return {
    pending:quotes.filter(q=>q.status==='pending').length,
    offered:quotes.filter(q=>q.status==='offered').length,
    accepted, decisions,
    acceptance: decisions ? new Decimal(accepted).times(100).div(decisions).toFixed(1) : null,
    outstanding:active.length-delivered.length,
    reversed:reversals.length, reversedValue:sum(reversals,'total').toString(),
    average:retained.length ? revenue.div(retained.length).toFixed(2) : null,
    repeatPhones:[...phoneGroups.values()].filter(count=>count>1).length,
    products:[...products.values()].sort((a,b)=>b.value.cmp(a.value)).map(item=>({...item,value:item.value.toString()})),
    orders: active.length,
    delivered: delivered.length,
    booked: sum(active.filter(order => !order.paymentReversed), "total").toString(),
    revenue: revenue.toString(),
    cost: cost.toString(),
    profit: revenue.minus(cost).toString(),
    // An agreed price has no cost beside it, so the profit is not known.
    costUnknown: delivered.filter((order) => order.lines.some(costMissing)).length,
    shipping: sum(retained, "shipping").toString(),
    discounts: sum(retained, "discount").toString(),
  };
}
export async function adminState(actor: Staff) {
  const state = await readState();
  // Preserve the private preview's fictional history in storage while showing
  // only identified public requests in the public host's operating queues.
  if (isPrelaunch()) {
    state.orders = state.orders.filter(order => order.prelaunch === true);
    state.quotations = state.quotations?.filter(quote => quote.prelaunch === true);
  }
  const person = currentStaff(state.staff,actor,undefined,state.authChanges);
  const catalog = allowed(person, "catalog");
  const settings = allowed(person, "settings");
  const finance = allowed(person, "finance");
  const orders = allowed(person, "orders");
  // Review-only orders never count as sales, in the report or in the month.
  const real = state.orders.filter((order) => !reviewOnly(order));
  const leads = new Map((state.whatsappLeads ?? []).map((lead) => [lead.id, lead]));
  return {
    salesCatalog: allowed(person, "orders")
      ? publicCatalog(state.config, canAcceptRequests(state))
      : undefined,
    person,
    authScope: digest(JSON.stringify([person.id, person.role, person.permissions, person.active])),
    storefront: settings ? homeEditor(state) : undefined,
    alerts: settings ? notificationChannels() : undefined,
    featured: catalog ? publicCatalog(state.config, canAcceptRequests(state)).settings.home?.featured ?? [] : [],
    quotations: allowed(person, "orders") ? (state.quotations ?? []).map(staffView).reverse() : [],
    // Complete lead records (name/phone/source included) for the owner —
    // who always passes — and for staff the owner granted "leads" to.
    whatsappLeads: allowed(person, "leads")
      ? [...(state.whatsappLeads ?? [])].reverse().slice(0, 200).map((lead) => ({ ...lead, cameFrom: sourceOfLead(lead) }))
      : [],
    /** Uploaded files still inside the shop's data, for the owner to move. */
    mediaToMove: person.role === "owner" ? mediaToMove(state) : 0,
    demo:
      process.env.NODE_ENV !== "production" &&
      process.env.MATBA3TY_DEMO === "true",
    permissions: [
      "catalog",
      "orders",
      "leads",
      "finance",
      "staff",
      "settings",
      "marketing",
      "backup",
    ].filter((value) => allowed(person, value as Permission)),
    version: configVersion(state.config),
    config: catalog
      ? settings ? state.config : {...state.config, work: [], reviews: [], settings: {pricesVerified:state.config.settings.pricesVerified}}
      : settings
        ? { settings: state.config.settings, work: state.config.work, reviews: state.config.reviews }
        : undefined,
    orders:
      orders || finance
        ? state.orders.map((order) => orderView(order, finance, orders, order.leadId ? leads.get(order.leadId) : undefined))
        : [],
    followUps: orders ? followUps(state, state.config.settings).map((item) => ({ ...item, message: followMessage(item) })) : [],
    noMessages: orders ? state.noMessages ?? [] : [],
    staff: allowed(person, "staff") ? state.staff : [],
    /** Accounts that set up the second step, so the owner can switch it off for
     * somebody who lost their phone. One left half way is listed too: lifting
     * it does no harm, and missing it would lock a person out. */
    secondStep: person.role === "owner" ? (state.recoveryCodes ?? []).map((item) => item.userId) : [],
    report: finance ? report({ orders: real, quotations: state.quotations }) : undefined,
    books: finance ? {
      months: monthBooks(real, state.expenses ?? []),
      expenses: state.expenses ?? [],
      materials: state.materials ?? [],
    } : undefined,
    rollRates: catalog ? state.rollRates ?? [] : [],
    audit: person.role === "owner" ? (isPrelaunch() ? publicAudit(state) : state.audit).slice(-300).reverse() : [],
    priceHistory: catalog
      ? compactHistory(state.priceHistory.slice(-50))
          .reverse()
          .map((entry) => ({
            id: entry.id,
            date: entry.date,
            actor: entry.actor,
            changes: priceMoves(entry),
            changed: sections.filter((section) => entry.changed.includes(section)),
          }))
      : [],
  };
}
export async function updateSection(
  person: Staff,
  section: Section,
  input: unknown,
  version: string,
  /** What the activity log says when it is more than an edit. */
  logged?: { action: string; details: string },
) {
  authorize(person, sectionPermission(section));
  return mutate((state) => {
    currentStaff(state.staff, person, sectionPermission(section), state.authChanges);
    if (configVersion(state.config) !== version)
      throw new HttpError(
        409,
        "البيانات اتغيّرت من جهاز تاني. حدّث الصفحة وراجع تعديلاتك.",
      );
    // A function edits the section as saved now, so one changed product does
    // not need the whole catalog to travel with it.
    const value: unknown = typeof input === "function" ? input(state.config[section]) : input;
    const before = structuredClone(state.config);
    if (
      section === "products" &&
      Array.isArray(value) &&
      value.some(
        (p) =>
          p?.listed &&
          p.active &&
          Array.isArray(p.packs) && p.packs.some((pack: { cost?: string }) => !pack?.cost),
      )
    )
      throw new HttpError(400, "اكتب تكلفة كل باقة قبل تفعيل المنتج.");
    // Saving the choice library marks it initialized (an emptied library is
    // then respected, never re-seeded) and cascades group/value deletions
    // into product assignments, which the dashboard confirms with the
    // owner (naming the assigned product count) before saving.
    let nextConfig: unknown = { ...state.config, [section]: value };
    if (section === "choiceGroups" && Array.isArray(value)) {
      const groups = value as { id?: unknown; values?: { id?: unknown }[] }[];
      const valueIdsByGroup = new Map(groups.map(group => [
        group.id,
        new Set((Array.isArray(group.values) ? group.values : [])
          .map(item => item?.id)),
      ]));
      // An option added to the library does not appear in any product by
      // itself: each product shows what the owner picked for it.
      const knownValues = new Map(state.config.choiceGroups.map(group => [
        group.id, new Set(group.values.map(item => item.id)),
      ]));
      nextConfig = {
        ...state.config,
        choiceGroups: value,
        choiceLibraryInitialized: true,
        products: state.config.products.map(product => {
          const customerChoices = product.customerChoices
            .filter(assignment => valueIdsByGroup.has(assignment.groupId))
            .map(assignment => {
              const valueIds = valueIdsByGroup.get(assignment.groupId)!;
              return {
                ...assignment,
                defaultValueId: assignment.defaultValueId &&
                    valueIds.has(assignment.defaultValueId)
                  ? assignment.defaultValueId
                  : undefined,
                valueOverrides: [
                  ...assignment.valueOverrides.filter(
                    override => valueIds.has(override.valueId)),
                  ...[...valueIds].flatMap(id =>
                    typeof id === "string" && !knownValues.get(assignment.groupId)?.has(id)
                      ? [{ valueId: id, enabled: false }] : []),
                ],
              };
            });
          const assignedIds = new Set(customerChoices.map(a => a.groupId));
          const priceMatrixGroupIds = product.priceMatrixGroupIds.filter(
            groupId => assignedIds.has(groupId));
          const matrixKey = [...priceMatrixGroupIds].sort().join("|");
          const combinationPrices = product.combinationPrices.filter(entry =>
            entry.selections.map(sel => sel.groupId).sort().join("|") === matrixKey &&
            entry.selections.every(sel =>
              valueIdsByGroup.get(sel.groupId)?.has(sel.valueId)));
          return JSON.stringify(customerChoices) ===
              JSON.stringify(product.customerChoices) &&
              JSON.stringify(priceMatrixGroupIds) ===
              JSON.stringify(product.priceMatrixGroupIds) &&
              JSON.stringify(combinationPrices) ===
              JSON.stringify(product.combinationPrices)
            ? product
            : { ...product, customerChoices, priceMatrixGroupIds, combinationPrices, customerChoicesInitialized: true };
        }),
      };
    }
    if (section === "products" && Array.isArray(value)) {
      // A dashboard product save is the owner's word on that product's
      // choices (including an empty list): mark it initialized so default
      // seeding never re-adds assignments behind their back.
      nextConfig = {
        ...state.config,
        products: (value as Record<string, unknown>[]).map(product => {
          if (!product || typeof product !== "object") return product;
          const assignments = Array.isArray(product.customerChoices)
            ? product.customerChoices as { groupId?: unknown }[]
            : [];
          const assignedIds = new Set(assignments.map(a => a?.groupId));
          const priceMatrixGroupIds = Array.isArray(product.priceMatrixGroupIds)
            ? (product.priceMatrixGroupIds as unknown[]).filter(
                groupId => assignedIds.has(groupId))
            : [];
          const matrixKey = [...priceMatrixGroupIds].sort().join("|");
          const valueIdsByGroup = new Map(state.config.choiceGroups.map(group => [
            group.id, new Set(group.values.map(item => item.id)),
          ]));
          const combinationPrices = Array.isArray(product.combinationPrices)
            ? (product.combinationPrices as { selections?: { groupId: string; valueId: string }[] }[])
                .filter(entry =>
                  Array.isArray(entry?.selections) &&
                  entry.selections.map(sel => sel.groupId).sort().join("|") === matrixKey &&
                  entry.selections.every(sel =>
                    valueIdsByGroup.get(sel.groupId)?.has(sel.valueId)))
            : [];
          return {
            ...product,
            priceMatrixGroupIds,
            combinationPrices,
            customerChoicesInitialized: true,
          };
        }),
      };
    }
    const checked = configSchema.safeParse(nextConfig);
    if (!checked.success)
      throw new HttpError(400, explainConfigError(checked.error, nextConfig));
    const after = checked.data;
    if (section === "settings") {
      if (person.role !== "owner") after.settings.quoteRequestsEnabled = before.settings.quoteRequestsEnabled;
      // The owner may verify prices in prelaunch to open direct pricing;
      // manual transfer stays off until launch.
      if (isStaging() || isPrelaunch()) Object.assign(after.settings, { transferEnabled: false, transferInstructions: "" });
      // Homepage publishing owns these fields once the first version is live.
      const saved = before.settings;
      after.settings.home = saved.home;
      if (saved.home) {
        const {headline,description,banner,email,whatsapp,address}=saved;
        Object.assign(after.settings,{headline,description,banner,email,whatsapp,address});
      }
    }
    if (section === "offers") checkImages(state, after.offers.map((item) => item.photo).filter(Boolean), "catalog");
    if (section === "work") checkImages(state, after.work.map((item) => item.photo).filter(Boolean), "settings");
    if (section === "products") {
      checkImages(state,after.products.flatMap(p=>[p.image,...(p.gallery??[]),...choiceImages(p)]).filter(Boolean),"catalog");
      // Any owner price change clears the seeded ("أسعار مبدئية للمراجعة")
      // mark, so a reviewed price is never shown as unreviewed again and
      // launch re-seeding can never overwrite it.
      const beforeById = new Map(before.products.map(product => [product.id, product]));
      for (const product of after.products) {
        const previous = beforeById.get(product.id);
        // The approved figure is the shop's own, never the browser's. It is
        // written with an approval and leaves with it.
        const approve = () => {
          product.seededPrice = false;
          const start = shownStart(after, product);
          product.approvedPrice = start ? String(start.price) : undefined;
          // Stored after the shop data was checked, so it is checked here: a
          // slipped zero must be refused, never saved.
          if (product.approvedPrice && !money.safeParse(product.approvedPrice).success)
            throw new HttpError(400, `سعر «${product.name}» طالع ${egp(start!.price)}، وده أكبر من المسموح. راجع الأرقام.`);
        };
        // A copy of a product keeps waiting for the approval its source waits for.
        if (!previous) {
          if (product.seededPrice) product.approvedPrice = undefined; else approve();
          continue;
        }
        const priceOf = (item: typeof product) => JSON.stringify([
          item.combinationPrices.map(entry => [entry.selections, entry.price]),
          item.startingPrice, item.pricingMode,
          item.pricingMode === "auto" ? item.autoPricing : null,
        ]);
        if (priceOf(product) !== priceOf(previous)) {
          approve();
          for (const entry of product.combinationPrices) entry.seeded = false;
        } else if (product.seededPrice) product.approvedPrice = undefined;
        else if (previous.seededPrice || product.approvedPrice === "") approve();
        else product.approvedPrice = previous.approvedPrice;
      }
    }
    // Price approval lock (same rule as the dashboard price center):
    // prices cannot be approved while a visible detailed-price product
    // has no valid price — automatic products count by their computed
    // price. Un-approving is always allowed.
    if (
      section === "settings" &&
      after.settings.pricesVerified &&
      !before.settings.pricesVerified
    ) {
      const { missing, blocked } = priceApprovalSummary(after);
      if (blocked)
        throw new HttpError(
          400,
          `لسه فيه ${missing.length} منتج ظاهر من غير سعر (${missing.slice(0, 3).map((item) => item.product.name).join("، ")}${missing.length > 3 ? "…" : ""}). كمّل أسعارهم من «مراجعة الأسعار» الأول، وبعدين اعتمد.`,
        );
    }
    if (
      after.settings.transferEnabled &&
      !after.settings.transferInstructions.trim()
    )
      throw new HttpError(400, "اكتب تعليمات التحويل الأول.");
    state.config = after;
    state.priceHistory.push({
      id: randomUUID(),
      date: new Date().toISOString(),
      actor: person.name,
      ...configChange(before, structuredClone(after)),
    });
    if (logged) audit(state, person.name, logged.action, logged.details);
    else audit(state, person.name, `config.${section}.updated`, section);
    return { version: configVersion(after) };
  });
}
/** Save approved name and text corrections in one step. Only the keys travel:
 * the new words are worked out here, and nothing else in the record changes. */
export const applyCopyFixes = (person: Staff, keys: string[], version: string) =>
  applyApproved(person, version, "config.copy-fixes.applied", (config) => withCopyFixes(config, keys));
/** The same for approved papers: which product, and which paper from its list. */
export const applyPaperFixes = (person: Staff, picks: { key: string; paper: string }[], version: string) =>
  applyApproved(person, version, "config.paper-fixes.applied", (config) => withPaperFixes(config, picks));
/** Sizes written in one sitting, for products that already have a price. */
export const applySizes = (person: Staff, answers: SizeAnswer[], version: string) =>
  applyApproved(person, version, "config.sizes.saved", (config) => withSizes(config, answers));

/** The owner's handwritten choices, and the prices in their own file. */
export const applyChoiceSetup = (person: Staff, picks: SetupPick[], version: string, sheet?: PriceSheet) =>
  applyApproved(person, version, "config.choice-setup.applied", (config) => withChoiceSetup(config, picks, sheet));

async function applyApproved(
  person: Staff, version: string, action: string,
  fix: (config: ShopConfig) => { config: ShopConfig; applied: unknown[] },
) {
  authorize(person, "catalog");
  return mutate((state) => {
    currentStaff(state.staff, person, "catalog", state.authChanges);
    if (configVersion(state.config) !== version)
      throw new HttpError(409, "البيانات اتغيّرت من جهاز تاني. حدّث الصفحة وراجع التصحيحات.");
    const { config, applied } = fix(state.config);
    if (!applied.length) return { applied: 0, version };
    // A correction can be a few letters longer than the text it replaces.
    const checked = configSchema.safeParse(config);
    if (!checked.success)
      throw new HttpError(400, explainConfigError(checked.error, config));
    const before = state.config;
    state.config = checked.data;
    state.priceHistory.push({
      id: randomUUID(), date: new Date().toISOString(), actor: person.name,
      ...configChange(structuredClone(before), structuredClone(checked.data)),
    });
    audit(state, person.name, action, `${applied.length}`);
    return { applied: applied.length, version: configVersion(checked.data) };
  });
}
// Owner-only, add-missing-only import of the Print Calc paper/finishing
// master data. Safe to re-run; filled prices are never overwritten.
export async function importMasterData(person: Staff) {
  if (person.role !== "owner") throw new HttpError(403, "استيراد الورق والتشطيب للمالك فقط.");
  return mutate((state) => {
    const editor = currentStaff(state.staff, person, "catalog", state.authChanges);
    if (editor.role !== "owner") throw new HttpError(403, "استيراد الورق والتشطيب للمالك فقط.");
    const before = structuredClone(state.config);
    const merged = mergeMasterData(state.config);
    if (!merged.addedPapers && !merged.addedFinishing)
      return { addedPapers: 0, addedFinishing: 0, version: configVersion(state.config) };
    state.config = merged.config;
    state.priceHistory.push({
      id: randomUUID(), date: new Date().toISOString(), actor: person.name,
      ...configChange(before, structuredClone(merged.config)),
    });
    audit(state, person.name, "master-data.imported",
      `papers +${merged.addedPapers}, finishing +${merged.addedFinishing}`);
    return { addedPapers: merged.addedPapers, addedFinishing: merged.addedFinishing, version: configVersion(merged.config) };
  });
}
export async function saveStaff(person: Staff, raw: unknown) {
  authorize(person, "staff");
  const record = staffSchema.parse(raw);
  if (person.role !== "owner" && record.id === person.id)
    throw new HttpError(403, "تعديل حسابك من المدير الرئيسي بس.");
  if (record.id === person.id && (!record.active || record.role !== "owner"))
    throw new HttpError(400, "مينفعش توقف صلاحيات حسابك الحالي.");
  return mutate((state) => {
    const editor = currentStaff(state.staff, person, "staff", state.authChanges);
    if (editor.role !== person.role) throw new HttpError(403, "راجع صلاحيات الحساب.");
    const previous = state.staff.find((item) => item.id === record.id);
    if (!previous) throw new HttpError(404, "الحساب مش موجود.");
    // Someone trusted with "accounts" may rename or stop a limited account.
    // What an account can reach is decided by the super admin alone.
    if (person.role !== "owner" && (previous.role === "owner" || record.role !== previous.role ||
        [...record.permissions].sort().join() !== [...previous.permissions].sort().join()))
      throw new HttpError(403, "تغيير الصلاحيات للمدير الرئيسي بس.");
    const next = state.staff.map((item) =>
      item.id === record.id ? record : item,
    );
    // Only a change that takes away the last working owner is refused.
    const working = (item: Staff) => item.active && item.role === "owner";
    if (working(previous) && !next.some(working))
      throw new HttpError(400, "لازم يفضل فيه مالك واحد نشط على الأقل.");
    state.staff = next.map((p) =>
      p.id === previous.id ? { ...p, username: previous.username } : p,
    );
    if (previous.name !== record.name)
      state.formerStaffNames = [...new Set([...(state.formerStaffNames ?? []), previous.name])].slice(-100);
    audit(state, person.name, "staff.updated", record.id);
    return { ok: true };
  });
}
