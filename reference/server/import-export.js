'use strict';
/**
 * server/import-export.js — Print Calc Pro v3.0.0 (Phase 3)
 * Pure import/export for papers, customers and dated paper prices.
 * Zero dependencies (node:zlib + node:crypto only). No HTTP wiring:
 * the server mounts these functions on its routes; the functions only
 * parse buffers/text and build buffers/text, so they are unit-testable
 * without a server.
 *
 * Template columns (Arabic headers — see TEMPLATE_COLUMNS; the shipped
 * template docs/templates/import-template.xlsx is generated from the
 * same constant by tools/make-import-template.js, so the two can never
 * drift apart):
 *   ورق (papers):      اسم الورق | المجموعة | الجرامات (gsm) | المقاس (سم)
 *                      | عدد الفرخ في الرزمة | الوحدة
 *   عملاء (customers): اسم العميل | الهاتف | الشريحة | نسبة الخصم %
 *                      | مديونية قديمة (جنيه) | ملاحظات
 *   أسعار (priceLists): اسم الورق | تاريخ السريان | السعر بالجنيه | الوحدة
 * Units are written فرخ/رزمة in the file and normalised to the
 * database codes 'sheet'/'ream' in the returned records. Dates are
 * YYYY-MM-DD (Excel serial dates are converted too). Money is whole
 * Egyptian pounds; a price is never invented — a row with a missing
 * or invalid price lands in `errors`, never silently dropped and
 * never filled in with a guess.
 *
 * Legacy shapes accepted by parseLegacyJson / parseLegacyPcp:
 *   - v2 server backup db.json: { collections: { papers: [...],
 *     customers: [...] }, settings, accounts, ... } (server/db.js
 *     migrateJson reads exactly this shape).
 *   - v2 browser database (the plaintext inside a .pcp file):
 *     { settings, papers: [...], customers: [...] } — paper prices
 *     are the dated array prices: [{ effectiveDate, pricePerUnit }].
 *   - Old printflow program transfer file: { format:
 *     'matba3ty-transfer', version: 1, papers: { id: {...} },
 *     customers: { id: {...} } } — papers keyed by id, size as
 *     widthCm x heightCm, grade as the group. Customer contact extras
 *     with no template column (company, e-mail, tax id, address,
 *     payment terms) are appended to the notes field in plain words,
 *     never dropped silently. A customer's per-product special prices
 *     are NOT imported (there is no template column for them).
 * A .pcp file is a JSON envelope { app: 'PrintCalcPro', v: 1, salt,
 * iv, data } where data is AES-256-GCM ciphertext (PBKDF2, 310000
 * iterations, SHA-256) of the browser database JSON — the same
 * parameters Print-Calc-Pro.html exportEncrypted() uses.
 * Settings, accounts, licences and quotes are NEVER imported by this
 * module (only papers, customers and paper prices).
 *
 * Every parser returns { papers, customers, priceLists, errors }.
 * `errors` is an array of plain-Arabic strings, one per rejected row
 * (sheet + row number + reason). Valid rows are still returned.
 * Unreadable input (corrupt ZIP, invalid JSON, wrong .pcp password)
 * throws an Error with a plain-Arabic message instead.
 */
const zlib = require('node:zlib');
const crypto = require('node:crypto');

// ------------------------------------------------------------ constants ----
const TEMPLATE_COLUMNS = {
  papers: ['اسم الورق', 'المجموعة', 'الجرامات (gsm)', 'المقاس (سم)', 'عدد الفرخ في الرزمة', 'الوحدة'],
  customers: ['اسم العميل', 'الهاتف', 'الشريحة', 'نسبة الخصم %', 'مديونية قديمة (جنيه)', 'ملاحظات'],
  priceLists: ['اسم الورق', 'تاريخ السريان', 'السعر بالجنيه', 'الوحدة'],
};
// Header aliases accepted on import (canonical header -> accepted
// spellings). Phase 5 (Worker 4): the app exports price lists with
// 'السعر (ج.م)' — the money-suffix rule is ج.م everywhere, never a
// bare جنيه in a user-visible label — while files made from the
// shipped template still say 'السعر بالجنيه'. Both must import.
const HEADER_ALIASES = {
  'السعر بالجنيه': ['السعر (ج.م)'],
};
function canonicalHeader(h) {
  for (const canon of Object.keys(HEADER_ALIASES)) {
    if (HEADER_ALIASES[canon].indexOf(h) !== -1) return canon;
  }
  return h;
}
const SHEET_NAMES = {
  papers: 'ورق',
  customers: 'عملاء',
  priceLists: 'أسعار',
  instructions: 'تعليمات',
};
const COLLECTION_FOR_SHEET = {
  'ورق': 'papers',
  'عملاء': 'customers',
  'أسعار': 'priceLists',
};

function emptyResult() {
  return { papers: [], customers: [], priceLists: [], errors: [] };
}

// -------------------------------------------------------------- helpers ----
function asText(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return String(v).trim();
}

function normHeader(h) {
  return asText(h).replace(/\uFEFF/g, '').replace(/\s+/g, ' ').trim();
}

// Arabic-Indic + Eastern Arabic digits -> Western digits, then Number().
function parseNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = asText(v);
  if (s === '') return null;
  s = s.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  s = s.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  s = s.replace(/[\s٬_]/g, '');
  if (s === '') return null;
  if (s.includes('.') && s.includes(',')) s = s.replace(/,/g, '');
  else if (s.includes(',')) s = s.replace(/,/g, '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function validDate(y, mo, d) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}

function excelSerialToDate(n) {
  if (!Number.isFinite(n) || n < 1 || n > 80000) return null;
  // Excel epoch 1899-12-30 (the 1900 leap-year bug is baked in for
  // serials > 60, which the 25569 offset already accounts for).
  const ms = Math.round((n - 25569) * 86400 * 1000);
  const dt = new Date(ms);
  return validDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

// Accepts YYYY-MM-DD, YYYY/MM/DD, D/M/YYYY (Egyptian day-first) and
// Excel serial numbers. Returns 'YYYY-MM-DD' or null.
function parseDate(v) {
  if (typeof v === 'number') return excelSerialToDate(v);
  const s = asText(v);
  if (s === '') return null;
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) return validDate(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) return validDate(+m[3], +m[2], +m[1]);
  const n = parseNumber(s);
  if (n !== null) return excelSerialToDate(n);
  return null;
}

// 'فرخ'/'sheet' -> 'sheet', 'رزمة'/'ream' -> 'ream'.
// Returns null when empty (caller applies the default), undefined
// when the value is present but not a known unit.
function parseUnit(v) {
  const s = asText(v);
  if (s === '') return null;
  const low = s.toLowerCase();
  if (s === 'فرخ' || low === 'sheet') return 'sheet';
  if (s === 'رزمة' || low === 'ream') return 'ream';
  return undefined;
}

function xmlEscape(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function xmlUnescape(s) {
  return String(s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function colToIndex(letters) {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function indexToCol(i) {
  let s = '';
  i += 1;
  while (i > 0) {
    const m = (i - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    i = Math.floor((i - 1) / 26);
  }
  return s;
}

// ------------------------------------------------------------ CRC32 + ZIP ---
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

// Fixed DOS date/time (2020-01-01 00:00:00) so regenerated files are
// byte-identical — the template can be rebuilt without diff noise.
const DOS_TIME = 0;
const DOS_DATE = ((2020 - 1980) << 9) | (1 << 5) | 1;

// entries: [{ name, data: Buffer }] -> Buffer (a .zip / .xlsx file).
function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const deflated = zlib.deflateRawSync(e.data, { level: 9 });
    const crc = crc32(e.data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4); // version needed
    lh.writeUInt16LE(0x0800, 6); // UTF-8 file names
    lh.writeUInt16LE(8, 8); // deflate
    lh.writeUInt16LE(DOS_TIME, 10);
    lh.writeUInt16LE(DOS_DATE, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(deflated.length, 18);
    lh.writeUInt32LE(e.data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    localParts.push(lh, nameBuf, deflated);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4); // version made by
    ch.writeUInt16LE(20, 6); // version needed
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(DOS_TIME, 12);
    ch.writeUInt16LE(DOS_DATE, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(deflated.length, 20);
    ch.writeUInt32LE(e.data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt16LE(0, 30);
    ch.writeUInt16LE(0, 32);
    ch.writeUInt16LE(0, 34);
    ch.writeUInt16LE(0, 36);
    ch.writeUInt32LE(0, 38);
    ch.writeUInt32LE(offset, 42);
    centralParts.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + deflated.length;
  }
  const cdSize = centralParts.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

// Buffer (a .zip / .xlsx file) -> Map<name, Buffer>.
// Throws a plain-Arabic Error on corrupt input.
function readZip(buffer) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
  if (buffer.length < 22) {
    throw new Error('الملف ليس ملف إكسل صالح (صغير جداً أو تالف).');
  }
  let eocd = -1;
  const start = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= start; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) {
    throw new Error('الملف ليس ملف إكسل صالح (تعذّرت قراءة بنيته الداخلية).');
  }
  const cdCount = buffer.readUInt16LE(eocd + 10);
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  const files = new Map();
  let p = cdOffset;
  for (let i = 0; i < cdCount; i++) {
    if (p + 46 > buffer.length || buffer.readUInt32LE(p) !== 0x02014b50) {
      throw new Error('ملف إكسل تالف: دليل الملفات الداخلي غير صالح.');
    }
    const method = buffer.readUInt16LE(p + 10);
    const compSize = buffer.readUInt32LE(p + 20);
    const nameLen = buffer.readUInt16LE(p + 28);
    const extraLen = buffer.readUInt16LE(p + 30);
    const commentLen = buffer.readUInt16LE(p + 32);
    const localOff = buffer.readUInt32LE(p + 42);
    const name = buffer.toString('utf8', p + 46, p + 46 + nameLen);
    if (localOff + 30 > buffer.length || buffer.readUInt32LE(localOff) !== 0x04034b50) {
      throw new Error('ملف إكسل تالف: رأس ملف داخلي غير صالح (' + name + ').');
    }
    const lhNameLen = buffer.readUInt16LE(localOff + 26);
    const lhExtraLen = buffer.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lhNameLen + lhExtraLen;
    if (dataStart + compSize > buffer.length) {
      throw new Error('ملف إكسل تالف: بيانات الملف الداخلي مقطوعة (' + name + ').');
    }
    const comp = buffer.subarray(dataStart, dataStart + compSize);
    let data;
    if (method === 0) data = Buffer.from(comp);
    else if (method === 8) {
      try { data = zlib.inflateRawSync(comp); }
      catch { throw new Error('ملف إكسل تالف: تعذّر فك ضغط الملف الداخلي (' + name + ').'); }
    } else {
      throw new Error('ملف إكسل غير مدعوم: طريقة ضغط غير معروفة (' + method + ').');
    }
    files.set(name, data);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

// ------------------------------------------------------- row validation ----
// Each validator takes cells keyed by the exact template header and a
// `where` label (sheet + row) for error messages. It returns
// { record } or { error } — a bad row is reported, never dropped
// silently and never filled in with a guessed value.
function validatePaperRow(c, where) {
  const name = asText(c['اسم الورق']);
  if (!name) return { error: where + ': اسم الورق مطلوب.' };
  const group = asText(c['المجموعة']);
  let gsm = '';
  if (asText(c['الجرامات (gsm)']) !== '') {
    const n = parseNumber(c['الجرامات (gsm)']);
    if (n === null || n <= 0) {
      return { error: where + ': الجرامات (gsm) لازم تكون رقماً أكبر من صفر.' };
    }
    gsm = String(n);
  }
  const sizeCm = asText(c['المقاس (سم)']);
  let sheetsPerReam = null;
  if (asText(c['عدد الفرخ في الرزمة']) !== '') {
    const n = parseNumber(c['عدد الفرخ في الرزمة']);
    if (n === null || !Number.isInteger(n) || n <= 0) {
      return { error: where + ': عدد الفرخ في الرزمة لازم يكون عدداً صحيحاً أكبر من صفر.' };
    }
    sheetsPerReam = n;
  }
  let unit = 'sheet';
  if (asText(c['الوحدة']) !== '') {
    const u = parseUnit(c['الوحدة']);
    if (!u) return { error: where + ': الوحدة لازم تكون «فرخ» أو «رزمة».' };
    unit = u;
  }
  return { record: { name, group, gsm, sizeCm, sheetsPerReam, unit } };
}

function validateCustomerRow(c, where) {
  const name = asText(c['اسم العميل']);
  if (!name) return { error: where + ': اسم العميل مطلوب.' };
  const phone = asText(c['الهاتف']);
  const segment = asText(c['الشريحة']);
  let discountPct = null;
  if (asText(c['نسبة الخصم %']) !== '') {
    const n = parseNumber(c['نسبة الخصم %']);
    if (n === null || n < 0 || n > 100) {
      return { error: where + ': نسبة الخصم لازم تكون رقماً بين 0 و 100.' };
    }
    discountPct = n;
  }
  let oldDebt = 0;
  if (asText(c['مديونية قديمة (جنيه)']) !== '') {
    const n = parseNumber(c['مديونية قديمة (جنيه)']);
    if (n === null || n < 0) {
      return { error: where + ': المديونية القديمة لازم تكون رقماً لا يقل عن صفر.' };
    }
    oldDebt = n;
  }
  const notes = asText(c['ملاحظات']);
  return { record: { name, phone, segment, discountPct, oldDebt, notes } };
}

function validatePriceRow(c, where) {
  const paperName = asText(c['اسم الورق']);
  if (!paperName) return { error: where + ': اسم الورق مطلوب.' };
  const date = parseDate(c['تاريخ السريان']);
  if (!date) {
    return { error: where + ': تاريخ السريان مطلوب بصيغة YYYY-MM-DD (مثال: 2026-12-01).' };
  }
  if (asText(c['السعر بالجنيه']) === '') {
    return { error: where + ': السعر بالجنيه مطلوب — لا يُفترض سعر من عندنا.' };
  }
  const price = parseNumber(c['السعر بالجنيه']);
  if (price === null || price <= 0) {
    return { error: where + ': السعر بالجنيه لازم يكون رقماً أكبر من صفر.' };
  }
  let unit = null;
  if (asText(c['الوحدة']) !== '') {
    const u = parseUnit(c['الوحدة']);
    if (!u) return { error: where + ': الوحدة لازم تكون «فرخ» أو «رزمة».' };
    unit = u;
  }
  return { record: { paperName, effectiveDate: date, price, unit } };
}

const VALIDATORS = {
  papers: validatePaperRow,
  customers: validateCustomerRow,
  priceLists: validatePriceRow,
};

// Validate one table (header row + data rows) into `result`.
// headerRow: array of header cell values. dataRows: [{ row, cells }].
function processTable(collectionKey, label, headerRow, dataRows, result) {
  const headers = headerRow.map(normHeader).map(canonicalHeader);
  const expected = TEMPLATE_COLUMNS[collectionKey];
  const colIndex = {};
  for (const h of expected) colIndex[h] = headers.indexOf(h);
  const seenPapers = new Set();
  const seenPrices = new Set();
  for (const { row, cells } of dataRows) {
    const blank = cells.every((v) => v === undefined || asText(v) === '');
    if (blank) continue;
    const c = {};
    for (const h of expected) {
      const i = colIndex[h];
      c[h] = i >= 0 ? cells[i] : undefined;
    }
    const where = label + ' — الصف ' + row;
    const v = VALIDATORS[collectionKey](c, where);
    if (v.error) { result.errors.push(v.error); continue; }
    if (collectionKey === 'papers') {
      if (seenPapers.has(v.record.name)) {
        result.errors.push(where + ': اسم الورق «' + v.record.name + '» مكرر في الملف.');
        continue;
      }
      seenPapers.add(v.record.name);
    }
    if (collectionKey === 'priceLists') {
      const key = v.record.paperName + '\u0000' + v.record.effectiveDate;
      if (seenPrices.has(key)) {
        result.errors.push(where + ': سعر مكرر لنفس الورق ونفس تاريخ السريان.');
        continue;
      }
      seenPrices.add(key);
    }
    result[collectionKey].push(v.record);
  }
}

// The header row must contain exactly the template columns of one
// collection (any order). Returns the collection key or null.
function matchCollection(headerRow) {
  const normed = headerRow.map(normHeader).map(canonicalHeader).filter((h) => h !== '');
  for (const key of Object.keys(TEMPLATE_COLUMNS)) {
    const expected = TEMPLATE_COLUMNS[key];
    if (normed.length === expected.length && expected.every((h) => normed.includes(h))) {
      return key;
    }
  }
  return null;
}

// ---------------------------------------------------------- xlsx reading ---
function parseSharedStrings(buf) {
  if (!buf) return [];
  const xml = buf.toString('utf8');
  const out = [];
  const siRe = /<si>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = siRe.exec(xml)) !== null) {
    let text = '';
    const tRe = /<t[^>]*>([\s\S]*?)<\/t>/g;
    let t;
    while ((t = tRe.exec(m[1])) !== null) text += xmlUnescape(t[1]);
    out.push(text);
  }
  return out;
}

// One worksheet XML -> [{ row, cells }] sorted by row number.
// Cells are shared-string text, numbers, booleans or undefined.
function parseSheetGrid(xml, sharedStrings) {
  const rowsMap = new Map();
  const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c\s*>)/g;
  let m;
  while ((m = cellRe.exec(xml)) !== null) {
    const attrs = m[1];
    const inner = m[2] || '';
    const rMatch = attrs.match(/r="([A-Z]+)(\d+)"/);
    if (!rMatch) continue;
    const col = colToIndex(rMatch[1]);
    const rowNum = parseInt(rMatch[2], 10);
    const tMatch = attrs.match(/t="([^"]*)"/);
    const type = tMatch ? tMatch[1] : '';
    const vMatch = inner.match(/<v>([\s\S]*?)<\/v>/);
    const rawV = vMatch ? vMatch[1] : '';
    let value;
    if (type === 's') {
      const idx = parseInt(rawV, 10);
      value = Number.isInteger(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : '';
    } else if (type === 'inlineStr') {
      let text = '';
      const isMatch = inner.match(/<is>([\s\S]*?)<\/is>/);
      if (isMatch) {
        const tRe = /<t[^>]*>([\s\S]*?)<\/t>/g;
        let t;
        while ((t = tRe.exec(isMatch[1])) !== null) text += xmlUnescape(t[1]);
      }
      value = text;
    } else if (type === 'str') {
      value = xmlUnescape(rawV);
    } else if (type === 'b') {
      value = rawV === '1';
    } else if (type === 'e') {
      value = undefined;
    } else if (rawV === '') {
      value = undefined;
    } else {
      const n = Number(rawV);
      value = Number.isFinite(n) ? n : xmlUnescape(rawV);
    }
    if (!rowsMap.has(rowNum)) rowsMap.set(rowNum, []);
    rowsMap.get(rowNum)[col] = value;
  }
  return [...rowsMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([row, cells]) => ({ row, cells }));
}

function parseWorkbookSheets(workbookXml, files) {
  const relsXml = files.get('xl/_rels/workbook.xml.rels');
  const targets = new Map();
  if (relsXml) {
    const relRe = /<Relationship\b[^>]*>/g;
    let m;
    while ((m = relRe.exec(relsXml.toString('utf8'))) !== null) {
      const id = m[0].match(/Id="([^"]*)"/);
      const target = m[0].match(/Target="([^"]*)"/);
      const type = m[0].match(/Type="([^"]*)"/);
      if (id && target && type && /worksheet$/.test(type[1])) {
        targets.set(id[1], target[1]);
      }
    }
  }
  const sheets = [];
  const sheetRe = /<sheet\b[^>]*>/g;
  let m;
  while ((m = sheetRe.exec(workbookXml)) !== null) {
    const nameMatch = m[0].match(/name="([^"]*)"/);
    const idMatch = m[0].match(/r:id="([^"]*)"/);
    if (!nameMatch || !idMatch) continue;
    let target = targets.get(idMatch[1]);
    if (!target) continue;
    target = target.replace(/^\//, '');
    const key = target.startsWith('xl/') ? target : 'xl/' + target;
    const buf = files.get(key);
    if (!buf) continue;
    sheets.push({ name: xmlUnescape(nameMatch[1]), xml: buf.toString('utf8') });
  }
  return sheets;
}

function parseExcelBuffer(buffer) {
  const files = readZip(buffer);
  const result = emptyResult();
  const workbookBuf = files.get('xl/workbook.xml');
  if (!workbookBuf) {
    throw new Error('ملف إكسل تالف: لا يحتوي على مصنف (xl/workbook.xml).');
  }
  const sharedStrings = parseSharedStrings(files.get('xl/sharedStrings.xml'));
  const sheets = parseWorkbookSheets(workbookBuf.toString('utf8'), files);
  let sawKnownSheet = false;
  for (const sheet of sheets) {
    const grid = parseSheetGrid(sheet.xml, sharedStrings);
    if (grid.length === 0) continue;
    const collectionKey = COLLECTION_FOR_SHEET[sheet.name] || null;
    const matched = matchCollection(grid[0].cells);
    if (!matched) {
      if (collectionKey) {
        result.errors.push(
          'ورقة «' + sheet.name + '»: عناوين الأعمدة غير صحيحة — المتوقع: ' +
          TEMPLATE_COLUMNS[collectionKey].join(' | ') + '.'
        );
        sawKnownSheet = true;
      }
      // Any other sheet (e.g. تعليمات) is skipped silently.
      continue;
    }
    sawKnownSheet = true;
    processTable(matched, 'ورقة «' + sheet.name + '»', grid[0].cells, grid.slice(1), result);
  }
  if (!sawKnownSheet) {
    result.errors.push('الملف لا يحتوي على أي ورقة من أوراق القالب (ورق / عملاء / أسعار) بعناوين صحيحة.');
  }
  return result;
}

// ----------------------------------------------------------- CSV reading ---
// RFC 4180: quoted fields, doubled quotes, embedded newlines.
function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); field = ''; rows.push(row); row = []; }
    else if (ch === '\r') { /* \r\n handled by \n */ }
    else field += ch;
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

// A CSV file holds ONE table: its headers decide which collection it is.
function parseCsvText(text) {
  const result = emptyResult();
  const raw = String(text === null || text === undefined ? '' : text).replace(/^\uFEFF/, '');
  const rows = parseCsvRows(raw);
  while (rows.length > 0 && rows[rows.length - 1].every((f) => asText(f) === '')) rows.pop();
  if (rows.length === 0) {
    result.errors.push('ملف CSV فارغ.');
    return result;
  }
  const matched = matchCollection(rows[0]);
  if (!matched) {
    result.errors.push(
      'عناوين الأعمدة في ملف CSV لا تطابق أي ورقة من القالب — المتوقع لإحدى الأوراق: ' +
      Object.values(TEMPLATE_COLUMNS).map((c) => c.join(' | ')).join(' ؛ ')
    );
    return result;
  }
  const dataRows = rows.slice(1).map((cells, i) => ({ row: i + 2, cells }));
  processTable(matched, 'ملف CSV', rows[0], dataRows, result);
  return result;
}

// ---------------------------------------------------------- legacy import --
function toArray(src) {
  if (Array.isArray(src)) return src;
  if (src && typeof src === 'object') return Object.values(src);
  return [];
}

function legacyPaperToCells(r, isTransfer) {
  const sizeCm = asText(r.sizeCm) !== ''
    ? asText(r.sizeCm)
    : (r.widthCm !== null && r.widthCm !== undefined && r.heightCm !== null && r.heightCm !== undefined
      ? asText(r.widthCm) + 'x' + asText(r.heightCm)
      : '');
  return {
    'اسم الورق': r.name,
    'المجموعة': r.group !== undefined ? r.group : (r.grade !== undefined ? r.grade : ''),
    'الجرامات (gsm)': r.gsm,
    'المقاس (سم)': sizeCm,
    'عدد الفرخ في الرزمة': r.sheetsPerReam !== undefined && r.sheetsPerReam !== null
      ? r.sheetsPerReam
      : r.sheetsPerUnit,
    'الوحدة': r.unit,
  };
}

function legacyCustomerToCells(r, isTransfer) {
  let notes = asText(r.notes);
  if (isTransfer) {
    // Contact extras with no template column are appended to notes
    // in plain words — never dropped silently.
    const extras = [];
    if (asText(r.company)) extras.push('الشركة: ' + asText(r.company));
    if (asText(r.email)) extras.push('البريد: ' + asText(r.email));
    if (asText(r.taxId)) extras.push('الرقم الضريبي: ' + asText(r.taxId));
    if (asText(r.address)) extras.push('العنوان: ' + asText(r.address));
    if (asText(r.paymentTerms)) extras.push('شروط الدفع: ' + asText(r.paymentTerms));
    if (extras.length > 0) notes = (notes ? notes + ' | ' : '') + extras.join(' | ');
  }
  return {
    'اسم العميل': r.name,
    'الهاتف': r.phone,
    'الشريحة': r.segment !== undefined ? r.segment : (r.classification !== undefined ? r.classification : ''),
    'نسبة الخصم %': r.discountPct,
    'مديونية قديمة (جنيه)': r.oldDebt,
    'ملاحظات': notes,
  };
}

function parseLegacyJson(text) {
  const result = emptyResult();
  const str = typeof text === 'string' ? text : Buffer.from(text).toString('utf8');
  let obj;
  try {
    obj = JSON.parse(str);
  } catch {
    throw new Error('ملف JSON القديم غير صالح — تعذّرت قراءته.');
  }
  if (!obj || typeof obj !== 'object') {
    result.errors.push('ملف JSON القديم لا يحتوي على بيانات.');
    return result;
  }
  const isTransfer = obj.format === 'matba3ty-transfer';
  const coll = obj.collections && typeof obj.collections === 'object' ? obj.collections : null;
  const papersRaw = toArray(coll ? coll.papers : obj.papers);
  const customersRaw = toArray(coll ? coll.customers : obj.customers);
  const seenPapers = new Set();
  papersRaw.forEach((r, i) => {
    if (!r || typeof r !== 'object') return;
    const label = 'ملف JSON القديم — ورق رقم ' + (i + 1) + (asText(r.name) ? ' («' + asText(r.name) + '»)' : '');
    const v = validatePaperRow(legacyPaperToCells(r, isTransfer), label);
    if (v.error) { result.errors.push(v.error); return; }
    if (seenPapers.has(v.record.name)) {
      result.errors.push(label + ': اسم الورق «' + v.record.name + '» مكرر في الملف.');
      return;
    }
    seenPapers.add(v.record.name);
    result.papers.push(v.record);
    // Dated prices on the paper record become price-list rows.
    const prices = Array.isArray(r.prices) ? r.prices : [];
    prices.forEach((p, j) => {
      if (!p || typeof p !== 'object') return;
      const priceCells = {
        'اسم الورق': v.record.name,
        'تاريخ السريان': p.effectiveDate !== undefined ? p.effectiveDate : (p.from !== undefined ? p.from : p.date),
        'السعر بالجنيه': p.pricePerUnit !== undefined && p.pricePerUnit !== null
          ? p.pricePerUnit
          : (p.price !== undefined && p.price !== null ? p.price : p.unitPrice),
        'الوحدة': r.unit,
      };
      const pv = validatePriceRow(priceCells, label + ' — سعر رقم ' + (j + 1));
      if (pv.error) result.errors.push(pv.error);
      else result.priceLists.push(pv.record);
    });
  });
  customersRaw.forEach((r, i) => {
    if (!r || typeof r !== 'object') return;
    const label = 'ملف JSON القديم — عميل رقم ' + (i + 1) + (asText(r.name) ? ' («' + asText(r.name) + '»)' : '');
    const v = validateCustomerRow(legacyCustomerToCells(r, isTransfer), label);
    if (v.error) result.errors.push(v.error);
    else result.customers.push(v.record);
  });
  if (papersRaw.length === 0 && customersRaw.length === 0 && !obj.settings && !coll && !isTransfer) {
    result.errors.push('الملف لا يحتوي على بيانات ورق أو عملاء يمكن استيرادها.');
  }
  return result;
}

function b64urlDecode(s) {
  const b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
  const pad = (4 - (b64.length % 4)) % 4;
  return Buffer.from(b64 + '='.repeat(pad), 'base64');
}

// Decrypt a legacy .pcp backup (AES-256-GCM, PBKDF2 310000 / SHA-256 —
// the same parameters Print-Calc-Pro.html exportEncrypted() uses) and
// parse the browser database JSON inside it.
function parseLegacyPcp(input, password) {
  const str = Buffer.isBuffer(input) ? input.toString('utf8') : String(input);
  let env;
  try {
    env = JSON.parse(str);
  } catch {
    throw new Error('ملف .pcp غير صالح — تعذّرت قراءته.');
  }
  if (!env || env.app !== 'PrintCalcPro' || env.v !== 1 ||
      typeof env.salt !== 'string' || typeof env.iv !== 'string' || typeof env.data !== 'string') {
    throw new Error('ملف .pcp غير صالح — الصيغة غير معروفة (المتوقع نسخة Print Calc Pro المشفّرة v1).');
  }
  if (typeof password !== 'string' || password === '') {
    throw new Error('كلمة سر ملف .pcp مطلوبة لفتحه.');
  }
  let salt;
  let iv;
  let raw;
  try {
    salt = b64urlDecode(env.salt);
    iv = b64urlDecode(env.iv);
    raw = b64urlDecode(env.data);
  } catch {
    throw new Error('ملف .pcp غير صالح — بيانات التشفير غير مقروءة.');
  }
  if (salt.length !== 16 || iv.length !== 12 || raw.length <= 16) {
    throw new Error('ملف .pcp غير صالح — بيانات التشفير ناقصة.');
  }
  let plain;
  try {
    const key = crypto.pbkdf2Sync(password, salt, 310000, 32, 'sha256');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(raw.subarray(raw.length - 16));
    plain = Buffer.concat([
      decipher.update(raw.subarray(0, raw.length - 16)),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    throw new Error('تعذّر فتح ملف .pcp — كلمة السر غير صحيحة أو الملف تالف.');
  }
  return parseLegacyJson(plain);
}

// ---------------------------------------------------------- xlsx writing --
// rowsBySheet: { [sheetName]: string[][] } — first row of each sheet is
// its header row. Numbers become numeric cells, everything else becomes
// a shared string; empty cells are skipped.
function buildExportXlsx(rowsBySheet) {
  const names = Object.keys(rowsBySheet || {});
  if (names.length === 0) throw new Error('لا توجد أوراق للتصدير.');
  for (const n of names) {
    if (typeof n !== "string" || n === "" || n.length > 31 || /[\[\]:*?/\\]/.test(n)) {
      throw new Error('اسم ورقة غير صالح للتصدير: ' + JSON.stringify(n));
    }
    if (!Array.isArray(rowsBySheet[n])) {
      throw new Error('ورقة «' + n + '» لازم تكون مصفوفة صفوف.');
    }
  }
  const ss = [];
  const ssIndex = new Map();
  let ssRefs = 0;
  const intern = (s) => {
    ssRefs++;
    if (!ssIndex.has(s)) { ssIndex.set(s, ss.length); ss.push(s); }
    return ssIndex.get(s);
  };
  const sheetsXml = names.map((name) => {
    const rows = rowsBySheet[name];
    let maxCol = 0;
    const rowXml = rows.map((row, ri) => {
      if (!Array.isArray(row)) {
        throw new Error('ورقة «' + name + '» — الصف ' + (ri + 1) + ' لازم يكون مصفوفة.');
      }
      const cells = [];
      row.forEach((v, ci) => {
        if (v === null || v === undefined || v === '') return;
        const ref = indexToCol(ci) + (ri + 1);
        if (typeof v === 'number' && Number.isFinite(v)) {
          cells.push('<c r="' + ref + '"><v>' + v + '</v></c>');
        } else {
          cells.push('<c r="' + ref + '" t="s"><v>' + intern(String(v)) + '</v></c>');
        }
        if (ci + 1 > maxCol) maxCol = ci + 1;
      });
      return '<row r="' + (ri + 1) + '">' + cells.join('') + '</row>';
    }).join('');
    const dim = 'A1:' + (maxCol > 0 ? indexToCol(maxCol - 1) + rows.length : 'A1');
    const cols = maxCol > 0
      ? '<cols>' + Array.from({ length: maxCol }, (_, i) =>
        '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="22"/>').join('') + '</cols>'
      : '';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<dimension ref="' + dim + '"/><sheetViews><sheetView workbookViewId="0"/></sheetViews>' +
      cols + '<sheetData>' + rowXml + '</sheetData></worksheet>';
  });
  const sharedStringsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="' + ssRefs +
    '" uniqueCount="' + ss.length + '">' +
    ss.map((s) => '<si><t xml:space="preserve">' + xmlEscape(s) + '</t></si>').join('') + '</sst>';
  const workbookXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
    names.map((n, i) =>
      '<sheet name="' + xmlEscape(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') +
    '</sheets></workbook>';
  const relsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    names.map((n, i) =>
      '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') +
    '<Relationship Id="rId' + (names.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>' +
    '</Relationships>';
  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    names.map((n, i) =>
      '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') +
    '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
    '</Types>';
  const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';
  const entries = [
    { name: '[Content_Types].xml', data: Buffer.from(contentTypes, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rootRels, 'utf8') },
    { name: 'xl/workbook.xml', data: Buffer.from(workbookXml, 'utf8') },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(relsXml, 'utf8') },
    { name: 'xl/sharedStrings.xml', data: Buffer.from(sharedStringsXml, 'utf8') },
    ...names.map((n, i) => ({
      name: 'xl/worksheets/sheet' + (i + 1) + '.xml',
      data: Buffer.from(sheetsXml[i], 'utf8'),
    })),
  ];
  return buildZip(entries);
}

// ----------------------------------------------------------- CSV writing ---
function csvEscape(field) {
  const s = field === null || field === undefined ? '' : String(field);
  if (/[",\n\r]/.test(s) || s !== s.trim()) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

// rows: string[][] (first row = headers). UTF-8 with BOM, \r\n lines.
function buildExportCsv(rows) {
  if (!Array.isArray(rows)) throw new Error('صفوف CSV لازم تكون مصفوفة.');
  const body = rows.map((r) => {
    if (!Array.isArray(r)) throw new Error('كل صف في CSV لازم يكون مصفوفة.');
    return r.map(csvEscape).join(',');
  }).join('\r\n');
  return '\uFEFF' + (body === '' ? '' : body + '\r\n');
}

module.exports = {
  TEMPLATE_COLUMNS,
  SHEET_NAMES,
  parseExcelBuffer,
  parseCsvText,
  parseLegacyJson,
  parseLegacyPcp,
  buildExportXlsx,
  buildExportCsv,
};
