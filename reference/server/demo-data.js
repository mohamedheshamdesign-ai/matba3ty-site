'use strict';
/**
 * Print Calc Pro — demo shop data (Phase 1, v3.0.0).
 * ==================================================
 * One click loads a small sample shop so the owner can see the program
 * working before entering real data — and one click wipes it again.
 *
 *  - loadDemo(db, opts): 3 demo clients, 2 demo quotes, 1 demo order,
 *    and 1000 sheets received on one demo paper through the real
 *    inventory ledger (a proper 'receive' movement, not a hand-written
 *    quantity). The shop name is set to "مطبعة تجريبية" ONLY when it is
 *    still empty, so a real shop name is never overwritten.
 *  - Every demo row carries `demo: true`, and a manifest (meta key
 *    `demo_manifest`) lists exactly which ids were created, so wipe can
 *    delete ONLY those rows. Real data is never touched: wipe checks the
 *    `demo: true` flag on every record before deleting it, and only
 *    removes a provisioned stock row when no movements reference it.
 *  - Loading twice is a no-op (alreadyLoaded: true); wiping twice is a
 *    no-op too. Money is whole Egyptian pounds only, stored as strings.
 *  - Demo phones (01000000001…) and names are obviously fake; demo
 *    prices are simple round numbers, NOT market prices.
 */

const crypto = require('node:crypto');
const { nowIso, todayStr, clone } = require('./db');

const DEMO_SHOP_NAME = 'مطبعة تجريبية';
const DEMO_PAPER_NAME = 'كوشيه سليم 150';
const DEMO_STOCK_QTY = 1000; // sheets received on the demo paper

function datePlusDays(days) {
  const d = new Date(Date.now() + days * 86400000);
  return d.toISOString().slice(0, 10);
}

function demoStatus(db) {
  const raw = db.getMeta('demo_manifest');
  if (!raw) return { loaded: false, counts: { clients: 0, quotes: 0, orders: 0, stockMovements: 0 } };
  let manifest;
  try { manifest = JSON.parse(raw); } catch { return { loaded: false, counts: { clients: 0, quotes: 0, orders: 0, stockMovements: 0 } }; }
  return {
    loaded: db.getMeta('demo_loaded') === '1',
    counts: {
      clients: (manifest.clients || []).length,
      quotes: (manifest.quotes || []).length,
      orders: (manifest.orders || []).length,
      stockMovements: (manifest.stockMovements || []).length,
    },
  };
}

/**
 * Load the demo shop. opts: { inventory, ensurePaperStockItem, user }.
 * `inventory` may be null (server started without the inventory module):
 * then the stock receipt is skipped and reported, everything else loads.
 */
function loadDemo(db, opts) {
  opts = opts || {};
  if (db.getMeta('demo_loaded') === '1') {
    return Object.assign({ ok: true, alreadyLoaded: true }, demoStatus(db));
  }
  const today = todayStr();
  const by = (opts.user && opts.user.username) || 'owner';
  const manifest = { clients: [], quotes: [], orders: [], stockMovements: [], stockItems: [], shopNameSet: false };
  const stock = { skipped: null };

  db.transaction(() => {
    // --- shop name (only when still empty) ---
    const settings = db.getRecord('settings', 'settings');
    if (settings && !settings.shopName) {
      const next = clone(settings);
      next.shopName = DEMO_SHOP_NAME;
      next.updatedAt = nowIso();
      next.version = (typeof next.version === 'number' ? next.version : 1) + 1;
      db.updateRecord('settings', next);
      manifest.shopNameSet = true;
    }

    // --- clients ---
    const clients = [
      { name: 'أستاذ أحمد — عميل تجريبي', phone: '01000000001', segment: 'أفراد' },
      { name: 'شركة النور للتجارة — عميل تجريبي', phone: '01000000002', segment: 'شركات' },
      { name: 'مكتبة المعرفة — عميل تجريبي', phone: '01000000003', segment: 'شركات' },
    ];
    for (const c of clients) {
      const rec = {
        id: crypto.randomUUID(), name: c.name, phone: c.phone, segment: c.segment,
        discountPct: '', oldDebt: '0', notes: 'بيانات تجريبية — تُمسح من شاشة الإعداد.',
        demo: true, createdAt: nowIso(), updatedAt: nowIso(), version: 1,
      };
      db.insertRecord('customers', rec);
      manifest.clients.push(rec.id);
    }

    // --- quotes ---
    const quotes = [
      {
        number: 'Q-DEMO-0001', customerId: manifest.clients[0], customerName: clients[0].name,
        status: 'sent', jobType: 'digital',
        lines: [{ desc: 'فلاير A5 — 1000 نسخة', qty: 1000, total: '1500' }],
        subtotal: '1500', discount: '0', tax: '0', total: '1500', paid: '0', remaining: '1500',
      },
      {
        number: 'Q-DEMO-0002', customerId: manifest.clients[1], customerName: clients[1].name,
        status: 'draft', jobType: 'offset',
        lines: [{ desc: 'كارت شخصي — 2000 كارت', qty: 2000, total: '3200' }],
        subtotal: '3200', discount: '0', tax: '0', total: '3200', paid: '0', remaining: '3200',
      },
    ];
    for (const q of quotes) {
      const rec = Object.assign({}, q, {
        id: crypto.randomUUID(), date: today,
        snapshot: { spec: { method: q.jobType }, totals: { total: q.total } },
        demo: true, createdAt: nowIso(), updatedAt: nowIso(), version: 1,
      });
      db.insertRecord('quotes', rec);
      manifest.quotes.push(rec.id);
    }

    // --- one order, converted from the first demo quote ---
    const order = {
      id: crypto.randomUUID(), number: 'ORD-DEMO-0001', quoteId: manifest.quotes[0],
      customerId: manifest.clients[0], customerName: clients[0].name,
      date: today, dueDate: datePlusDays(7),
      status: 'new', stage: 'new',
      stageHistory: [{ stage: 'new', at: nowIso(), by, note: '' }],
      title: 'فلاير A5 — 1000 نسخة', total: '1500',
      demo: true, createdAt: nowIso(), updatedAt: nowIso(), version: 1,
    };
    db.insertRecord('orders', order);
    manifest.orders.push(order.id);

    // --- stock: 1000 sheets of the demo paper, via the real ledger ---
    const paper = db.listRecords('papers').find(p => p.name === DEMO_PAPER_NAME);
    if (!paper) {
      stock.skipped = 'paper-not-found';
    } else if (!opts.inventory || typeof opts.ensurePaperStockItem !== 'function') {
      stock.skipped = 'inventory-unavailable';
    } else {
      opts.ensurePaperStockItem(paper);
      const received = opts.inventory.receivePurchase(db.raw, {
        items: [{ itemId: paper.id, qty: DEMO_STOCK_QTY, unit: 'sheet' }],
        userId: (opts.user && opts.user.accountId) || null,
        reason: 'demo data',
        // Fresh key per load (not per paper): a load → wipe → re-load
        // cycle must actually receive the stock again, not replay the
        // cached receipt whose movements the wipe deleted.
        idempotencyKey: 'demo-receive-' + paper.id + '-' + crypto.randomUUID(),
      });
      manifest.stockMovements = received.movements || [];
      manifest.stockItems = [paper.id];
      stock.paperId = paper.id;
      stock.paperName = paper.name;
      stock.qty = DEMO_STOCK_QTY;
      stock.movements = received.movements || [];
    }

    db.setMeta('demo_manifest', JSON.stringify(manifest));
    db.setMeta('demo_loaded', '1');
  });

  return {
    ok: true, alreadyLoaded: false,
    created: {
      clients: manifest.clients.length,
      quotes: manifest.quotes.length,
      orders: manifest.orders.length,
      stock,
    },
  };
}

/**
 * Delete ONLY the demo rows listed in the manifest. Every record is
 * re-checked for `demo: true` before deletion; a provisioned stock row
 * is removed only when no ledger movement references it any more.
 * Returns { ok, loaded, deleted } — `loaded` is false when there was
 * nothing to wipe.
 */
function wipeDemo(db) {
  const raw = db.getMeta('demo_manifest');
  if (!raw) {
    return { ok: true, loaded: false, deleted: { clients: 0, quotes: 0, orders: 0, stockMovements: 0, stockItems: 0 } };
  }
  let manifest;
  try { manifest = JSON.parse(raw); } catch { manifest = null; }
  if (!manifest) {
    return { ok: true, loaded: false, deleted: { clients: 0, quotes: 0, orders: 0, stockMovements: 0, stockItems: 0 } };
  }
  const deleted = { clients: 0, quotes: 0, orders: 0, stockMovements: 0, stockItems: 0 };

  db.transaction(() => {
    for (const [key, coll, field] of [
      ['clients', 'customers', 'clients'],
      ['quotes', 'quotes', 'quotes'],
      ['orders', 'orders', 'orders'],
    ]) {
      for (const id of manifest[key] || []) {
        const rec = db.getRecord(coll, id);
        if (rec && rec.demo === true) {
          db.deleteRecord(coll, id);
          deleted[field] += 1;
        }
      }
    }
    for (const mid of manifest.stockMovements || []) {
      const row = db.get('SELECT id FROM stock_movements WHERE id=?', mid);
      if (row) {
        db.run('DELETE FROM stock_movements WHERE id=?', mid);
        deleted.stockMovements += 1;
      }
    }
    for (const itemId of manifest.stockItems || []) {
      const moves = db.get('SELECT COUNT(*) c FROM stock_movements WHERE item_id=?', itemId);
      if (moves && moves.c === 0) {
        const row = db.get('SELECT id FROM stock_items WHERE id=?', itemId);
        if (row) {
          db.run('DELETE FROM stock_items WHERE id=?', itemId);
          deleted.stockItems += 1;
        }
      }
    }
    if (manifest.shopNameSet) {
      const settings = db.getRecord('settings', 'settings');
      if (settings && settings.shopName === DEMO_SHOP_NAME) {
        const next = clone(settings);
        next.shopName = '';
        next.updatedAt = nowIso();
        next.version = (typeof next.version === 'number' ? next.version : 1) + 1;
        db.updateRecord('settings', next);
      }
    }
    db.run("DELETE FROM meta WHERE key IN ('demo_manifest', 'demo_loaded')");
  });

  return { ok: true, loaded: true, deleted };
}

module.exports = { loadDemo, wipeDemo, demoStatus, DEMO_SHOP_NAME, DEMO_PAPER_NAME, DEMO_STOCK_QTY };
