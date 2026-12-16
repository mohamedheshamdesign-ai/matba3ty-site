'use strict';
/**
 * Print Calc Pro — starter packs (Phase 1, v3.0.0).
 * =================================================
 * "What do you print?" — one tap loads the ~15 most common products for
 * that kind of shop, with example papers, machines and finishing already
 * priced, so the owner can make a first quote in minutes instead of
 * pricing the whole 130-paper catalog by hand.
 *
 * !!! EXAMPLE PRICES ONLY !!!
 * Every price a starter pack writes is a simple round number chosen as a
 * placeholder. These are NOT market prices, NOT surveyed prices and NOT
 * the shop's real supplier prices — nobody researched them, and they must
 * never be presented as real. Every price written here is stored with
 * `approximate: true`, and the UI must label it "سعر تقريبي — راجعه"
 * ("approximate price — review it") until the owner replaces it with a
 * real price. The owner is expected to review/replace them all.
 *
 * Safety rules (all enforced by applyStarterPack):
 *  - A pack NEVER overwrites a price the owner already entered: a product
 *    / finishing / machine price is written only when it is currently
 *    empty, and a paper gets an example price only when it has no prices
 *    at all. A price the owner set (or a previous pack set) is left alone.
 *  - Re-running a pack is idempotent: no duplicate price entries, no
 *    duplicate records. Papers are matched by exact catalog name, and
 *    products / machines / finishing by their stable ids (p-card, m1,
 *    f1, ...), which already exist from the server seed.
 *  - Money is whole Egyptian pounds only, stored as strings (the app's
 *    Decimal-string convention). No piastres anywhere.
 */

const { nowIso, todayStr, clone } = require('./db');

// Papers are referenced by EXACT catalog name (shared/paper-catalog.json).
// pricePerUnit is the example price of ONE SHEET in whole pounds.
const STARTER_PACKS = {
  digital: {
    key: 'digital',
    nameAr: 'ديجيتال — كروت وفلايرات ومطبوعات سريعة',
    nameEn: 'Digital — cards, flyers, quick prints',
    descriptionAr: 'للمطابع اللي شغلها الأساسي ديجيتال: كارت شخصي، فلاير، بروشور، استيكر وبوستر، على ورق كوشيه وورق تصوير A4، بماكينة الديجيتال.',
    products: [
      { id: 'p-card', readyPrice: '150' },
      { id: 'p-flyer', readyPrice: '200' },
      { id: 'p-brochure', readyPrice: '350' },
      { id: 'p-sticker', readyPrice: '100' },
      { id: 'p-poster', readyPrice: '150' },
    ],
    papers: [
      { name: 'كوشيه سليم 130', pricePerUnit: '10' },
      { name: 'كوشيه سليم 150', pricePerUnit: '12' },
      { name: 'كوشيه سليم 250', pricePerUnit: '18' },
      { name: 'A4 باكو 80', pricePerUnit: '2' },
    ],
    machines: [
      { id: 'm2', clickCostPerSheet: '2' },
    ],
    finishing: [
      { id: 'f1', price: '5' }, // قص
      { id: 'f4', price: '4' }, // سلوفان لامع
      { id: 'f5', price: '4' }, // سلوفان مطفي
      { id: 'f14', price: '8' }, // تجليد دبوس حصان
    ],
  },
  offset: {
    key: 'offset',
    nameAr: 'أوفست — كميات كبيرة وكتب وعلب',
    nameEn: 'Offset — large runs, books, boxes',
    descriptionAr: 'للمطابع اللي شغلها الأساسي أوفست: كارت، فلاير، بروشور، كتاب وعلبة، على ورق كوشيه وبرستول ودوبلكس، بماكينة الأوفست.',
    products: [
      { id: 'p-card', readyPrice: '150' },
      { id: 'p-flyer', readyPrice: '250' },
      { id: 'p-brochure', readyPrice: '400' },
      { id: 'p-book', readyPrice: '1500' },
      { id: 'p-box', readyPrice: '800' },
    ],
    papers: [
      { name: 'كوشيه سليم 90', pricePerUnit: '8' },
      { name: 'كوشيه سليم 150', pricePerUnit: '12' },
      { name: 'كوشيه سليم 300', pricePerUnit: '22' },
      { name: 'برستول 220', pricePerUnit: '15' },
      { name: 'دوبلكس ايماك 250', pricePerUnit: '14' },
    ],
    machines: [
      { id: 'm1', clickCostPerSheet: '3' },
    ],
    finishing: [
      { id: 'f1', price: '5' }, // قص
      { id: 'f2', price: '3' }, // طي
      { id: 'f4', price: '4' }, // سلوفان لامع
      { id: 'f15', price: '10' }, // تجليد بشر
    ],
  },
  outdoor: {
    key: 'outdoor',
    nameAr: 'أوت دور — بانرات وفينيل واستيكرات',
    nameEn: 'Outdoor — banners, vinyl, stickers',
    descriptionAr: 'للمطابع اللي شغلها الأساسي أوت دور: بوستر، شنطة، استيكر وفلاير، بماكينة الرول، مع قص فورمة وسلوفان.',
    products: [
      { id: 'p-poster', readyPrice: '150' },
      { id: 'p-bag', readyPrice: '60' },
      { id: 'p-sticker', readyPrice: '100' },
      { id: 'p-flyer', readyPrice: '200' },
      { id: 'p-brochure', readyPrice: '350' },
      { id: 'p-card', readyPrice: '150' },
    ],
    papers: [
      { name: 'كوشيه سليم 300', pricePerUnit: '22' },
      { name: 'كرافت بني', pricePerUnit: '10' },
    ],
    machines: [
      { id: 'm3', clickCostPerSheet: '25' },
    ],
    finishing: [
      { id: 'f12', price: '15' }, // قص فورمة
      { id: 'f4', price: '4' }, // سلوفان لامع
      { id: 'f13', price: '3' }, // تخريم
      { id: 'f9', price: '20' }, // فويل
      { id: 'f10', price: '15' }, // بروز
    ],
  },
  mixed: {
    key: 'mixed',
    nameAr: 'متنوع — ديجيتال وأوفست مع بعض',
    nameEn: 'Mixed — digital and offset',
    descriptionAr: 'للمطابع اللي بتشتغل ديجيتال وأوفست مع بعض: أشهر المنتجات والورق من النوعين، بماكينتين.',
    products: [
      { id: 'p-card', readyPrice: '150' },
      { id: 'p-flyer', readyPrice: '200' },
      { id: 'p-brochure', readyPrice: '350' },
      { id: 'p-poster', readyPrice: '150' },
      { id: 'p-book', readyPrice: '1500' },
      { id: 'p-sticker', readyPrice: '100' },
    ],
    papers: [
      { name: 'كوشيه سليم 150', pricePerUnit: '12' },
      { name: 'كوشيه سليم 250', pricePerUnit: '18' },
      { name: 'A4 باكو 80', pricePerUnit: '2' },
      { name: 'برستول 220', pricePerUnit: '15' },
    ],
    machines: [
      { id: 'm1', clickCostPerSheet: '3' },
      { id: 'm2', clickCostPerSheet: '2' },
    ],
    finishing: [
      { id: 'f1', price: '5' }, // قص
      { id: 'f4', price: '4' }, // سلوفان لامع
      { id: 'f14', price: '8' }, // تجليد دبوس حصان
      { id: 'f15', price: '10' }, // تجليد بشر
    ],
  },
};

function packSummary(pack, db) {
  return {
    key: pack.key,
    nameAr: pack.nameAr,
    nameEn: pack.nameEn,
    descriptionAr: pack.descriptionAr,
    items: {
      products: pack.products.length,
      papers: pack.papers.length,
      machines: pack.machines.length,
      finishing: pack.finishing.length,
    },
    totalItems: pack.products.length + pack.papers.length +
      pack.machines.length + pack.finishing.length,
    loaded: db.getMeta('starter_pack_' + pack.key) === '1',
  };
}

function listStarterPacks(db) {
  return Object.keys(STARTER_PACKS).map(k => packSummary(STARTER_PACKS[k], db));
}

// Touch a record's price field only when it is currently empty.
// Returns true when the record was changed.
function setExamplePrice(rec, field, value) {
  const cur = rec[field];
  if (cur !== undefined && cur !== null && cur !== '') return false;
  rec[field] = String(value);
  rec.approximate = true;
  return true;
}

function touch(rec) {
  rec.updatedAt = nowIso();
  rec.version = (typeof rec.version === 'number' ? rec.version : 1) + 1;
}

/**
 * Apply a starter pack to the database. Idempotent: re-running fills
 * only prices that are still empty and never duplicates a paper price
 * entry. Returns { ok, pack, alreadyLoaded, changed, skipped }.
 * `skipped` lists pack items whose target record was not found (e.g. a
 * paper renamed by the owner) — never fatal, so one renamed paper does
 * not block the whole pack.
 */
function applyStarterPack(db, packKey) {
  const pack = STARTER_PACKS[packKey];
  if (!pack) return { ok: false, error: 'UNKNOWN_PACK' };
  const today = todayStr();
  const changed = { products: 0, papers: 0, machines: 0, finishing: 0 };
  const skipped = [];
  const alreadyLoaded = db.getMeta('starter_pack_' + packKey) === '1';

  db.transaction(() => {
    for (const p of pack.products) {
      const rec = db.getRecord('products', p.id);
      if (!rec) { skipped.push({ collection: 'products', id: p.id, reason: 'not-found' }); continue; }
      if (setExamplePrice(rec, 'readyPrice', p.readyPrice)) {
        touch(rec);
        db.updateRecord('products', rec);
        changed.products += 1;
      }
    }
    for (const f of pack.finishing) {
      const rec = db.getRecord('finishing', f.id);
      if (!rec) { skipped.push({ collection: 'finishing', id: f.id, reason: 'not-found' }); continue; }
      if (setExamplePrice(rec, 'price', f.price)) {
        touch(rec);
        db.updateRecord('finishing', rec);
        changed.finishing += 1;
      }
    }
    for (const m of pack.machines) {
      const rec = db.getRecord('machines', m.id);
      if (!rec) { skipped.push({ collection: 'machines', id: m.id, reason: 'not-found' }); continue; }
      if (setExamplePrice(rec, 'clickCostPerSheet', m.clickCostPerSheet)) {
        touch(rec);
        db.updateRecord('machines', rec);
        changed.machines += 1;
      }
    }
    // Papers are matched by exact catalog name (seeded paper ids are
    // random UUIDs, so there is no stable id to reference).
    const papers = db.listRecords('papers');
    for (const p of pack.papers) {
      const rec = papers.find(r => r.name === p.name);
      if (!rec) { skipped.push({ collection: 'papers', name: p.name, reason: 'not-found' }); continue; }
      const prices = Array.isArray(rec.prices) ? rec.prices : [];
      if (prices.length > 0) continue; // owner (or another pack) already priced it
      const next = clone(rec);
      next.prices = [{ effectiveDate: today, pricePerUnit: String(p.pricePerUnit), approximate: true }];
      next.approximate = true;
      touch(next);
      db.updateRecord('papers', next);
      changed.papers += 1;
    }
    db.setMeta('starter_pack_' + packKey, '1');
  });

  return { ok: true, pack: packKey, alreadyLoaded, changed, skipped };
}

module.exports = { STARTER_PACKS, listStarterPacks, applyStarterPack };
