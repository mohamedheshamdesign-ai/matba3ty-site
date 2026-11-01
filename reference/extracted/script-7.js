
'use strict';
/* ====== أدوات عامة ====== */
const E = makePricingEngine(Decimal);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const nowISO = () => new Date().toISOString();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clone = o => JSON.parse(JSON.stringify(o ?? null));
const getP = (o, p) => p.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
const setP = (o, p, v) => { const ks = p.split('.'); let c = o; ks.slice(0, -1).forEach(k => { if (c[k] == null || typeof c[k] !== 'object') c[k] = {}; c = c[k]; }); c[ks[ks.length - 1]] = v; };
const dt = iso => { if (!iso) return '—'; const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar');

function fmtNum(v, dp = 2) {
  if (v === null || v === undefined || v === '') return '—';
  const p = E.parse(v); if (p.state !== 'ok') return esc(v);
  const s = p.d.toDecimalPlaces(dp).toFixed(dp);
  const [i, f] = s.split('.'); const neg = i.startsWith('-'); const ii = neg ? i.slice(1) : i;
  return (neg ? '-' : '') + ii.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f ? '.' + f : '');
}
const N = (v, dp = 2) => `<span class="num">${fmtNum(v, dp)}</span>`;
const Q = v => N(v, 0);
const raw = v => (v === '' || v == null) ? '—' : `<span class="num">${esc(E.norm(v))}</span>`;
const money = v => `${N(v)}${S.settings.currency ? ' <span class="cur">' + esc(S.settings.currency) + '</span>' : ''}`;

/* ====== الحالة ====== */
const COLLS = ['products', 'papers', 'machines', 'finishing', 'tables', 'rounding'];
const S = {
  mode: 'loading', settings: {}, products: {}, papers: {}, machines: {}, finishing: {}, tables: {}, rounding: {}, quotes: {}, audit: {},
  loaded: {}, canWrite: false, permErr: '', me: null, names: {}, namesPending: false,
  ui: { page: 'home', q: {}, filter: {}, sort: {}, limit: {}, imp: { type: 'papers' } },
  calc: { productId: '', inputs: {} },
  draft: loadDraft(), role: null, perms: {},
};
let db = null, userCap = null, downloads = null, FORM = null;

/* ====== التخزين ====== */
function dbErrMsg(e) {
  const c = e && e.code;
  if (c === 'invalid_argument') return 'لا تملك صلاحية تعديل البيانات، أو أن البيانات غير صالحة للحفظ.';
  if (c === 'quota_exceeded') return 'امتلأت سعة التخزين. احذف بيانات قديمة ثم أعد المحاولة.';
  if (c === 'resource_exhausted') return 'عمليات كثيرة في وقت قصير. انتظر قليلاً ثم أعد المحاولة.';
  return 'تعذر الحفظ. تحقق من الاتصال وأعد المحاولة.';
}
async function put(coll, id, doc) {
  if (db && COLLS.includes(coll) && !S.canWrite) { const pe = new Error('permission'); pe.code = 'permission-denied'; throw pe; }
  if (db) {
    try { await db.collection(coll).doc(id).set(doc); }
    catch (e) { if (e && e.code === 'unavailable') { await new Promise(r => setTimeout(r, 600 + Math.random() * 600)); await db.collection(coll).doc(id).set(doc); } else throw e; }
  }
  S[coll][id] = doc; schedule();
  if (S.mode === 'portable') schedulePersist();
}
async function remove(coll, id) { if (db && COLLS.includes(coll) && !S.canWrite) { const pe = new Error('permission'); pe.code = 'permission-denied'; throw pe; } if (db) await db.collection(coll).doc(id).delete(); delete S[coll][id]; schedule(); if (S.mode === 'portable') schedulePersist(); }
function compact(o) {
  if (o == null) return '';
  const c = clone(o); ['updatedAt', 'updatedBy', 'version', 'createdAt'].forEach(k => delete c[k]);
  const s = JSON.stringify(c); return s.length > 3000 ? s.slice(0, 3000) + '…' : s;
}
async function audit(action, entity, entityId, label, before, after, reason) {
  const day = today();
  const entry = { at: nowISO(), by: S.me || null, action, entity, entityId: entityId || '', label: label || '', reason: reason || '', before: compact(before), after: compact(after) };
  const cur = S.audit[day];
  const doc = { day, entries: [...(cur ? cur.entries : []), entry] };
  try { await put('audit', day, doc); } catch (e) { toast('تعذر تسجيل العملية في سجل التعديلات', 'err'); }
}
async function saveEntity(coll, id, data, label, reason) {
  const before = S[coll][id] ? clone(S[coll][id]) : null;
  const doc = { ...data, id, version: ((before && before.version) || 0) + 1, createdAt: (before && before.createdAt) || nowISO(), updatedAt: nowISO(), updatedBy: S.me || null };
  await put(coll, id, doc);
  await audit(before ? 'update' : 'create', coll, id, label, before, doc, reason);
  return doc;
}

/* ====== التهيئة ====== */
async function init() {
  document.addEventListener('click', onClick);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('input', onInput);
  document.addEventListener('change', onChange);
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && (e.target.id === 'catQ' || e.target.dataset.dmeta)) e.preventDefault(); });
  injectQdCss();
  if (window.PORTABLE) { portableBoot(); return; }
  const t = (location.hash || '').replace('#', '');
  if (PAGES[t]) S.ui.page = t;
  renderShell(); render(true);
  const c = window.claude;
  if (!c || typeof c.use !== 'function') { goLocal(); return; }
  let d = null;
  try { [d, userCap, downloads] = await Promise.all([c.use('db'), c.use('user'), c.use('downloads')]); } catch (e) { d = null; }
  if (!d) { goLocal(); return; }
  db = d; S.mode = 'db';
  S.canWrite = false; S.permErr = '';
  if (!userCap) S.permErr = 'تعذر التحقق من صلاحيتك (خدمة المستخدم غير متاحة). الصفحة للعرض فقط.';
  else {
    try { S.canWrite = !!(await userCap.canEdit()); } catch (e) { S.canWrite = false; S.permErr = 'تعذر التحقق من صلاحية التعديل. الصفحة للعرض فقط حتى ينجح التحقق.'; }
    try { S.me = await userCap.id(); } catch (e) { S.me = null; }
  }
  subscribe(); renderShell(); render(true);
  if (S.permErr) toast(S.permErr, 'err');
}
function goLocal() { S.mode = 'local'; S.canWrite = true; S.permErr = ''; COLLS.concat(['quotes', 'audit', 'settings']).forEach(k => S.loaded[k] = true); renderShell(); render(true); }
function subscribe() {
  const err = e => { if (e && e.code === 'revoked') { S.mode = 'revoked'; renderShell(); } };
  COLLS.forEach(c => db.collection(c).onSnapshot(snap => {
    const m = {}; snap.docs.forEach(d => { m[d.id] = { ...d.data(), id: d.id }; }); S[c] = m; S.loaded[c] = true; schedule();
  }, err));
  db.collection('quotes').orderBy('createdAt', 'desc').limit(1000).onSnapshot(snap => {
    const m = {}; snap.docs.forEach(d => { m[d.id] = { ...d.data(), id: d.id }; }); S.quotes = m; S.loaded.quotes = true; schedule();
  }, err);
  db.collection('audit').orderBy('day', 'desc').limit(90).onSnapshot(snap => {
    const m = {}; snap.docs.forEach(d => { m[d.id] = d.data(); }); S.audit = m; S.loaded.audit = true; schedule();
  }, err);
  db.doc('config/settings').onSnapshot(s => { S.settings = s.exists ? { ...s.data() } : {}; S.loaded.settings = true; schedule(); }, err);
}
let rq = 0;
function schedule() { if (rq) return; rq = requestAnimationFrame(() => { rq = 0; render(false); }); }

/* ====== الواجهة العامة ====== */
const NAV = [
  ['التسعير', [['home', 'لوحة التحكم'], ['calc', 'حاسبة التسعير'], ['quotes', 'عروض الأسعار']]],
  ['إعداد الأسعار', [['products', 'المنتجات'], ['strategies', 'أنظمة التسعير'], ['papers', 'الخامات والورق'], ['machines', 'الماكينات والزنكات والطباعة'], ['finishing', 'التشطيبات'], ['tables', 'جداول الأسعار'], ['rounding', 'سياسات التقريب']]],
  ['النظام', [['excel', 'استيراد وتصدير Excel'], ['audit', 'سجل التعديلات'], ['users', 'الحسابات'], ['prefs', 'الإعدادات'], ['account', 'حسابي']]],
];
const REG = (s = 30) => `<svg class="regmark" width="${s}" height="${s}" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="8.5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="16" cy="16" r="3.2" fill="currentColor"/><path d="M16 1v30M1 16h30" stroke="currentColor" stroke-width="1.6"/></svg>`;
function renderShell() {
  const side = $('#side');
  const modeTxt = S.mode === 'db' ? 'البيانات محفوظة على الخادم' : S.mode === 'local' ? 'وضع مؤقت: البيانات لن تُحفظ' : S.mode === 'revoked' ? 'انتهت صلاحية الوصول' : 'جارِ الاتصال…';
  const me = isPortable() ? (PDB.accounts[S.me] || {}) : null;
  side.innerHTML = `<a class="brand" href="#home" data-nav="home"><span style="color:#5BB6C7">${LOGO(40)}</span><span><b>Print Calc</b><small>نظام تسعير الطباعة</small></span></a>
  <nav class="nav" aria-label="القائمة الرئيسية">${NAV.map(([g, items]) => [g, items.filter(([k]) => allowed(k))]).filter(([, items]) => items.length).map(([g, items]) => `<p class="nav-g">${g}</p>` + items.map(([k, l]) => `<a href="#${k}" data-nav="${k}" class="${S.ui.page === k ? 'on' : ''}" ${S.ui.page === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')).join('')}</nav>
  ${me ? `<div class="side-foot"><div><b style="color:var(--side-strong)">${esc(me.name || '')}</b> — ${me.role === 'admin' ? 'مدير' : 'حساب محدود'}</div><div style="margin:8px 0">${saveStatusHTML()}</div><button class="btn sm" data-act="logout">تسجيل الخروج</button></div>`
    : `<div class="side-foot"><div><span class="dot ${S.mode === 'db' ? '' : 'local'}"></span>${modeTxt}</div><div style="margin-top:4px">الصلاحية: ${S.canWrite ? 'تعديل الأسعار والإعدادات' : 'عرض فقط'}${S.permErr ? '<br>' + esc(S.permErr) : ''}</div></div>`}`;
}
function render(full) {
  const main = $('#main'); if (!main) return;
  if (!allowed(S.ui.page)) { S.ui.page = defaultPage(); full = true; }
  const page = PAGES[S.ui.page];
  const sig = COLLS.map(c => Object.keys(S[c]).length).join(',') + '|' + Object.keys(S.loaded).length;
  if (!full && S.ui.page === 'calc' && $('#calcForm') && sig === S.ui.calcSig) { renderCalcOut(); return; }
  S.ui.calcSig = sig;
  const a = document.activeElement; const fid = a && a.id && main.contains(a) ? a.id : null;
  const sel = fid && typeof a.selectionStart === 'number' ? [a.selectionStart, a.selectionEnd] : null;
  main.innerHTML = `<div class="wrap">${loadingNote()}${page.render()}</div>`;
  if (page.after) page.after();
  $$('.nav a').forEach(x => { const on = x.dataset.nav === S.ui.page; x.classList.toggle('on', on); on ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'); });
  if (fid) { const el = document.getElementById(fid); if (el) { el.focus(); if (sel && el.setSelectionRange) try { el.setSelectionRange(sel[0], sel[1]); } catch (e) { } } }
}
function loadingNote() {
  if (S.mode === 'loading') return `<div class="banner info" style="margin-bottom:16px">جارِ تحميل البيانات…</div>`;
  if (S.mode === 'local') return `<div class="banner warn" style="margin-bottom:16px"><b>وضع مؤقت.</b> التخزين غير متاح في هذا العرض، وأي بيانات تدخلها ستضيع عند إغلاق الصفحة. افتح الصفحة المنشورة لحفظ البيانات.</div>`;
  if (S.mode === 'revoked') return `<div class="banner err" style="margin-bottom:16px">لم تعد تملك صلاحية الوصول لهذه البيانات.</div>`;
  return '';
}
function go(p) { if (!allowed(p)) p = defaultPage(); S.ui.page = p; try { history.replaceState(null, '', '#' + p); } catch (e) { } render(true); window.scrollTo(0, 0); const m = $('#main h1'); if (m) { m.setAttribute('tabindex', '-1'); m.focus({ preventScroll: true }); } }
function toast(msg, kind) { const t = $('#toast'); const d = document.createElement('div'); if (kind) d.className = kind; d.textContent = msg; d.setAttribute('role', 'status'); t.appendChild(d); setTimeout(() => d.remove(), kind === 'err' ? 6000 : 3200); }
const head = (t, sub, act) => `<div class="page-h"><div><h1>${t}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${act ? `<div class="actions">${act}</div>` : ''}</div>`;
const isPortable = () => S.mode === 'portable';
const isAdmin = () => isPortable() ? S.role === 'admin' : S.canWrite;
const perm = k => isAdmin() || !!(isPortable() && S.role === 'limited' && S.perms && S.perms[k]);
const canW = () => isAdmin() && S.mode !== 'revoked';
const canQ = () => S.mode !== 'revoked' && (isAdmin() || perm('quotes'));
const canCost = () => isAdmin() || perm('seeCost');
const canManual = () => isAdmin() || perm('manualPrice');
const canExport = () => isAdmin() || perm('export') || !isPortable();
const LIMITED_PAGES = ['calc', 'quotes', 'account'];
function allowed(p) {
  if (!PAGES[p]) return false;
  if (p === 'users') return isPortable() && isAdmin();
  if (p === 'account') return isPortable();
  return !isPortable() || isAdmin() || LIMITED_PAGES.includes(p);
}
const defaultPage = () => (isPortable() && !isAdmin() ? 'calc' : 'home');
const addBtn = (c, l) => canW() ? `<button class="btn primary" data-act="add" data-c="${c}">${l}</button>` : '';
const chip = (t, k) => `<span class="chip ${k || ''}">${esc(t)}</span>`;
const activeChip = o => o.active === false ? chip('موقوف') : chip('نشط', 'ok');
const sampleChip = o => o.sample ? ' ' + chip('تجريبي', 'warn') : '';

/* ====== جدول قوائم عام: بحث، فرز، صفحات ====== */
function listTable({ page, rows, cols, empty, filters }) {
  const q = (S.ui.q[page] || '').trim().toLowerCase();
  const f = S.ui.filter[page] || '';
  let list = rows;
  if (filters && f) list = list.filter(filters.fn(f));
  if (q) list = list.filter(r => cols.some(c => String(c.v ? c.v(r) : '').toLowerCase().includes(q)));
  const so = S.ui.sort[page];
  if (so) { const c = cols.find(x => x.k === so.k); if (c && c.v) list = [...list].sort((a, b) => { const x = c.v(a), y = c.v(b); const r = (typeof x === 'number' && typeof y === 'number') ? x - y : String(x ?? '').localeCompare(String(y ?? ''), 'ar', { numeric: true }); return so.d === 'desc' ? -r : r; }); }
  const lim = S.ui.limit[page] || 50;
  const shown = list.slice(0, lim);
  const tools = `<div class="panel-h"><div class="toolbar"><input type="search" id="s-${page}" data-search="${page}" placeholder="بحث…" aria-label="بحث" value="${esc(S.ui.q[page] || '')}">${filters ? `<select data-filter="${page}" aria-label="تصفية">${filters.opts.map(([v, l]) => `<option value="${v}" ${f === v ? 'selected' : ''}>${l}</option>`).join('')}</select>` : ''}</div><span class="muted small">${list.length} من ${rows.length}</span></div>`;
  if (!rows.length) return `<div class="panel"><div class="empty">${empty}</div></div>`;
  const th = cols.map(c => { const s = so && so.k === c.k ? (so.d === 'asc' ? ' ▲' : ' ▼') : ''; return `<th ${c.r ? 'style="text-align:end"' : ''} ${s ? `aria-sort="${so.d === 'asc' ? 'ascending' : 'descending'}"` : ''}>${c.v && c.l ? `<button data-act="sort" data-p="${page}" data-k="${c.k}">${c.l}${s}</button>` : (c.l || '')}</th>`; }).join('');
  const body = shown.map(r => `<tr>${cols.map(c => `<td class="${c.r ? 'r' : ''}">${c.h(r)}</td>`).join('')}</tr>`).join('');
  return `<div class="panel">${tools}<div class="tbl-wrap"><table class="tbl"><thead><tr>${th}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}" class="muted">لا توجد نتائج مطابقة.</td></tr>`}</tbody></table></div>${list.length > lim ? `<div class="more"><span>يُعرض ${shown.length} من ${list.length}</span><button class="btn sm" data-act="more" data-p="${page}">عرض 50 أخرى</button></div>` : ''}</div>`;
}
const rowActs = (c, o, extra = '') => canW() ? `<div class="row-act">${extra}<button class="btn sm" data-act="edit" data-c="${c}" data-id="${o.id}">تعديل</button><button class="btn sm ghost" data-act="toggle" data-c="${c}" data-id="${o.id}">${o.active === false ? 'تفعيل' : 'إيقاف'}</button><button class="btn sm ghost danger" data-act="del" data-c="${c}" data-id="${o.id}">حذف</button></div>` : '';

/* ====== منشئ النماذج ====== */
const opt = (v, l) => [v, l];
function fieldOpts(f) { return typeof f.opts === 'function' ? f.opts() : f.opts; }
function cellInput(c, v) {
  if (c.t === 'select') return `<select data-c="${c.k}" aria-label="${esc(c.l)}">${c.opts.map(([a, b]) => `<option value="${esc(a)}" ${String(v ?? '') === String(a) ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
  return `<input type="text" data-c="${c.k}" aria-label="${esc(c.l)}" value="${esc(v ?? '')}" ${c.t === 'num' || c.t === 'int' ? 'inputmode="decimal" class="numin"' : ''}>`;
}
function rowHTML(f, r) { return `<tr>${f.cols.map(c => `<td>${cellInput(c, r ? r[c.k] : '')}</td>`).join('')}<td><button type="button" class="icon-btn" data-act="rowDel" aria-label="حذف السطر">×</button></td></tr>`; }
function fieldHTML(f, v) {
  const id = 'f-' + f.k.replace(/[^\w]/g, '_');
  const val = getP(v, f.k);
  const hint = f.hint ? `<small class="hint" id="${id}-h">${esc(f.hint)}</small>` : '';
  const desc = f.hint ? `aria-describedby="${id}-h"` : '';
  const wide = (f.wide || ['textarea', 'rows', 'checks', 'note'].includes(f.t)) ? ' wide' : '';
  const lab = `<label for="${id}">${esc(f.l)}${f.req ? ' <span class="req" aria-hidden="true">*</span>' : ''}</label>`;
  switch (f.t) {
    case 'note': return `<p class="note wide" data-f="${f.k}">${f.html}</p>`;
    case 'check': return `<div class="fld chk${wide}" data-f="${f.k}"><label><input type="checkbox" id="${id}" ${val ? 'checked' : ''} ${desc}> ${esc(f.l)}</label>${hint}</div>`;
    case 'checks': {
      const os = fieldOpts(f); const sel = val || [];
      return `<div class="fld wide" data-f="${f.k}"><span style="display:block;font-size:.84rem;color:var(--ink-2);margin-bottom:4px">${esc(f.l)}</span>${os.length ? `<div class="checks">${os.map(([a, b]) => `<label><input type="checkbox" value="${esc(a)}" ${sel.includes(a) ? 'checked' : ''}> ${esc(b)}</label>`).join('')}</div>` : `<p class="muted small" style="margin:0">${esc(f.emptyText || 'لا توجد عناصر بعد.')}</p>`}${hint}</div>`;
    }
    case 'rows': return `<div class="fld wide" data-f="${f.k}"><span style="display:block;font-size:.84rem;color:var(--ink-2);margin-bottom:4px">${esc(f.l)}</span><div class="rows-wrap"><table class="rows"><thead><tr>${f.cols.map(c => `<th>${esc(c.l)}</th>`).join('')}<th></th></tr></thead><tbody>${(val || []).map(r => rowHTML(f, r)).join('')}</tbody></table></div><button type="button" class="btn sm" data-act="rowAdd" data-k="${f.k}">${esc(f.add || 'إضافة سطر')}</button>${hint}</div>`;
    case 'select': return `<div class="fld${wide}" data-f="${f.k}">${lab}<select id="${id}" ${desc}>${fieldOpts(f).map(([a, b]) => `<option value="${esc(a)}" ${String(val ?? '') === String(a) ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>${hint}</div>`;
    case 'textarea': return `<div class="fld${wide}" data-f="${f.k}">${lab}<textarea id="${id}" ${desc}>${esc(val ?? '')}</textarea>${hint}</div>`;
    default: return `<div class="fld${wide}" data-f="${f.k}">${lab}<input type="${f.t === 'date' ? 'date' : f.t === 'password' ? 'password' : 'text'}" ${f.t === 'password' ? 'autocomplete="new-password"' : ''} id="${id}" ${desc} value="${esc(val ?? '')}" ${f.t === 'num' || f.t === 'int' ? 'inputmode="decimal" class="numin"' : ''} ${f.ph ? `placeholder="${esc(f.ph)}"` : ''}>${hint}</div>`;
  }
}
function sectionsHTML(sections, v) {
  return sections.filter(Boolean).map((s, i) => `<div class="sec" data-sec="${i}">${s.title ? `<h3>${esc(s.title)}</h3>` : ''}${s.hint ? `<p>${esc(s.hint)}</p>` : ''}<div class="grid2">${s.fields.map(f => fieldHTML(f, v)).join('')}</div></div>`).join('');
}
function readForm(root, sections) {
  const v = {};
  sections.filter(Boolean).forEach(s => s.fields.forEach(f => {
    if (f.t === 'note') return;
    const w = root.querySelector(`[data-f="${f.k}"]`); if (!w) return;
    let val;
    if (f.t === 'check') val = w.querySelector('input').checked;
    else if (f.t === 'checks') val = $$('input:checked', w).map(i => i.value);
    else if (f.t === 'rows') val = $$('tbody tr', w).map(tr => { const o = {}; f.cols.forEach(c => { o[c.k] = tr.querySelector(`[data-c="${c.k}"]`).value.trim(); }); return o; })
      .filter(o => f.cols.some(c => c.t !== 'select' && o[c.k] !== ''));
    else val = w.querySelector('input,select,textarea').value.trim();
    setP(v, f.k, val);
  }));
  return v;
}
function applyShow() {
  if (!FORM) return; const root = $('#dlg'); const v = readForm(root, FORM.sections);
  FORM.sections.filter(Boolean).forEach((s, i) => {
    const sec = root.querySelector(`[data-sec="${i}"]`); if (sec) sec.hidden = s.show ? !s.show(v) : false;
    s.fields.forEach(f => { const w = root.querySelector(`[data-f="${f.k}"]`); if (w) w.hidden = f.show ? !f.show(v) : false; });
  });
  if (FORM.onLive) FORM.onLive(v);
}
function openDlg(html, narrow) { const d = $('#dlg'); d.className = narrow ? 'narrow' : ''; d.innerHTML = html; if (!d.open) d.showModal(); }
function closeDlg() { const d = $('#dlg'); if (d.open) d.close(); FORM = null; }
function editDialog({ title, sections, vals, onSave, extra, onLive, intro }) {
  FORM = { sections, onSave, onLive };
  openDlg(`<form class="dlg" data-form="dlg" novalidate><header class="dlg-h"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-act="close" aria-label="إغلاق">×</button></header>
  <div class="dlg-b">${intro || ''}${sectionsHTML(sections, vals)}${extra || ''}<div class="form-errs" id="formErrs" role="alert"></div></div>
  <footer class="dlg-f"><button type="submit" class="btn primary">حفظ</button><button type="button" class="btn ghost" data-act="close">إلغاء</button></footer></form>`);
  applyShow();
  const first = $('#dlg details[open] #catQ') || $('#dlg .grid2 input:not([type=checkbox]),#dlg .grid2 select'); if (first) first.focus();
}
function showFormErrors(errs) {
  const box = $('#formErrs'); if (!box) return;
  box.innerHTML = errs.length ? `<div class="banner err"><b>لم يتم الحفظ. صحّح ما يلي:</b><ul>${errs.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '';
  if (errs.length) box.scrollIntoView({ block: 'nearest' });
}
function confirmBox(msg, okText = 'تأكيد', danger = true) {
  return new Promise(res => {
    const d = $('#cfm');
    d.innerHTML = `<div class="dlg"><header class="dlg-h"><h2>تأكيد</h2></header><div class="dlg-b"><p style="margin:0">${msg}</p></div><footer class="dlg-f"><button class="btn ${danger ? 'primary' : 'primary'}" data-r="1" style="${danger ? 'background:var(--danger);border-color:var(--danger);color:#fff' : ''}">${esc(okText)}</button><button class="btn ghost" data-r="0">إلغاء</button></footer></div>`;
    d.className = 'narrow';
    const done = v => { d.close(); res(v); };
    d.onclick = e => { const b = e.target.closest('[data-r]'); if (b) done(b.dataset.r === '1'); };
    d.oncancel = () => res(false);
    d.showModal(); $('[data-r="0"]', d).focus();
  });
}

/* ====== التحقق من الإعدادات ====== */
function V() {
  const errs = [];
  const n = (val, label, o = {}) => {
    const p = E.parse(val);
    if (p.state === 'empty') { if (o.req) errs.push(`${label}: القيمة مطلوبة`); return null; }
    if (p.state === 'invalid') { errs.push(`${label}: «${val}» ليس رقماً صالحاً`); return null; }
    if (o.int && !p.d.isInteger()) { errs.push(`${label}: يجب أن يكون عدداً صحيحاً`); return null; }
    if (o.pos && p.d.lte(0)) { errs.push(`${label}: يجب أن يكون أكبر من صفر`); return null; }
    if (p.d.lt(0)) { errs.push(`${label}: لا يمكن أن يكون سالباً`); return null; }
    return p.d;
  };
  const req = (val, label) => { if (!String(val ?? '').trim()) errs.push(`${label}: مطلوب`); };
  const tiers = (t, label) => { const r = E.validateTiers(t, label); r.errors.forEach(e => errs.push(e.message)); return r.warnings; };
  return { errs, n, req, tiers };
}
function uniqueName(coll, name, id) { return !Object.values(S[coll]).some(o => o.id !== id && String(o.name || '').trim() === String(name || '').trim()); }

function paperIssues(p) {
  const out = [];
  if (!E.UNIT_LABEL[p.unit]) out.push('وحدة السعر غير محددة');
  if (p.unit === 'ream' && E.isEmpty(p.sheetsPerUnit)) out.push('عدد الأفرخ في الرزمة غير محدد');
  if (p.unit === 'kg' && (E.isEmpty(p.gsm) || E.isEmpty(p.widthCm) || E.isEmpty(p.heightCm))) out.push('الجرام والمقاس مطلوبان للتسعير بالكيلو');
  if (!E.effectivePaperPrice(p, today())) out.push('لا يوجد سعر ساري اليوم');
  return out;
}
function machineIssues(m) {
  const out = []; const pr = m.plateRule || {}, r = m.printRule || {};
  if (!pr.mode) out.push('قاعدة الزنكات غير معرّفة');
  if (!r.basis) out.push('قاعدة الطباعة غير معرّفة');
  else {
    if (r.basis.startsWith('tiered')) { if (!r.tierPriceType) out.push('نوع قيمة شرائح الطباعة غير محدد'); E.validateTiers(r.tiers, 'شرائح الطباعة').errors.forEach(e => out.push(e.message)); if (!(r.tiers || []).length) out.push('لا توجد شرائح طباعة'); }
    else if (E.isEmpty(r.rate)) out.push('سعر الطباعة غير محدد');
    if (r.basis.startsWith('per_1000') && !r.thousandRounding) out.push('طريقة حساب الألف غير محددة');
    if (E.isEmpty(r.backFactor)) out.push('معامل الظهر غير محدد: طباعة الوجهين غير ممكنة');
  }
  return out;
}
function finishingIssues(o) {
  const out = [];
  if (['fixed', 'perSheet', 'perUnit', 'perOperation'].every(k => E.isEmpty(o[k])) && !(o.tiers || []).length) out.push('لا يوجد أي بند تسعير');
  if ((o.tiers || []).length) E.validateTiers(o.tiers, 'الشرائح').errors.forEach(e => out.push(e.message));
  return out;
}
function tableIssues(t) {
  const out = [];
  if (!(t.entries || []).length) out.push('الجدول فارغ');
  if (!t.priceType || !t.valueType) out.push('نوع السعر أو نوع القيمة غير محدد');
  const seen = new Set();
  (t.entries || []).forEach(e => { const k = E.norm(e.qty) + '|' + String(e.variant || '').trim(); if (seen.has(k)) out.push(`سطر مكرر للكمية ${E.norm(e.qty)}`); seen.add(k); });
  return out;
}
function productIssues(p) {
  const out = [];
  if (!E.STRATEGIES[p.strategy]) { out.push('نظام التسعير غير محدد'); return out; }
  const t = p.tableId ? S.tables[p.tableId] : null;
  if (p.strategy !== 'detailed') { if (!t) out.push('جدول الأسعار غير محدد أو محذوف'); else if (tableIssues(t).length) out.push(`جدول «${t.name}» يحتاج مراجعة`); }
  if (p.strategy === 'hybrid' && t && t.valueType === 'selling') out.push('النظام المختلط يحتاج جدولاً قيمه تكلفة وليس سعر بيع');
  const C = p.strategy === 'table' ? {} : (p.components || {});
  if (p.strategy === 'detailed' && !Object.values(C).some(Boolean) && !(p.extras || []).length) out.push('لا يوجد أي بند تكلفة مفعّل');
  const sellingTable = p.strategy === 'table' && t && t.valueType === 'selling';
  if (!sellingTable && E.isEmpty(p.multiplier)) out.push('معامل سعر البيع غير محدد');
  if (p.roundingPolicyId && !S.rounding[p.roundingPolicyId]) out.push('سياسة التقريب المرتبطة محذوفة');
  if ((C.plates || C.printing) && !Object.values(S.machines).some(m => m.active !== false && (!(p.allowedMachines || []).length || p.allowedMachines.includes(m.id)))) out.push('لا توجد ماكينة نشطة متاحة');
  if (C.paper && !Object.values(S.papers).some(x => x.active !== false)) out.push('لا يوجد ورق نشط');
  return out;
}
function allIssues() {
  const L = [];
  if (!String(S.settings.currency || '').trim()) L.push({ t: 'العملة غير محددة في الإعدادات', p: 'prefs' });
  Object.values(S.products).filter(p => p.active !== false).sort(byName).forEach(p => productIssues(p).forEach(i => L.push({ t: `المنتج «${p.name}»: ${i}`, p: 'products' })));
  Object.values(S.papers).filter(p => p.active !== false).sort(byName).forEach(p => paperIssues(p).forEach(i => L.push({ t: `الورق «${p.name}»: ${i}`, p: 'papers' })));
  Object.values(S.machines).filter(p => p.active !== false).sort(byName).forEach(p => machineIssues(p).forEach(i => L.push({ t: `الماكينة «${p.name}»: ${i}`, p: 'machines' })));
  Object.values(S.finishing).filter(p => p.active !== false).sort(byName).forEach(p => finishingIssues(p).forEach(i => L.push({ t: `التشطيب «${p.name}»: ${i}`, p: 'finishing' })));
  Object.values(S.tables).sort(byName).forEach(p => tableIssues(p).forEach(i => L.push({ t: `الجدول «${p.name}»: ${i}`, p: 'tables' })));
  Object.values(S.rounding).sort(byName).forEach(p => E.validateRounding(p).errors.forEach(e => L.push({ t: e.message, p: 'rounding' })));
  return L;
}

/* ====== الخيارات ====== */
const SEL = [['', '— اختر —']];
const UNIT_OPTS = [...SEL, ['sheet', 'فرخ'], ['ream', 'رزمة'], ['kg', 'كيلوجرام']];
const STRAT_OPTS = [...SEL, ['detailed', 'تفصيلي حسب التكلفة'], ['table', 'جدول أسعار'], ['hybrid', 'مختلط (جدول + تكاليف منفصلة)']];
const PLATE_OPTS = [['', '— غير معرّفة —'], ...Object.entries(E.PLATE_MODES)];
const BASIS_OPTS = [['', '— غير معرّفة —'], ...Object.entries(E.PRINT_BASES)];
const THOUSAND_OPTS = [...SEL, ['ceil', 'أي جزء من الألف يُحسب ألفاً كاملاً'], ['exact', 'بالنسبة الفعلية (1500 فرخ = 1.5 ألف)']];
const TIERTYPE_OPTS = [...SEL, ['rate', 'سعر لكل فرخ أو وحدة'], ['flat', 'مبلغ ثابت للشريحة كلها']];
const REPEAT_OPTS = [['variable', 'الرسم الثابت مرة واحدة، والبنود المتغيرة × عدد المرات'], ['all', 'كل البنود × عدد المرات'], ['none', 'العملية لا تتكرر']];
const TIERBASIS_OPTS = [['', 'بدون شرائح'], ['sheets', 'حسب عدد الأفرخ'], ['units', 'حسب الكمية']];
const EXTRA_BASIS = [['fixed', 'مبلغ ثابت للطلب'], ['per_unit', 'لكل وحدة'], ['per_sheet', 'لكل فرخ طباعة']];
const PRICE_TYPE = [...SEL, ['total', 'سعر إجمالي للكمية'], ['per_unit', 'سعر للوحدة الواحدة']];
const VALUE_TYPE = [...SEL, ['cost', 'تكلفة (يُطبق عليها معامل البيع)'], ['selling', 'سعر بيع نهائي (جدول فقط)']];
const ROUND_OPTS = Object.entries(E.ROUND_MODES);
const DIR_OPTS = [['up', 'لأعلى'], ['nearest', 'لأقرب']];
const TIER_COLS = [{ k: 'from', l: 'من', t: 'num' }, { k: 'to', l: 'إلى (فارغ = فأكثر)', t: 'num' }, { k: 'value', l: 'القيمة', t: 'num' }];
const listOpts = (coll, filter) => () => Object.values(S[coll]).filter(filter || (() => true)).sort(byName).map(o => [o.id, o.name + (o.active === false ? ' (موقوف)' : '')]);

/* ====== النماذج ====== */
const FORMS = {
  papers: isNew => [
    { title: 'بيانات الورق', fields: [
      { k: 'name', l: 'اسم الورق', req: 1, ph: 'الاسم كما تستخدمه في المطبعة' },
      { k: 'grade', l: 'النوع أو الدرجة' },
      { k: 'gsm', l: 'الجرام (جم/م²)', t: 'num' },
      { k: 'widthCm', l: 'عرض الفرخ (سم)', t: 'num' }, { k: 'heightCm', l: 'طول الفرخ (سم)', t: 'num' },
      { k: 'unit', l: 'وحدة السعر', t: 'select', opts: UNIT_OPTS, req: 1 },
      { k: 'sheetsPerUnit', l: 'عدد الأفرخ في الرزمة', t: 'int', req: 1, show: v => v.unit === 'ream', hint: 'يُستخدم لتحويل سعر الرزمة إلى سعر الفرخ' },
      { k: 'n_kg', t: 'note', html: 'سعر الكيلو يُحوّل إلى سعر الفرخ: وزن الفرخ (كجم) = الجرام × العرض × الطول ÷ 10,000,000. لذلك الجرام والمقاس مطلوبان.', show: v => v.unit === 'kg' },
      { k: 'supplier', l: 'المورد' },
      { k: 'active', l: 'نشط ويظهر في الحاسبة', t: 'check' },
      { k: 'notes', l: 'ملاحظات', t: 'textarea' }] },
    isNew && { title: 'السعر الأول (اختياري)', hint: 'يمكنك إضافة الأسعار لاحقاً. كل سعر له تاريخ سريان، والأسعار القديمة تبقى محفوظة.', fields: [
      { k: '_price', l: 'السعر لكل وحدة', t: 'num' }, { k: '_from', l: 'ساري من', t: 'date' }] },
  ],
  machines: () => [
    { title: 'بيانات الماكينة', fields: [
      { k: 'name', l: 'اسم الماكينة', req: 1 }, { k: 'method', l: 'طريقة الطباعة', ph: 'مثل: أوفست، ديجيتال' },
      { k: 'maxSheet', l: 'أقصى مقاس فرخ' }, { k: 'active', l: 'نشطة وتظهر في الحاسبة', t: 'check' }, { k: 'notes', l: 'ملاحظات', t: 'textarea' }] },
    { title: 'قاعدة الزنكات', hint: 'تُستخدم فقط مع المنتجات المفعّل فيها بند الزنكات.', fields: [
      { k: 'plateRule.mode', l: 'طريقة حساب عدد الزنكات', t: 'select', opts: PLATE_OPTS },
      { k: 'plateRule.fixedCount', l: 'عدد الزنكات الثابت', t: 'int', req: 1, show: v => getP(v, 'plateRule.mode') === 'fixed' },
      { k: 'plateRule.perPlate', l: 'سعر الزنك الواحد', t: 'num', req: 1, show: v => ['per_color_per_side', 'per_color', 'fixed'].includes(getP(v, 'plateRule.mode')) },
      { k: 'plateRule.setup', l: 'رسوم تجهيز ثابتة لكل طلب', t: 'num', show: v => ['per_color_per_side', 'per_color', 'fixed'].includes(getP(v, 'plateRule.mode')), hint: 'اتركها فارغة إن لم توجد' }] },
    { title: 'قاعدة الطباعة', hint: 'كل رقم هنا تحدده أنت؛ البند الفارغ لا يُحسب، والبند المطلوب الفارغ يمنع الحساب برسالة واضحة.', fields: [
      { k: 'printRule.basis', l: 'أساس التسعير', t: 'select', opts: BASIS_OPTS },
      { k: 'printRule.rate', l: 'السعر', t: 'num', req: 1, show: v => { const b = getP(v, 'printRule.basis'); return b && !b.startsWith('tiered'); } },
      { k: 'printRule.thousandRounding', l: 'حساب الألف', t: 'select', opts: THOUSAND_OPTS, req: 1, show: v => String(getP(v, 'printRule.basis') || '').startsWith('per_1000') },
      { k: 'printRule.tierPriceType', l: 'قيمة الشريحة', t: 'select', opts: TIERTYPE_OPTS, req: 1, show: v => String(getP(v, 'printRule.basis') || '').startsWith('tiered') },
      { k: 'printRule.tiers', l: 'الشرائح', t: 'rows', cols: TIER_COLS, add: 'إضافة شريحة', show: v => String(getP(v, 'printRule.basis') || '').startsWith('tiered'), hint: 'الكمية كلها تُسعّر بقيمة الشريحة التي تقع فيها. الحدود شاملة، ولا يُسمح بالتداخل.' },
      { k: 'printRule.perColor', l: 'السعر يُضرب في عدد الألوان', t: 'check', show: v => !!getP(v, 'printRule.basis') },
      { k: 'printRule.backFactor', l: 'معامل طباعة الظهر', t: 'num', show: v => !!getP(v, 'printRule.basis'), hint: 'تكلفة الظهر = تكلفة الوجه × المعامل. 1 = نفس التكلفة. فارغ = لا يمكن تسعير الوجهين.' },
      { k: 'printRule.setup', l: 'رسوم تجهيز لكل طلب', t: 'num', show: v => !!getP(v, 'printRule.basis') },
      { k: 'printRule.minCharge', l: 'الحد الأدنى لإجمالي الطباعة', t: 'num', show: v => !!getP(v, 'printRule.basis'), hint: 'يُقارن بإجمالي الطباعة بعد التجهيز والرسوم الإضافية' },
      { k: 'printRule.extras', l: 'رسوم إضافية ثابتة لكل طلب', t: 'rows', cols: [{ k: 'name', l: 'الاسم' }, { k: 'amount', l: 'المبلغ', t: 'num' }], add: 'إضافة رسم', show: v => !!getP(v, 'printRule.basis') }] },
  ],
  finishing: () => [
    { title: 'العملية', fields: [
      { k: 'name', l: 'اسم العملية', req: 1, ph: 'مثل: قص، سلوفان، تكسير' }, { k: 'method', l: 'الماكينة أو الطريقة' },
      { k: 'active', l: 'نشطة', t: 'check' }, { k: 'notes', l: 'ملاحظات', t: 'textarea' }] },
    { title: 'بنود التسعير', hint: 'املأ البنود التي تنطبق فقط. الرسم الثابت يُحسب مرة واحدة للطلب، والبنود الأخرى حسب الأفرخ أو الكمية.', fields: [
      { k: 'fixed', l: 'رسم ثابت لكل طلب', t: 'num' }, { k: 'perSheet', l: 'لكل فرخ', t: 'num' },
      { k: 'perUnit', l: 'لكل وحدة منتجة', t: 'num' }, { k: 'perOperation', l: 'لكل مرة تشغيل', t: 'num' },
      { k: 'minCharge', l: 'الحد الأدنى للعملية', t: 'num' },
      { k: 'repeatMode', l: 'تأثير عدد مرات التكرار', t: 'select', opts: REPEAT_OPTS, wide: 1 }] },
    { title: 'شرائح الكمية (اختياري)', fields: [
      { k: 'tierBasis', l: 'أساس الشرائح', t: 'select', opts: TIERBASIS_OPTS },
      { k: 'tierPriceType', l: 'قيمة الشريحة', t: 'select', opts: TIERTYPE_OPTS, req: 1, show: v => !!v.tierBasis },
      { k: 'tiers', l: 'الشرائح', t: 'rows', cols: TIER_COLS, add: 'إضافة شريحة', show: v => !!v.tierBasis, hint: 'تُضاف قيمة الشريحة إلى البنود الأخرى أعلاه.' }] },
  ],
  products: () => {
    const comp = v => v.strategy && v.strategy !== 'table';
    const C = v => v.components || {};
    return [
      { title: 'بيانات المنتج', fields: [
        { k: 'name', l: 'اسم المنتج بالعربية', req: 1 }, { k: 'nameEn', l: 'الاسم بالإنجليزية' },
        { k: 'code', l: 'الكود الداخلي' }, { k: 'category', l: 'التصنيف' },
        { k: 'unitLabel', l: 'وحدة البيع', req: 1, ph: 'مثل: قطعة، دفتر، علبة' }, { k: 'active', l: 'نشط ويظهر في الحاسبة', t: 'check' },
        { k: 'description', l: 'الوصف', t: 'textarea' }] },
      { title: 'نظام التسعير', fields: [
        { k: 'strategy', l: 'نظام التسعير', t: 'select', opts: STRAT_OPTS, req: 1 },
        { k: 'tableId', l: 'جدول الأسعار', t: 'select', opts: () => [...SEL, ...listOpts('tables')()], req: 1, show: v => v.strategy === 'table' || v.strategy === 'hybrid' },
        { k: 'n_h', t: 'note', html: 'في النظام المختلط: فعّل فقط البنود <b>غير المشمولة</b> في سعر الجدول، حتى لا تُحسب التكلفة مرتين.', show: v => v.strategy === 'hybrid' },
        { k: 'components.paper', l: 'الورق', t: 'check', show: comp }, { k: 'components.plates', l: 'الزنكات', t: 'check', show: comp },
        { k: 'components.printing', l: 'الطباعة', t: 'check', show: comp }, { k: 'components.finishing', l: 'التشطيب', t: 'check', show: comp }] },
      { title: 'الماكينات والتشطيبات المسموحة', show: v => comp(v) && (C(v).plates || C(v).printing || C(v).finishing), fields: [
        { k: 'allowedMachines', l: 'الماكينات المسموحة', t: 'checks', opts: listOpts('machines'), show: v => C(v).plates || C(v).printing, hint: 'بدون تحديد = كل الماكينات النشطة', emptyText: 'لم تُضف ماكينات بعد.' },
        { k: 'allowedFinishing', l: 'التشطيبات المتاحة', t: 'checks', opts: listOpts('finishing'), show: v => C(v).finishing, hint: 'بدون تحديد = كل التشطيبات النشطة', emptyText: 'لم تُضف تشطيبات بعد.' },
        { k: 'requiredFinishing', l: 'تشطيبات إلزامية', t: 'checks', opts: listOpts('finishing'), show: v => C(v).finishing, hint: 'تُضاف دائماً في الحاسبة ولا يمكن إلغاؤها' }] },
      { title: 'تكاليف أخرى', show: comp, fields: [
        { k: 'extras', l: 'بنود تكلفة إضافية لهذا المنتج', t: 'rows', cols: [{ k: 'name', l: 'البند' }, { k: 'basis', l: 'الأساس', t: 'select', opts: EXTRA_BASIS }, { k: 'amount', l: 'القيمة', t: 'num' }], add: 'إضافة بند' }] },
      { title: 'سعر البيع', fields: [
        { k: 'multiplier', l: 'معامل سعر البيع', t: 'num', hint: 'السعر المقترح = التكلفة × المعامل. مثلاً 1.25 تعني 25٪ زيادة على التكلفة (وهذا ليس هامش الربح من سعر البيع).' },
        { k: 'roundingPolicyId', l: 'سياسة التقريب', t: 'select', opts: () => [['', 'بدون تقريب'], ...listOpts('rounding')()] },
        { k: 'minPrice', l: 'أقل سعر بيع للطلب', t: 'num', hint: 'اختياري. إذا كان المقترح أقل منه يُرفع إليه مع تنبيه' },
        { k: 'notes', l: 'ملاحظات إدارية', t: 'textarea' }] },
    ];
  },
  tables: () => [
    { title: 'الجدول', fields: [
      { k: 'name', l: 'اسم الجدول', req: 1 }, { k: 'priceType', l: 'نوع السعر', t: 'select', opts: PRICE_TYPE, req: 1 },
      { k: 'valueType', l: 'معنى القيمة', t: 'select', opts: VALUE_TYPE, req: 1 }, { k: 'notes', l: 'ملاحظات', t: 'textarea' }] },
    { title: 'البنود', hint: 'المطابقة تامة: الكمية والمتغير يجب أن يطابقا سطراً واحداً. لا يوجد تقدير أو استكمال بين الكميات. اترك «المتغير» فارغاً إن لم يكن للمنتج اختيارات.', fields: [
      { k: 'entries', l: 'الأسعار', t: 'rows', cols: [{ k: 'qty', l: 'الكمية', t: 'int' }, { k: 'variant', l: 'المتغير (مثل المقاس أو الخامة)' }, { k: 'price', l: 'السعر', t: 'num' }], add: 'إضافة سطر' }] },
  ],
  rounding: () => [
    { title: 'السياسة', fields: [
      { k: 'name', l: 'اسم السياسة', req: 1 }, { k: 'mode', l: 'طريقة التقريب', t: 'select', opts: ROUND_OPTS, req: 1 },
      { k: 'increment', l: 'مقدار التقريب', t: 'num', req: 1, show: v => /increment/.test(v.mode || ''), hint: 'مثلاً 5 يعني التقريب لمضاعفات الخمسة' },
      { k: 'bands', l: 'شرائح التقريب', t: 'rows', show: v => v.mode === 'bands', cols: [{ k: 'upTo', l: 'إذا كان السعر حتى (فارغ = ما فوق ذلك)', t: 'num' }, { k: 'increment', l: 'قرّب لمضاعف', t: 'num' }, { k: 'direction', l: 'الاتجاه', t: 'select', opts: DIR_OPTS }], add: 'إضافة شريحة', hint: 'الحدود تصاعدية، والشريحة المفتوحة أخيراً.' }] },
  ],
};
const DEFAULTS = {
  papers: { active: true, unit: '' }, machines: { active: true, plateRule: {}, printRule: {} },
  finishing: { active: true, repeatMode: 'variable' }, products: { active: true, components: {} }, tables: { entries: [] }, rounding: { mode: 'none' },
};
const TITLES = { papers: 'الورق', machines: 'الماكينة', finishing: 'عملية التشطيب', products: 'المنتج', tables: 'جدول الأسعار', rounding: 'سياسة التقريب' };

function validateEntity(c, v, id) {
  const { errs, n, req, tiers } = V();
  req(v.name, 'الاسم');
  if (v.name && !uniqueName(c, v.name, id)) errs.push('يوجد عنصر آخر بنفس الاسم');
  if (c === 'papers') {
    if (!v.unit) errs.push('وحدة السعر: مطلوبة');
    n(v.gsm, 'الجرام', { pos: 1, req: v.unit === 'kg' }); n(v.widthCm, 'العرض', { pos: 1, req: v.unit === 'kg' }); n(v.heightCm, 'الطول', { pos: 1, req: v.unit === 'kg' });
    if (v.unit === 'ream') n(v.sheetsPerUnit, 'عدد الأفرخ في الرزمة', { req: 1, int: 1, pos: 1 });
    if (!E.isEmpty(v._price)) { n(v._price, 'السعر', { pos: 1 }); if (!v._from) errs.push('تاريخ سريان السعر: مطلوب'); }
  }
  if (c === 'machines') {
    const pr = v.plateRule || {}, r = v.printRule || {};
    if (pr.mode && pr.mode !== 'none') { n(pr.perPlate, 'سعر الزنك', { req: 1 }); n(pr.setup, 'تجهيز الزنكات'); }
    if (pr.mode === 'fixed') n(pr.fixedCount, 'عدد الزنكات الثابت', { req: 1, int: 1, pos: 1 });
    if (r.basis) {
      if (r.basis.startsWith('tiered')) { if (!r.tierPriceType) errs.push('قيمة الشريحة: مطلوبة'); if (!(r.tiers || []).length) errs.push('أضف شريحة واحدة على الأقل'); tiers(r.tiers, 'شرائح الطباعة'); }
      else n(r.rate, 'سعر الطباعة', { req: 1 });
      if (r.basis.startsWith('per_1000') && !r.thousandRounding) errs.push('حساب الألف: مطلوب');
      n(r.backFactor, 'معامل الظهر'); n(r.setup, 'تجهيز الطباعة'); n(r.minCharge, 'الحد الأدنى');
      (r.extras || []).forEach((x, i) => { req(x.name, `اسم الرسم ${i + 1}`); n(x.amount, `مبلغ الرسم ${i + 1}`, { req: 1 }); });
    }
  }
  if (c === 'finishing') {
    ['fixed', 'perSheet', 'perUnit', 'perOperation', 'minCharge'].forEach(k => n(v[k], { fixed: 'الرسم الثابت', perSheet: 'لكل فرخ', perUnit: 'لكل وحدة', perOperation: 'لكل مرة', minCharge: 'الحد الأدنى' }[k]));
    if (v.tierBasis) { if (!v.tierPriceType) errs.push('قيمة الشريحة: مطلوبة'); if (!(v.tiers || []).length) errs.push('أضف شريحة واحدة على الأقل'); tiers(v.tiers, 'الشرائح'); }
    else v.tiers = [];
    if (['fixed', 'perSheet', 'perUnit', 'perOperation'].every(k => E.isEmpty(v[k])) && !v.tierBasis) errs.push('عرّف بند تسعير واحداً على الأقل');
  }
  if (c === 'products') {
    req(v.unitLabel, 'وحدة البيع');
    if (!v.strategy) errs.push('نظام التسعير: مطلوب');
    if (v.strategy !== 'detailed' && v.strategy && !v.tableId) errs.push('جدول الأسعار: مطلوب لهذا النظام');
    const t = v.tableId ? S.tables[v.tableId] : null;
    if (v.strategy === 'hybrid' && t && t.valueType === 'selling') errs.push('النظام المختلط يحتاج جدولاً قيمه تكلفة');
    if (v.strategy === 'detailed' && !Object.values(v.components || {}).some(Boolean) && !(v.extras || []).length) errs.push('فعّل بند تكلفة واحداً على الأقل');
    n(v.multiplier, 'معامل البيع', { pos: 1 }); n(v.minPrice, 'أقل سعر بيع');
    (v.extras || []).forEach((x, i) => { req(x.name, `اسم البند ${i + 1}`); n(x.amount, `قيمة البند ${i + 1}`, { req: 1 }); });
    if (v.strategy === 'table') { v.components = {}; v.extras = []; }
    const fin = (v.components || {}).finishing;
    if (!fin) { v.allowedFinishing = []; v.requiredFinishing = []; }
    if ((v.requiredFinishing || []).length && (v.allowedFinishing || []).length) v.requiredFinishing.forEach(id => { if (!v.allowedFinishing.includes(id)) v.allowedFinishing.push(id); });
  }
  if (c === 'tables') {
    if (!v.priceType) errs.push('نوع السعر: مطلوب'); if (!v.valueType) errs.push('معنى القيمة: مطلوب');
    const seen = new Set();
    (v.entries || []).forEach((e, i) => {
      n(e.qty, `السطر ${i + 1}: الكمية`, { req: 1, int: 1, pos: 1 }); n(e.price, `السطر ${i + 1}: السعر`, { req: 1 });
      const k = E.norm(e.qty) + '|' + String(e.variant || '').trim(); if (seen.has(k)) errs.push(`السطر ${i + 1}: مكرر لنفس الكمية والمتغير`); seen.add(k);
    });
  }
  if (c === 'rounding') { if (v.mode !== 'bands') v.bands = []; E.validateRounding(v).errors.forEach(e => errs.push(e.message)); }
  return errs;
}
function openEdit(c, id, withCat) {
  const isNew = !id;
  const vals = isNew ? clone(DEFAULTS[c]) : clone(S[c][id]);
  const sections = FORMS[c](isNew);
  let extra = '';
  if (c === 'rounding') extra = `<div class="sec"><h3>تجربة السياسة</h3><div class="grid2"><div class="fld"><label for="rtest">سعر قبل التقريب</label><input id="rtest" class="numin" inputmode="decimal" value="1234.56"></div><div class="fld"><label>النتيجة</label><div id="rtestOut" style="padding-top:6px"></div></div></div></div>`;
  editDialog({
    title: (isNew ? 'إضافة ' : 'تعديل ') + TITLES[c], sections, vals, extra,
    intro: (c === 'papers' && isNew ? catBoxHTML(withCat) : '') + (!isNew && vals.sample ? `<div class="banner warn" style="margin-bottom:14px">هذا عنصر تجريبي وليس سعراً معتمداً.</div>` : ''),
    onLive: c === 'rounding' ? v => { const o = $('#rtestOut'); if (!o) return; const r = E.applyRounding({ ...v, name: v.name || 'هذه السياسة' }, $('#rtest').value); o.innerHTML = r.errors.length ? `<span class="err-t">${esc(r.errors[0].message)}</span>` : `<b>${N(r.value)}</b> <span class="muted small">${esc(r.text)}</span>`; } : null,
    onSave: async v => {
      const errs = validateEntity(c, v, id); if (errs.length) return errs;
      const nid = id || uid();
      const prev = id ? S[c][id] : {};
      const data = { ...prev, ...v };
      if (c === 'papers') {
        data.prices = clone(prev.prices || []);
        if (isNew && !E.isEmpty(v._price)) data.prices.push({ price: E.norm(v._price), effectiveFrom: v._from, reason: 'السعر الأول', createdAt: nowISO(), by: S.me || null });
        delete data._price; delete data._from;
      }
      await saveEntity(c, nid, data, data.name);
      toast(isNew ? 'تمت الإضافة' : 'تم حفظ التعديلات');
      return [];
    },
  });
}

function addPriceDialog(id) {
  const p = S.papers[id];
  const hist = [...(p.prices || [])].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || String(b.createdAt).localeCompare(String(a.createdAt)));
  const cur = E.effectivePaperPrice(p, today());
  const extra = `<div class="sec"><h3>سجل الأسعار</h3><p>الأسعار المسجلة لا تُعدّل ولا تُحذف حتى تبقى الحسابات القديمة قابلة للمراجعة.</p>${hist.length ? `<div class="rows-wrap"><table class="rows"><thead><tr><th>ساري من</th><th>السعر لكل ${esc(E.UNIT_LABEL[p.unit] || 'وحدة')}</th><th>السبب</th><th>أُدخل في</th></tr></thead><tbody>${hist.map(h => `<tr><td>${raw(h.effectiveFrom)}${h === cur ? ' ' + chip('الحالي', 'acc') : ''}</td><td>${money(h.price)}</td><td>${esc(h.reason || '')}</td><td class="muted small">${dt(h.createdAt)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">لا توجد أسعار بعد.</p>'}</div>`;
  editDialog({
    title: `سعر جديد: ${p.name}`, extra,
    sections: [{ fields: [
      { k: 'price', l: `السعر لكل ${E.UNIT_LABEL[p.unit] || 'وحدة'}`, t: 'num', req: 1 },
      { k: 'effectiveFrom', l: 'ساري من', t: 'date', req: 1, hint: 'يمكن أن يكون تاريخاً مستقبلياً' },
      { k: 'reason', l: 'سبب التغيير', req: 1, wide: 1 }] }],
    vals: { effectiveFrom: today() },
    onSave: async v => {
      const { errs, n, req } = V(); n(v.price, 'السعر', { req: 1, pos: 1 }); req(v.effectiveFrom, 'تاريخ السريان'); req(v.reason, 'السبب');
      if (!E.UNIT_LABEL[p.unit]) errs.push('حدّد وحدة السعر للورق أولاً');
      if (errs.length) return errs;
      const fresh = clone(S.papers[id]);
      fresh.prices = [...(fresh.prices || []), { price: E.norm(v.price), effectiveFrom: v.effectiveFrom, reason: v.reason, createdAt: nowISO(), by: S.me || null }];
      await saveEntity('papers', id, fresh, `${p.name}: سعر جديد`, v.reason);
      toast('تمت إضافة السعر'); return [];
    },
  });
}

async function delEntity(c, id) {
  const o = S[c][id];
  const refs = [];
  if (c !== 'products') Object.values(S.products).forEach(p => {
    if ((c === 'machines' && (p.allowedMachines || []).includes(id)) || (c === 'finishing' && ((p.allowedFinishing || []).includes(id) || (p.requiredFinishing || []).includes(id))) || (c === 'tables' && p.tableId === id) || (c === 'rounding' && p.roundingPolicyId === id)) refs.push(p.name);
  });
  const msg = `حذف «${esc(o.name)}» نهائياً؟ عروض الأسعار المحفوظة لن تتأثر لأنها تحتفظ بنسخة من الإعدادات.` + (refs.length ? `<br><br><b class="warn-t">مستخدم في: ${refs.map(esc).join('، ')}.</b> هذه المنتجات ستظهر بها رسالة إعداد ناقص. الأفضل الإيقاف بدلاً من الحذف.` : '');
  if (!await confirmBox(msg, 'حذف')) return;
  try { await remove(c, id); await audit('delete', c, id, o.name, o, null); toast('تم الحذف'); } catch (e) { toast(dbErrMsg(e), 'err'); }
}
async function toggleEntity(c, id) {
  const o = clone(S[c][id]); o.active = o.active === false;
  try { await saveEntity(c, id, o, `${o.name}: ${o.active ? 'تفعيل' : 'إيقاف'}`); } catch (e) { toast(dbErrMsg(e), 'err'); }
}


/* ====== قائمة أنواع الورق (اختيارات فقط، لا تُضاف تلقائياً) ====== */
const CAT = (() => {
  const L = [];
  const g = (group, rows, o = {}) => rows.forEach(([w, ref]) => L.push({ group, name: `${o.prefix || group} ${w}${o.suffix || ''}`, gsm: String(w), ref: ref || '', unit: o.unit || '' }));
  const n = (group, rows) => rows.forEach(([name, ref, gsm, unit]) => L.push({ group, name, gsm: gsm || '', ref: ref || '', unit: unit || '' }));
  g('كوشيه سليم', [[90], [115], [130], [150], [170], [200], [250], [300]]);
  g('كوشيه جاير', [[115], [130], [150], [170], [200], [250], [300]]);
  g('شجره سليم', [[230], [250], [270], [300], [350]]);
  g('شجره جاير', [[230], [250], [270], [300], [350]]);
  g('طبع سليم', [[60], [70], [80], [100], [120]], { prefix: 'طبع سليم سرينا' });
  g('طبع سليم', [[58], [60], [70], [80], [100]], { suffix: ' (رزمة)', unit: 'ream' });
  g('طبع سليم', [[60], [70], [80], [100], [120]]);
  g('طبع جاير', [[60], [70], [80], [100]], { prefix: 'طبع جاير سرينا' });
  g('طبع جاير', [[58], [60], [70], [80], [100]], { suffix: ' (رزمة)', unit: 'ream' });
  g('طبع جاير', [[60], [70], [80], [100]]);
  n('دوبلكس الماني', [['دوبلكس كايرو 160/230', ''], ['دوبلكس SKY 160/230', ''], ['دوبلكس ايماك 250', '', '250'], ['دوبلكس ايماك 280/300/350', ''],
    ['دوبلكس الماني 145 جم', '', '145'], ['دوبلكس الماني 160 جم', '', '160'], ['دوبلكس الماني 180 جم', '', '180'], ['دوبلكس الماني 200/210 جم', ''],
    ['دوبلكس الماني 225/230 جم', ''], ['دوبلكس الماني 250 جم', '', '250'], ['دوبلكس الماني 300/350/400', ''], ['دوبلكس سعودي 300/350 جم', ''],
    ['اسباني لامع 115/180', ''], ['فايك الماني مط 350 جم', '', '350'], ['اماراتي 270/300 جم', ''], ['دوبلكس الماني ظهر كرافت', '']]);
  n('دوبلكس تريبلكس', [['تريبلكس', '']]);
  n('دوبلكس المتحدة + هندي', [['دوبلكس المتحدة/هندي 210 جم', '', '210'], ['دوبلكس المتحدة/هندي 220 جم', '', '220'], ['دوبلكس المتحدة/هندي 250 جم', '', '250'],
    ['دوبلكس المتحدة/هندي 280 جم', '', '280'], ['دوبلكس المتحدة/هندي 300/350/400', ''], ['دوبلكس صيني 250 جم', '', '250']]);
  n('فنلندي صب', [['فنلندي اوتزو', ''], ['فنلندي ظهر كرافت', ''], ['فنلندي صب mm', ''], ['فنلندي مط 180 جم', '', '180'], ['كرافت ابيض', ''], ['كرافت بني', '']]);
  n('فلوت', [['تست اجريما نيوم/سيتي (بكر)', ''], ['فلوت عادي', ''], ['فلوت فاخر نيوم/سيتي', '']]);
  n('ورق تصوير A4 و A3', [['A4 باكو 70', '', '70'], ['A4 باكو 80', '', '80'], ['A3 باكو 60', '', '60'], ['A3 باكو 70', '', '70'], ['A3 باكو 80', '', '80']]);
  n('ظرف', [['ظرف عادي', ''], ['ظرف ذاتي', ''], ['ظرف ذاتي A4', '']]);
  n('برستول ملون', [['برستول ملون 130', '', '130'], ['برستول 160', '', '160'], ['برستول 220', '', '220']]);
  n('كرتون', [['كرتون الامل', '']]);
  n('زبده', [['زبده بواكي اسباني', ''], ['زبده الدونيمي', '']]);
  n('متنوع', [['جرنال', '']]);
  n('مانيلا', [['السلام سليم 140 بواكي', '', '140'], ['السلام جاير 140 بواكي', '', '140'], ['مانيلا السلام 180', '', '180'], ['مانيلا السلام 250', '', '250'],
    ['مانيلا 300/350', ''], ['مانيلا فرست (بكر)', ''], ['مانيلا فرست (مقصوص)', ''], ['مانيلا الشمس (بكر)', ''], ['مانيلا الشمس (مقصوص)', ''],
    ['مانيلا السلام (بكر)', ''], ['مانيلا السلام (مقصوص)', ''], ['مانيلا النور (بكر)', ''], ['مانيلا النور (مقصوص)', ''],
    ['مانيلا كارته (بكر)', ''], ['مانيلا كارته (مقصوص)', ''], ['مانيلا كربونه (بكر)', ''], ['مانيلا كربونه (مقصوص)', '']]);
  n('استيكر', [['استيكر جاك ابيض', ''], ['استيكر جاك اصفر', ''], ['استيكر YG', ''], ['استيكر PIX اصفر', ''], ['استيكر JOE / T.C', ''],
    ['استيكر بلاستيك شفاف/ابيض', ''], ['استيكر بلاستيك ايطالي', '']]);
  n('مكربن', [['مكربن اول', ''], ['مكربن وسط', ''], ['مكربن اخير', ''], ['مكربن اول (رزمة)', '', '', 'ream'], ['مكربن وسط (رزمة)', '', '', 'ream'], ['مكربن اخير (رزمة)', '', '', 'ream']]);
  return L;
})();
const arn = s => E.norm(String(s || '')).toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
function catListHTML(q) {
  const words = arn(String(q || '').replace(/\s+/g, ' ').split(' ').join('\u0001')).split('\u0001').filter(Boolean);
  const hits = CAT.map((c, i) => ({ ...c, i })).filter(c => { const h = arn(c.name + ' ' + c.group).replace(/\s/g, ''); return words.every(w => h.includes(w)); });
  if (!hits.length) return '<p class="muted small" style="padding:10px 12px;margin:0">لا توجد نتائج. اكتب بيانات الورق يدوياً بالأسفل كنوع خاص بك.</p>';
  let last = '';
  return hits.map(c => { const grp = c.group !== last ? `<div class="cat-g">${esc(c.group)}</div>` : ''; last = c.group;
    const exists = !uniqueName('papers', c.name, null);
    return `${grp}<button type="button" class="cat-it" data-act="catPick" data-i="${c.i}"><span>${esc(c.name)}${exists ? ' ' + chip('مضاف', 'ok') : ''}</span></button>`; }).join('');
}
function catBoxHTML(open) {
  return `<details class="more-opt" ${open ? 'open' : ''} style="margin-bottom:16px"><summary>اختيار من قائمة أنواع الورق (اختياري)</summary>
    <input type="search" id="catQ" placeholder="ابحث: كوشيه 150، مانيلا، دوبلكس…" aria-label="بحث في قائمة أنواع الورق" autocomplete="off">
    <div class="cat-list" id="catList" role="listbox" aria-label="أنواع الورق">${catListHTML('')}</div>
    <p class="small muted" style="margin:8px 0 0">القائمة تحتوي أسماء وأجرمة الورق فقط بدون أي أسعار. الاختيار يملأ البيانات بالأسفل ويمكنك تعديلها، ولا يُحفظ شيء إلا بعد «حفظ». لنوع خاص بك اترك القائمة واكتب البيانات مباشرة.</p>
    <div id="catHint"></div></details>`;
}
function catPick(i) {
  const c = CAT[i]; const d = $('#dlg'); if (!c || !d) return;
  const set = (id, v) => { const el = d.querySelector('#' + id); if (el) el.value = v; };
  set('f-name', c.name); set('f-grade', c.group); set('f-gsm', c.gsm);
  if (c.unit) set('f-unit', c.unit);
  applyShow();
  $$('.cat-it', d).forEach(b => b.classList.toggle('on', b.dataset.i === String(i)));
  const dup = !uniqueName('papers', c.name, null);
  $('#catHint').innerHTML = `<div class="note" style="margin-top:10px">تم ملء الاسم والنوع${c.gsm ? ' والجرام' : ''}${c.unit ? ' ووحدة السعر (رزمة)' : ''}. ${c.unit === 'ream' ? 'أدخل عدد الأفرخ في الرزمة. ' : 'اختر «وحدة السعر» لأن اللستة لا تذكرها. '}<br>أدخل السعر وتاريخ سريانه بنفسك.${dup ? '<br><b class="warn-t">يوجد ورق بنفس الاسم بالفعل؛ غيّر الاسم أو عدّل الموجود.</b>' : ''}</div>`;
}

/* ====== الصفحات ====== */
const PAGES = {};
PAGES.home = {
  render() {
    const P = Object.values(S.products), Pa = Object.values(S.papers), M = Object.values(S.machines), F = Object.values(S.finishing), T = Object.values(S.tables), R = Object.values(S.rounding), Qs = Object.values(S.quotes);
    const issues = allIssues();
    const steps = [
      ['prefs', 'أدخل بيانات المطبعة والعملة', 'الاسم والعملة من الإعدادات', !!String(S.settings.currency || '').trim() && !!String(S.settings.orgName || '').trim()],
      ['rounding', 'أضف سياسة تقريب (اختياري)', 'كيف يُقرّب سعر البيع النهائي', R.length > 0],
      ['papers', 'أضف أنواع الورق وأسعارها', 'كل سعر بتاريخ سريان', Pa.some(p => E.effectivePaperPrice(p, today()))],
      ['machines', 'أضف الماكينات وقواعد الزنكات والطباعة', 'سعر الزنك، أساس الطباعة، معامل الظهر', M.length > 0],
      ['finishing', 'أضف عمليات التشطيب', 'قص، سلوفان، تكسير، تجليد…', F.length > 0],
      ['tables', 'أضف جداول الأسعار (اختياري)', 'للمنتجات التي تُسعّر من جدول', T.length > 0],
      ['products', 'أضف المنتجات واربطها بنظام التسعير', 'هنا يتحدد ما يُحسب لكل منتج', P.length > 0],
      ['calc', 'احسب أول عرض سعر', 'واحفظه بلقطة كاملة من الإعدادات', Qs.length > 0],
      ['home', 'راجع المسائل المعلقة', 'لا مسائل تمنع التسعير', P.length > 0 && issues.length === 0],
    ];
    const recent = Qs.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 6);
    const hasSample = COLLS.some(c => Object.values(S[c]).some(o => o.sample));
    const opPanel = (() => {
      const nD = Qs.filter(q => q.status === 'draft').length, nA = Qs.filter(q => q.status === 'approved').length, row = (l, v) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid var(--line-2)"><span class="muted">${l}</span><span>${v}</span></div>`;
      let h = row('عروض مسودة / معتمدة', `<span class="num">${nD}</span> / <span class="num">${nA}</span>`);
      const today0 = dateOnly(nowISO()), expired = Qs.filter(q => q.status === 'draft' && validUntil(q) && validUntil(q) < today0);
      if (expired.length) h += row('مسودات انتهت صلاحيتها', `<b class="warn-t num">${expired.length}</b> ` + expired.slice(0, 5).map(q => `<button class="btn sm ghost" data-act="openQuote" data-id="${q.id}"><span class="num">${esc(q.number)}</span></button>`).join(' '));
      if (isPortable()) { h += row('آخر نسخة احتياطية', PDB.meta && PDB.meta.lastBackupAt ? esc(dt(PDB.meta.lastBackupAt)) : 'لم تُؤخذ نسخة احتياطية بعد'); h += row('حالة الحفظ', PDB.saveErr ? `<b class="warn-t">فشل الحفظ: ${esc(PDB.saveErr)}</b>` : PDB.dirty ? 'تغييرات لم تُحفظ بعد' : 'كل التغييرات محفوظة'); }
      const cnt = {}; Qs.forEach(q => qLines(q).forEach(l => { if (l && l.productName) cnt[l.productName] = (cnt[l.productName] || 0) + 1; }));
      const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 3); if (top.length) h += row('الأكثر تسعيراً', top.map(([n, c]) => `${esc(n)} <span class="num">×${c}</span>`).join('، '));
      if (canCost()) {
        const lowP = E.parse(S.settings.lowMarginPct), T = Qs.map(q => ({ q, t: qTotals(q) })).filter(x => x.t.costKnown && x.t.profit !== undefined);
        const below = T.filter(x => new E.D(x.t.profit).lt(0)), low = lowP.state === 'ok' ? T.filter(x => !new E.D(x.t.profit).lt(0) && x.t.marginPct !== null && new E.D(x.t.marginPct).lt(lowP.d)) : [];
        const list = a => a.slice(0, 5).map(x => `<button class="btn sm ghost" data-act="openQuote" data-id="${x.q.id}"><span class="num">${esc(x.q.number)}</span></button>`).join(' ') + (a.length > 5 ? ` و${a.length - 5} أخرى` : '');
        h += row('عروض تحت التكلفة', below.length ? `<b class="warn-t num">${below.length}</b> ${list(below)}` : '<span class="num">0</span>');
        h += row('عروض بهامش منخفض', lowP.state === 'ok' ? (low.length ? `<b class="warn-t num">${low.length}</b> ${list(low)}` : '<span class="num">0</span>') : '<span class="muted small">حدّد «حد الهامش المنخفض» في الإعدادات</span>');
        h += `<p class="small muted" style="margin:8px 0 0">تحت التكلفة: إجمالي سعر البيع أقل من إجمالي تكلفة الإنتاج. هامش منخفض: هامش الربح أقل من الحد المحدد في الإعدادات. العروض التي تكلفتها غير معروفة (جدول بسعر بيع) لا تدخل في هذه الحسابات.</p>`;
      }
      return `<div class="panel"><div class="panel-h"><h2>حالة التشغيل</h2></div><div class="panel-b">${h}</div></div>`;
    })();
    return head(esc(S.settings.orgName || 'Print Calc'), 'تسعير أوامر الطباعة من إعداداتك أنت: لا توجد أسعار مدمجة في النظام.', canW() ? `<button class="btn primary" data-nav="calc">حاسبة التسعير</button>` : '') +
      `<div class="counts"><a href="#products" data-nav="products"><b class="num">${P.filter(p => p.active !== false).length}</b><span>منتج نشط</span></a><a href="#papers" data-nav="papers"><b class="num">${Pa.length}</b><span>نوع ورق</span></a><a href="#machines" data-nav="machines"><b class="num">${M.length}</b><span>ماكينة</span></a><a href="#finishing" data-nav="finishing"><b class="num">${F.length}</b><span>عملية تشطيب</span></a><a href="#quotes" data-nav="quotes"><b class="num">${Qs.length}</b><span>عرض سعر</span></a></div>
      <div class="dash"><div class="stack">
        <div class="panel"><div class="panel-h"><h2>مسائل تمنع التسعير أو تحتاج مراجعة</h2>${chip(issues.length ? issues.length + ' مسألة' : 'لا توجد', issues.length ? 'warn' : 'ok')}</div>
        ${issues.length ? `<ul class="issues">${issues.slice(0, 25).map(i => `<li><span>${esc(i.t)}</span><a href="#${i.p}" data-nav="${i.p}">فتح</a></li>`).join('')}</ul>${issues.length > 25 ? `<div class="more">و${issues.length - 25} مسألة أخرى</div>` : ''}` : `<div class="panel-b muted">كل الإعدادات النشطة مكتملة. أي إعداد ناقص سيظهر هنا ويمنع الحساب بدلاً من التخمين.</div>`}</div>
        ${opPanel}
        <div class="panel"><div class="panel-h"><h2>أحدث عروض الأسعار</h2><a href="#quotes" data-nav="quotes" class="small">كل العروض</a></div>
        ${recent.length ? `<div class="tbl-wrap"><table class="tbl"><tbody>${recent.map(q => `<tr><td><button class="btn sm ghost" data-act="openQuote" data-id="${q.id}"><span class="num">${esc(q.number)}</span></button></td><td>${esc(q.customer || '—')}<span class="t-sub">${esc(qProducts(q))}</span></td><td class="r">${money(qTotals(q).price)}</td><td>${statusChip(q.status)}</td></tr>`).join('')}</tbody></table></div>` : `<div class="panel-b muted">لم تُحفظ عروض أسعار بعد.</div>`}</div>
      </div>
      <div class="stack"><div class="panel"><div class="panel-h"><h2>خطوات الإعداد</h2>${chip(steps.filter(x => x[3]).length + ' من ' + steps.length, steps.every(x => x[3]) ? 'ok' : 'warn')}</div><ol class="steps">${steps.map(([p, t, s, d]) => `<li class="${d ? 'done' : ''}"><span><a href="#${p}" data-nav="${p}">${t}</a><small>${s}</small></span><span class="small muted">${d ? 'تم' : ''}</span></li>`).join('')}</ol></div>
      ${canW() ? `<div class="panel"><div class="panel-h"><h2>مثال تجريبي</h2></div><div class="panel-b"><p class="small muted" style="margin-top:0">لتجربة النظام قبل إدخال أسعارك: يضيف منتجاً وورقاً وماكينة وتشطيباً بأرقام اصطناعية، كلها معلّمة «تجريبي» وليست أسعاراً معتمدة.</p><div class="actions">${hasSample ? `<button class="btn danger" data-act="sampleDel">حذف كل البيانات التجريبية</button>` : `<button class="btn" data-act="sampleAdd">إضافة المثال التجريبي</button>`}</div></div></div>` : ''}
      </div></div>`;
  },
};
PAGES.strategies = {
  render() {
    const P = Object.values(S.products).sort(byName);
    const list = k => { const l = P.filter(p => p.strategy === k); return l.length ? `<p class="small"><b>المنتجات:</b> ${l.map(p => esc(p.name)).join('، ')}</p>` : `<p class="small muted">لا توجد منتجات بهذا النظام.</p>`; };
    return head('أنظمة التسعير', 'كل منتج يُسعّر بنظام واحد من ثلاثة، يُختار من صفحة المنتج.') +
      `<div class="strat"><div><h2>تفصيلي حسب التكلفة</h2><p>يحسب كل بند تكلفة على حدة (ورق، زنكات، طباعة، تشطيب، تكاليف أخرى) حسب ما هو مفعّل للمنتج، ثم يجمعها.</p>${list('detailed')}</div>
      <div><h2>جدول أسعار</h2><p>يأخذ السعر من جدول بمطابقة تامة للكمية والمتغير. إن لم توجد مطابقة يظهر خطأ بالكميات المتاحة، ولا يتم أي تقدير بين الكميات.</p>${list('table')}</div>
      <div><h2>مختلط</h2><p>سعر الجدول (كتكلفة) + البنود المفعّلة كبنود منفصلة. فعّل فقط ما لا يشمله الجدول حتى لا تُحسب التكلفة مرتين.</p>${list('hybrid')}</div></div>
      <div class="panel" style="margin-top:18px"><div class="panel-h"><h2>ترتيب الحساب</h2></div><div class="panel-b"><ol class="pipeline">
      <li>التحقق من المنتج ونظام تسعيره وكل المدخلات المطلوبة.</li><li>تحديد سعر الورق الساري في تاريخ الحساب، أو السعر الخاص بالطلب مع سببه.</li>
      <li>حساب الورق، ثم الزنكات، ثم الطباعة، ثم كل عملية تشطيب، ثم التكاليف الأخرى (أو سعر الجدول).</li>
      <li>جمع تكلفة الإنتاج. لا يتم أي تقريب على البنود أو على التكلفة.</li><li>ضرب التكلفة في معامل البيع للمنتج.</li>
      <li>تطبيق سياسة التقريب مرة واحدة على السعر المقترح.</li><li>تطبيق أقل سعر بيع للمنتج إن وُجد.</li>
      <li>تطبيق سعر البيع اليدوي إن أُدخل مع سببه (يبقى المقترح محفوظاً).</li>
      <li>حساب الربح = سعر البيع − التكلفة، وهامش الربح = الربح ÷ سعر البيع × 100، والزيادة على التكلفة = الربح ÷ التكلفة × 100.</li><li>في العرض متعدد البنود: كل بند يُحسب ويُقرّب وحده حسب منتجه، وإجمالي العرض هو مجموع البنود بدون تقريب إضافي.</li></ol>
      <p class="small muted" style="margin-bottom:0">الحسابات تتم بأرقام عشرية دقيقة (وليست أرقام فاصلة عائمة). الحد الأدنى لأي بند يُقارن بإجمالي ذلك البند.</p></div></div>`;
  },
};
PAGES.papers = {
  render() {
    const rows = Object.values(S.papers).sort(byName);
    return head('الخامات والورق', `الأسعار المركزية للورق. عند الإضافة تجد قائمة فيها ${CAT.length} نوعاً من أنواع الورق (بدون أسعار) للاختيار منها، أو أضف نوعاً خاصاً بك.`, canW() ? `<button class="btn primary" data-act="add" data-c="papers" data-cat="1">اختيار من قائمة الأنواع (${CAT.length})</button><button class="btn" data-act="add" data-c="papers">إضافة نوع خاص بي</button>` : '') +
      listTable({ page: 'papers', rows, empty: `<b>لا يوجد ورق بعد</b>اختر من قائمة أنواع الورق الجاهزة أو أضف نوعاً خاصاً بك، ثم حدّد وحدة السعر والسعر بتاريخ سريانه.${canW() ? `<br><button class="btn primary" data-act="add" data-c="papers" data-cat="1">اختيار من قائمة الأنواع (${CAT.length})</button> <button class="btn" data-act="add" data-c="papers">إضافة نوع خاص بي</button>` : ''}`,
        filters: { opts: [['', 'الكل'], ['on', 'النشط'], ['off', 'الموقوف']], fn: f => r => f === 'on' ? r.active !== false : r.active === false },
        cols: [
          { k: 'name', l: 'الورق', v: r => r.name + ' ' + (r.grade || ''), h: r => `<span class="t-name">${esc(r.name)}</span>${sampleChip(r)}<span class="t-sub">${esc(r.grade || '')}${r.supplier ? ' — ' + esc(r.supplier) : ''}</span>` },
          { k: 'gsm', l: 'الجرام', v: r => Number(E.norm(r.gsm)) || 0, h: r => raw(r.gsm) },
          { k: 'size', l: 'المقاس (سم)', h: r => r.widthCm || r.heightCm ? `<span class="num">${esc(E.norm(r.widthCm) || '?')}×${esc(E.norm(r.heightCm) || '?')}</span>` : '—' },
          { k: 'unit', l: 'وحدة السعر', v: r => E.UNIT_LABEL[r.unit] || '', h: r => esc(E.UNIT_LABEL[r.unit] || '—') + (r.unit === 'ream' ? `<span class="t-sub">${raw(r.sheetsPerUnit)} فرخ</span>` : '') },
          { k: 'price', l: 'السعر الساري', r: 1, v: r => { const p = E.effectivePaperPrice(r, today()); return p ? Number(E.norm(p.price)) : -1; }, h: r => { const p = E.effectivePaperPrice(r, today()); const fut = (r.prices || []).some(x => x.effectiveFrom > today()); return (p ? `${money(p.price)}<span class="t-sub">من ${esc(p.effectiveFrom)}</span>` : chip('لا يوجد', 'warn')) + (fut ? `<span class="t-sub">${chip('سعر مستقبلي مسجل', 'acc')}</span>` : ''); } },
          { k: 'st', l: 'الحالة', v: r => r.active === false ? 1 : 0, h: r => activeChip(r) + (paperIssues(r).length ? ' ' + chip('ناقص', 'warn') : '') },
          { k: 'a', l: '', h: r => rowActs('papers', r, canW() ? `<button class="btn sm" data-act="paperPrice" data-id="${r.id}">الأسعار</button>` : '') },
        ] });
  },
};
function plateSummary(m) { const r = m.plateRule || {}; if (!r.mode) return chip('غير معرّفة', 'warn'); if (r.mode === 'none') return 'بدون زنكات'; return `${esc(E.PLATE_MODES[r.mode])}<span class="t-sub">الزنك ${money(r.perPlate)}${!E.isEmpty(r.setup) ? ' + تجهيز ' + money(r.setup) : ''}</span>`; }
function printSummary(m) { const r = m.printRule || {}; if (!r.basis) return chip('غير معرّفة', 'warn'); return `${esc(E.PRINT_BASES[r.basis])}<span class="t-sub">${r.basis.startsWith('tiered') ? (r.tiers || []).length + ' شريحة' : money(r.rate)}${r.perColor ? ' × الألوان' : ''}${!E.isEmpty(r.backFactor) ? ' — الظهر × ' + esc(E.norm(r.backFactor)) : ''}</span>`; }
PAGES.machines = {
  render() {
    const rows = Object.values(S.machines).sort(byName);
    return head('الماكينات والزنكات والطباعة', 'لكل ماكينة قاعدة زنكات وقاعدة طباعة خاصة بها. لا توجد معادلة عامة مفترضة.', addBtn('machines', 'إضافة ماكينة')) +
      listTable({ page: 'machines', rows, empty: `<b>لا توجد ماكينات بعد</b>أضف الماكينة ثم حدّد كيف تُحسب الزنكات والطباعة عليها.${canW() ? '<br><button class="btn primary" data-act="add" data-c="machines">إضافة ماكينة</button>' : ''}`,
        cols: [
          { k: 'name', l: 'الماكينة', v: r => r.name, h: r => `<span class="t-name">${esc(r.name)}</span>${sampleChip(r)}<span class="t-sub">${esc(r.method || '')}${r.maxSheet ? ' — ' + esc(r.maxSheet) : ''}</span>` },
          { k: 'plates', l: 'الزنكات', h: plateSummary }, { k: 'print', l: 'الطباعة', h: printSummary },
          { k: 'st', l: 'الحالة', v: r => r.active === false ? 1 : 0, h: r => activeChip(r) + (machineIssues(r).length ? ' ' + chip(machineIssues(r).length + ' ملاحظة', 'warn') : '') },
          { k: 'a', l: '', h: r => rowActs('machines', r) }] });
  },
};
PAGES.finishing = {
  render() {
    const rows = Object.values(S.finishing).sort(byName);
    const parts = r => [['fixed', 'ثابت'], ['perSheet', 'لكل فرخ'], ['perUnit', 'لكل وحدة'], ['perOperation', 'لكل مرة']].filter(([k]) => !E.isEmpty(r[k])).map(([k, l]) => `${l} ${money(r[k])}`).join(' + ') + ((r.tiers || []).length ? ` + ${(r.tiers || []).length} شريحة` : '');
    return head('التشطيبات', 'عمليات قابلة لإعادة الاستخدام بين المنتجات. كل عملية تحدد بنودها: ثابت للطلب، لكل فرخ، لكل وحدة، لكل مرة تشغيل.', addBtn('finishing', 'إضافة عملية')) +
      listTable({ page: 'finishing', rows, empty: `<b>لا توجد عمليات تشطيب</b>أضف العمليات التي تقدمها المطبعة وطريقة تسعير كل منها.${canW() ? '<br><button class="btn primary" data-act="add" data-c="finishing">إضافة عملية</button>' : ''}`,
        cols: [
          { k: 'name', l: 'العملية', v: r => r.name, h: r => `<span class="t-name">${esc(r.name)}</span>${sampleChip(r)}<span class="t-sub">${esc(r.method || '')}</span>` },
          { k: 'p', l: 'التسعير', h: r => parts(r) || chip('غير معرّف', 'warn') },
          { k: 'rep', l: 'التكرار', h: r => esc((REPEAT_OPTS.find(o => o[0] === (r.repeatMode || 'variable')) || [])[1] || '') },
          { k: 'st', l: 'الحالة', v: r => r.active === false ? 1 : 0, h: r => activeChip(r) },
          { k: 'a', l: '', h: r => rowActs('finishing', r) }] });
  },
};
PAGES.products = {
  render() {
    const rows = Object.values(S.products).sort(byName);
    const comps = p => p.strategy === 'table' ? '—' : Object.entries(p.components || {}).filter(([, v]) => v).map(([k]) => ({ paper: 'ورق', plates: 'زنكات', printing: 'طباعة', finishing: 'تشطيب' }[k])).join('، ') + ((p.extras || []).length ? ` + ${(p.extras || []).length} أخرى` : '');
    return head('المنتجات', 'كل منتج يحدد نظام تسعيره، والبنود التي تُحسب له، ومعامل البيع والتقريب.', addBtn('products', 'إضافة منتج')) +
      listTable({ page: 'products', rows, empty: `<b>لا توجد منتجات بعد</b>أضف الورق والماكينات أولاً، ثم أضف المنتج واختر نظام تسعيره.${canW() ? '<br><button class="btn primary" data-act="add" data-c="products">إضافة منتج</button>' : ''}`,
        filters: { opts: [['', 'كل الأنظمة'], ['detailed', 'تفصيلي'], ['table', 'جدول'], ['hybrid', 'مختلط']], fn: f => r => r.strategy === f },
        cols: [
          { k: 'name', l: 'المنتج', v: r => `${r.name} ${r.code || ''} ${r.category || ''}`, h: r => `<span class="t-name">${esc(r.name)}</span>${sampleChip(r)}<span class="t-sub">${[r.code, r.category, r.unitLabel].filter(Boolean).map(esc).join(' — ')}</span>` },
          { k: 'strategy', l: 'النظام', v: r => E.STRATEGIES[r.strategy] || '', h: r => esc(E.STRATEGIES[r.strategy] || '—') + (r.tableId && S.tables[r.tableId] ? `<span class="t-sub">${esc(S.tables[r.tableId].name)}</span>` : '') },
          { k: 'comp', l: 'البنود', h: r => esc(comps(r)) || '—' },
          { k: 'mult', l: 'المعامل', r: 1, v: r => Number(E.norm(r.multiplier)) || 0, h: r => raw(r.multiplier) + (r.roundingPolicyId && S.rounding[r.roundingPolicyId] ? `<span class="t-sub">${esc(S.rounding[r.roundingPolicyId].name)}</span>` : '') },
          { k: 'st', l: 'الحالة', v: r => r.active === false ? 1 : 0, h: r => { const i = productIssues(r); return activeChip(r) + (i.length ? ` <span title="${esc(i.join(' | '))}">${chip(i.length + ' مسألة', 'warn')}</span>` : ''); } },
          { k: 'a', l: '', h: r => rowActs('products', r) }] });
  },
};
PAGES.tables = {
  render() {
    const rows = Object.values(S.tables).sort(byName);
    return head('جداول الأسعار', 'أسعار معتمدة حسب الكمية والمتغير، تُستخدم في نظامي «جدول» و«مختلط». يمكن استيرادها من Excel.', addBtn('tables', 'إضافة جدول')) +
      listTable({ page: 'tables', rows, empty: `<b>لا توجد جداول</b>الجداول اختيارية، وتلزم فقط للمنتجات التي تُسعّر من جدول.${canW() ? '<br><button class="btn primary" data-act="add" data-c="tables">إضافة جدول</button>' : ''}`,
        cols: [
          { k: 'name', l: 'الجدول', v: r => r.name, h: r => `<span class="t-name">${esc(r.name)}</span>` },
          { k: 'pt', l: 'نوع السعر', h: r => esc((PRICE_TYPE.find(o => o[0] === r.priceType) || [])[1] || '—') },
          { k: 'vt', l: 'معنى القيمة', h: r => esc((VALUE_TYPE.find(o => o[0] === r.valueType) || [])[1] || '—') },
          { k: 'n', l: 'البنود', r: 1, v: r => (r.entries || []).length, h: r => Q((r.entries || []).length) },
          { k: 'u', l: 'مستخدم في', h: r => esc(Object.values(S.products).filter(p => p.tableId === r.id).map(p => p.name).join('، ') || '—') },
          { k: 'a', l: '', h: r => canW() ? `<div class="row-act"><button class="btn sm" data-act="edit" data-c="tables" data-id="${r.id}">تعديل</button><button class="btn sm ghost danger" data-act="del" data-c="tables" data-id="${r.id}">حذف</button></div>` : '' }] });
  },
};
PAGES.rounding = {
  render() {
    const rows = Object.values(S.rounding).sort(byName);
    return head('سياسات التقريب', 'التقريب يُطبق مرة واحدة على سعر البيع المقترح بعد ضرب التكلفة في المعامل. لا يُقرّب أي بند أو تكلفة.', addBtn('rounding', 'إضافة سياسة')) +
      listTable({ page: 'rounding', rows, empty: `<b>لا توجد سياسات تقريب</b>بدون سياسة يظهر السعر المقترح كما هو دون تقريب.${canW() ? '<br><button class="btn primary" data-act="add" data-c="rounding">إضافة سياسة</button>' : ''}`,
        cols: [
          { k: 'name', l: 'السياسة', v: r => r.name, h: r => `<span class="t-name">${esc(r.name)}</span>${sampleChip(r)}` },
          { k: 'mode', l: 'الطريقة', h: r => esc(E.ROUND_MODES[r.mode] || '—') + (r.mode === 'bands' ? `<span class="t-sub">${(r.bands || []).map(b => `${E.isEmpty(b.upTo) ? 'ما فوق' : 'حتى ' + E.norm(b.upTo)}: ${b.direction === 'nearest' ? 'لأقرب' : 'لأعلى'} ${E.norm(b.increment)}`).map(esc).join(' | ')}</span>` : /increment/.test(r.mode) ? `<span class="t-sub">مضاعف ${raw(r.increment)}</span>` : '') },
          { k: 'ex', l: 'أمثلة', h: r => ['99.2', '1234.56', '18750.3'].map(x => { const o = E.applyRounding(r, x); return `<span class="num">${x}</span> ← ${o.value ? N(o.value) : '<span class="err-t">خطأ</span>'}`; }).join('<br>') },
          { k: 'u', l: 'مستخدمة في', h: r => esc(Object.values(S.products).filter(p => p.roundingPolicyId === r.id).map(p => p.name).join('، ') || '—') },
          { k: 'a', l: '', h: r => canW() ? `<div class="row-act"><button class="btn sm" data-act="edit" data-c="rounding" data-id="${r.id}">تعديل</button><button class="btn sm ghost danger" data-act="del" data-c="rounding" data-id="${r.id}">حذف</button></div>` : '' }] });
  },
};

/* ====== الحاسبة ====== */
function calcProduct() { return S.products[S.calc.productId] || null; }
function engineInput(i) {
  return {
    quantity: i.quantity || '', variant: i.variant || '', paperId: i.paperId || '', paperSheets: i.paperSheets || '', printSheets: i.printSheets || '',
    paperPriceOverride: i.useOverride ? (i.paperPriceOverride || '') : '', paperOverrideReason: i.useOverride ? (i.paperOverrideReason || '') : '',
    machineId: i.machineId || '', sides: i.sides || '', colorsFront: i.colorsFront || '', colorsBack: i.sides === '2' ? (i.colorsBack || '') : '',
    finishing: (i.finishing || []).map(f => ({ opId: f.opId, repeats: f.repeats || '', sheets: f.sheets || '', units: f.units || '' })),
    manualPrice: i.useManual ? (i.manualPrice || '') : '', manualReason: i.useManual ? (i.manualReason || '') : '',
  };
}
function buildCfg(p, inp) {
  const fops = {};
  (inp.finishing || []).forEach(s => { if (S.finishing[s.opId]) fops[s.opId] = S.finishing[s.opId]; });
  return {
    settings: { currency: S.settings.currency || '', lowMarginPct: S.settings.lowMarginPct || '' }, calcDate: today(),
    product: p, paper: S.papers[inp.paperId] || null, machine: S.machines[inp.machineId] || null, finishingOps: fops,
    table: p && p.tableId ? (S.tables[p.tableId] || null) : null, rounding: p && p.roundingPolicyId ? (S.rounding[p.roundingPolicyId] || null) : null,
  };
}
function snapshotCfg(cfg, inp) {
  const s = clone(cfg);
  if (s.paper) { const e = E.effectivePaperPrice(s.paper, s.calcDate); s.paper.prices = e ? [e] : []; }
  if (s.table) { const v = String(inp.variant || '').trim(); s.table.entries = (s.table.entries || []).filter(e => E.norm(e.qty) === E.norm(inp.quantity) && String(e.variant || '').trim() === v); }
  return s;
}
function variantsFor(p) { const t = p && p.tableId ? S.tables[p.tableId] : null; if (!t) return []; return [...new Set((t.entries || []).map(e => String(e.variant || '').trim()))]; }
function ensureCalcDefaults() {
  const p = calcProduct(); if (!p) return;
  const i = S.calc.inputs;
  if (!i.sides) i.sides = '1';
  const req = p.strategy !== 'table' && (p.components || {}).finishing ? (p.requiredFinishing || []) : [];
  i.finishing = i.finishing || [];
  req.forEach(id => { if (!i.finishing.some(f => f.opId === id)) i.finishing.push({ opId: id, repeats: '1' }); });
  const ms = allowedMachines(p); if (!i.machineId && ms.length === 1) i.machineId = ms[0].id;
  const vs = variantsFor(p); if (!vs.includes(i.variant || '') && vs.length === 1) i.variant = vs[0];
}
const allowedMachines = p => Object.values(S.machines).filter(m => (m.active !== false || m.id === S.calc.inputs.machineId) && (!(p.allowedMachines || []).length || p.allowedMachines.includes(m.id))).sort(byName);
const allowedFin = p => Object.values(S.finishing).filter(o => (o.active !== false) && (!(p.allowedFinishing || []).length || p.allowedFinishing.includes(o.id))).sort(byName);
function ci(key, label, o = {}) {
  const v = S.calc.inputs[key] ?? '';
  return `<div class="fld${o.wide ? ' wide' : ''}"><label for="ci-${key}">${label}${o.req ? ' <span class="req" aria-hidden="true">*</span>' : ''}</label>${o.select ? `<select id="ci-${key}" data-ci="${key}" data-rerender="1">${o.select.map(([a, b]) => `<option value="${esc(a)}" ${String(v) === String(a) ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>` : `<input type="text" id="ci-${key}" data-ci="${key}" value="${esc(v)}" ${o.num ? 'inputmode="decimal" class="numin"' : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}>`}${o.hint ? `<small class="hint">${esc(o.hint)}</small>` : ''}</div>`;
}
PAGES.calc = {
  render() {
    const active = Object.values(S.products).filter(p => p.active !== false).sort(byName);
    if (!Object.keys(S.products).length) return head('حاسبة التسعير', '') + `<div class="panel"><div class="empty"><b>لا توجد منتجات للتسعير</b>أضف منتجاً واحداً على الأقل وحدّد نظام تسعيره.<br><button class="btn primary" data-nav="products">المنتجات</button></div></div>`;
    ensureCalcDefaults();
    return head('حاسبة التسعير', 'الحقول تتغير حسب المنتج. احسب البند ثم أضفه إلى عرض السعر؛ العرض يمكن أن يضم أكثر من منتج.', `<button class="btn ghost" data-act="calcReset">مسح المدخلات</button>`) +
      `<div id="draftBar"></div><div class="calc-grid"><form id="calcForm" class="panel" novalidate><div class="panel-b">${calcFormHTML(active)}</div></form><div class="calc-side"><div id="calcOut" aria-live="polite"></div><div id="draftOut"></div></div></div>`;
  },
  after() { renderCalcOut(); renderDraft(); },
};
function calcFormHTML(active) {
  const p = calcProduct(); const i = S.calc.inputs;
  const opts = [...active]; if (p && !opts.includes(p)) opts.unshift(p);
  let h = `<div class="grid2"><div class="fld wide"><label for="ci-product">المنتج <span class="req" aria-hidden="true">*</span></label><select id="ci-product" data-product="1" data-rerender="1"><option value="">— اختر المنتج —</option>${opts.map(x => `<option value="${esc(x.id)}" ${x.id === S.calc.productId ? 'selected' : ''}>${esc(x.name)}${x.sample ? ' (تجريبي)' : ''}${x.active === false ? ' (موقوف)' : ''}</option>`).join('')}</select></div>`;
  if (!p) return h + `</div><p class="muted small">اختر المنتج لتظهر الحقول المطلوبة له.</p>`;
  if (p.sample) h += `<div class="banner warn wide">منتج تجريبي بأرقام اصطناعية. لا تستخدم نتيجته كسعر حقيقي.</div>`;
  const C = p.strategy === 'table' ? {} : (p.components || {});
  h += ci('quantity', `الكمية (${esc(p.unitLabel || 'وحدة')})`, { req: 1, num: 1 });
  if (p.strategy !== 'detailed') {
    const vs = variantsFor(p);
    if (vs.some(v => v)) h += ci('variant', 'الاختيار من الجدول', { req: 1, select: [['', '— اختر —'], ...vs.map(v => [v, v || 'بدون'])] });
  }
  const needPrintSheets = C.printing || C.finishing || (p.strategy !== 'table' && (p.extras || []).some(x => x.basis === 'per_sheet'));
  if (C.paper) {
    const papers = Object.values(S.papers).filter(x => x.active !== false || x.id === i.paperId).sort(byName);
    h += ci('paperId', 'الورق', { req: 1, wide: 1, select: [['', '— اختر الورق —'], ...papers.map(x => { const e = E.effectivePaperPrice(x, today()); return [x.id, `${x.name}${x.gsm ? ' ' + E.norm(x.gsm) + 'جم' : ''}${canCost() ? ' — ' + (e ? fmtNum(e.price) + ' / ' + (E.UNIT_LABEL[x.unit] || '') : 'بدون سعر') : (e ? '' : ' — بدون سعر')}`]; })] });
    h += ci('paperSheets', 'عدد أفرخ الورق', { req: 1, num: 1, hint: 'أدخله يدوياً شاملاً الهالك. النظام لا يحسب التوزيع على الفرخ.' });
  }
  if (needPrintSheets) h += ci('printSheets', 'عدد أفرخ الطباعة', { num: 1, hint: C.paper ? 'اتركه فارغاً إذا كان مساوياً لعدد أفرخ الورق' : 'مطلوب لبنود الطباعة أو التشطيب بالفرخ' });
  if (C.plates || C.printing) {
    const ms = allowedMachines(p);
    h += ci('machineId', 'ماكينة الطباعة', { req: 1, wide: 1, select: [['', ms.length ? '— اختر الماكينة —' : 'لا توجد ماكينة متاحة'], ...ms.map(m => [m.id, m.name + (m.method ? ' — ' + m.method : '')])] });
    h += `<div class="fld"><span style="display:block;font-size:.84rem;color:var(--ink-2);margin-bottom:4px">أوجه الطباعة</span><div class="seg" role="radiogroup" aria-label="أوجه الطباعة">${[['1', 'وجه واحد'], ['2', 'وجهان']].map(([v, l]) => `<label><input type="radio" name="sides" data-ci="sides" data-rerender="1" value="${v}" ${i.sides === v ? 'checked' : ''}>${l}</label>`).join('')}</div></div>`;
    h += ci('colorsFront', i.sides === '2' ? 'ألوان الوجه' : 'عدد الألوان', { req: 1, num: 1 });
    if (i.sides === '2') h += ci('colorsBack', 'ألوان الظهر', { req: 1, num: 1 });
  }
  h += `</div>`;
  if (C.paper && canManual()) h += `<details class="more-opt" style="margin-top:14px" ${i.useOverride ? 'open' : ''}><summary>سعر ورق خاص بهذا الطلب</summary><label class="small" style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><input type="checkbox" data-ci="useOverride" data-rerender="1" ${i.useOverride ? 'checked' : ''}> استخدم سعراً مختلفاً لهذا الطلب فقط (السعر المركزي لا يتغير)</label>${i.useOverride ? `<div class="grid2">${ci('paperPriceOverride', `السعر لكل ${esc(E.UNIT_LABEL[(S.papers[i.paperId] || {}).unit] || 'وحدة')}`, { req: 1, num: 1 })}${ci('paperOverrideReason', 'السبب', { req: 1 })}</div>` : ''}</details>`;
  if (C.finishing) {
    const ops = allowedFin(p); const reqs = p.requiredFinishing || [];
    h += `<div style="margin-top:16px"><span style="display:block;font-size:.84rem;color:var(--ink-2);margin-bottom:6px">التشطيب</span>${ops.length ? ops.map(o => {
      const sel = (i.finishing || []).find(f => f.opId === o.id); const req = reqs.includes(o.id);
      return `<div class="fin-op" data-fin="${o.id}"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-fc="on" data-rerender="1" ${sel ? 'checked' : ''} ${req ? 'disabled' : ''}> ${esc(o.name)} ${req ? chip('إلزامي', 'acc') : ''}</label>${sel ? `<div class="grid2"><div class="fld"><label>مرات التكرار</label><input class="numin" inputmode="decimal" data-fc="repeats" value="${esc(sel.repeats || '1')}"></div>${!E.isEmpty(o.perSheet) || o.tierBasis === 'sheets' ? `<div class="fld"><label>أفرخ مختلفة</label><input class="numin" inputmode="decimal" data-fc="sheets" value="${esc(sel.sheets || '')}" placeholder="الافتراضي"></div>` : ''}${!E.isEmpty(o.perUnit) || o.tierBasis === 'units' ? `<div class="fld"><label>كمية مختلفة</label><input class="numin" inputmode="decimal" data-fc="units" value="${esc(sel.units || '')}" placeholder="الافتراضي"></div>` : ''}</div>` : ''}</div>`;
    }).join('') : '<p class="muted small" style="margin:0">لا توجد عمليات تشطيب متاحة لهذا المنتج.</p>'}</div>`;
  }
  if (canManual()) h += `<details class="more-opt" style="margin-top:14px" ${i.useManual ? 'open' : ''}><summary>تعديل سعر البيع يدوياً</summary><label class="small" style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><input type="checkbox" data-ci="useManual" data-rerender="1" ${i.useManual ? 'checked' : ''}> استخدم سعر بيع يدوي (يبقى السعر المقترح محفوظاً للمقارنة)</label>${i.useManual ? `<div class="grid2">${ci('manualPrice', 'سعر البيع اليدوي للطلب كله', { req: 1, num: 1 })}${ci('manualReason', 'السبب', { req: 1 })}</div>` : ''}</details>`;
  return h;
}
function readCalc() {
  const f = $('#calcForm'); if (!f) return;
  const i = S.calc.inputs;
  $$('[data-ci]', f).forEach(el => {
    const k = el.dataset.ci; if (k === '_product') return;
    if (el.type === 'radio') { if (el.checked) i[k] = el.value; } else if (el.type === 'checkbox') i[k] = el.checked; else i[k] = el.value;
  });
  if ($$('[data-fin]', f).length) i.finishing = $$('[data-fin]', f).filter(r => r.querySelector('[data-fc="on"]').checked).map(r => {
    const g = k => { const x = r.querySelector(`[data-fc="${k}"]`); return x ? x.value : ''; };
    return { opId: r.dataset.fin, repeats: g('repeats') || '1', sheets: g('sheets'), units: g('units') };
  });
}
function currentCalc() {
  const p = calcProduct(); if (!p) return null;
  const inp = engineInput(S.calc.inputs); const cfg = buildCfg(p, inp);
  return { p, inp, cfg, res: E.calculate(inp, cfg) };
}
function summaryOf(p, inp, cfg) {
  const L = [['المنتج', p.name + (p.sample ? ' (تجريبي)' : '')], ['نظام التسعير', E.STRATEGIES[p.strategy] || '—'], ['الكمية', `${E.norm(inp.quantity)} ${p.unitLabel || ''}`]];
  if (inp.variant) L.push(['الاختيار', inp.variant]);
  if (cfg.paper) L.push(['الورق', `${cfg.paper.name} — ${E.norm(inp.paperSheets)} فرخ`]);
  if (inp.printSheets) L.push(['أفرخ الطباعة', E.norm(inp.printSheets)]);
  if (cfg.machine) L.push(['الماكينة', cfg.machine.name], ['الألوان', inp.sides === '2' ? `${E.norm(inp.colorsFront)} وجه / ${E.norm(inp.colorsBack)} ظهر` : `${E.norm(inp.colorsFront)} — وجه واحد`]);
  if ((inp.finishing || []).length) L.push(['التشطيب', inp.finishing.map(f => (cfg.finishingOps[f.opId] || {}).name + (Number(E.norm(f.repeats)) > 1 ? ` ×${E.norm(f.repeats)}` : '')).join('، ')]);
  L.push(['تاريخ الأسعار', cfg.calcDate]);
  return L;
}
const COMP_COLOR = { table: '--c-table', paper: '--c-paper', plates: '--c-plates', printing: '--c-printing', finishing: '--c-finishing', extra: '--c-extra' };
function ticketHTML(r, summary, opt = {}) {
  const showCost = canCost();
  const COSTY = { BELOW_COST: 'سعر البيع أقل من التكلفة — راجع المدير', LOW_MARGIN: 'هامش الربح منخفض — راجع المدير', MULTIPLIER_BELOW_ONE: 'إعداد سعر البيع يحتاج مراجعة من المدير' };
  const msgs = [...(r.errors || []).map(e => `<div class="msg err"><span class="code">${esc(E.ERROR_LABELS[e.code] || e.code)}</span><span>${esc(e.message)}</span></div>`),
    ...(r.warnings || []).map(w => `<div class="msg warn"><span class="code">تنبيه</span><span>${esc(!showCost && COSTY[w.code] ? COSTY[w.code] : w.message)}</span></div>`)].join('');
  const comps = showCost ? (r.components || []) : [];
  const tot = comps.reduce((s, c) => s + Math.max(0, Number(c.amount)), 0);
  const bar = tot > 0 ? `<div class="inkbar" role="img" aria-label="توزيع التكلفة على البنود">${comps.map(c => `<span style="flex:${Math.max(0, Number(c.amount)) / tot};background:var(${COMP_COLOR[c.key]})" title="${esc(c.label)}"></span>`).join('')}</div>` : '';
  const compList = comps.map(c => `<details class="comp"><summary><span class="sw" style="background:var(${COMP_COLOR[c.key]})"></span><span>${esc(c.label)}</span><span>${money(c.amount)}</span></summary><ol>${c.explain.map(x => `<li>${esc(x)}</li>`).join('')}</ol></details>`).join('');
  let totals = '';
  if (r.ok) {
    const neg = Number(r.profit) < 0;
    if (!showCost) totals = `<div class="perf"></div><div class="final"><div><small>سعر البيع${r.manualPrice ? ' (يدوي' + (opt.manualReason ? ' — ' + esc(opt.manualReason) : '') + ')' : ''}</small><div class="big">${money(r.actualPrice)}</div><small>سعر الوحدة ${money(r.unitPrice)}</small></div></div>`;
    else totals = `<div class="perf"></div><div class="t-sec"><dl class="totals">
      ${r.costKnown ? `<dt class="strong">تكلفة الإنتاج</dt><dd class="strong">${money(r.productionCost)}</dd><dt>× معامل البيع</dt><dd>${raw(r.multiplier)}</dd>` : `<dt>${esc(r.multiplierText)}</dt><dd></dd>`}
      <dt>المقترح قبل التقريب</dt><dd>${money(r.suggestedBeforeRounding)}</dd>
      <dt>${esc(r.roundingText || 'التقريب')}</dt><dd>${money(r.suggestedAfterRounding)}</dd>
      ${r.minPriceApplied ? `<dt>بعد تطبيق أقل سعر للمنتج</dt><dd>${money(r.finalSuggested)}</dd>` : ''}
      ${r.manualPrice ? `<dt class="sep"></dt><dt>السعر المقترح</dt><dd>${money(r.finalSuggested)}</dd><dt class="strong">سعر يدوي${opt.manualReason ? ' — ' + esc(opt.manualReason) : ''}</dt><dd class="strong">${money(r.manualPrice)}</dd>` : ''}
    </dl></div>
    <div class="final"><div><small>سعر البيع${r.manualPrice ? ' (يدوي)' : ''}</small><div class="big">${money(r.actualPrice)}</div><small>سعر الوحدة ${money(r.unitPrice)}</small></div>
    ${r.costKnown ? `<div class="kpis"><div><small>الربح</small><b class="${neg ? 'neg' : ''}">${money(r.profit)}</b></div><div><small>هامش الربح</small><b class="${neg ? 'neg' : ''}"><span class="num">${fmtNum(r.marginPct, 1)}٪</span></b></div>${r.markupPct != null ? `<div><small>الزيادة على التكلفة</small><b><span class="num">${fmtNum(r.markupPct, 1)}٪</span></b></div>` : ''}</div>` : `<div class="kpis"><div><small>الربح</small><b class="muted">غير معروف</b><small>قيمة الجدول سعر بيع</small></div></div>`}</div>`;
  }
  return `<div class="ticket"><div class="ticket-h"><div><h2>${esc(opt.title || 'بطاقة التسعير')}</h2><p>${esc(opt.sub || 'محرك التسعير ' + (r.engineVersion || ''))}</p></div>${REG(26)}</div>
    ${summary ? `<div class="t-sec" style="padding-top:0"><dl class="summ">${summary.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl></div>` : ''}
    ${msgs ? `<div class="msgs" style="padding-top:0">${msgs}</div>` : ''}
    ${comps.length ? `<div class="perf" style="margin-top:14px"></div><div class="t-sec">${bar}${compList}</div>` : ''}
    ${totals}${!r.ok && !msgs ? '<div class="t-sec muted">أكمل المدخلات لعرض النتيجة.</div>' : ''}</div>`;
}
/* الأزرار تُحدَّث فقط إذا تغيّرت، حتى لا تضيع ضغطة الزر أثناء إعادة الرسم */
function setCalcOut(ticket, acts) {
  const out = $('#calcOut'); if (!out) return;
  if (!$('#calcTicket', out)) out.innerHTML = '<div id="calcTicket"></div><div id="calcActs"></div>';
  const t = $('#calcTicket', out), a = $('#calcActs', out);
  if (t.innerHTML !== ticket) t.innerHTML = ticket;
  if (a.dataset.h !== acts) { a.innerHTML = acts; a.dataset.h = acts; }
}
function renderCalcOut() {
  const out = $('#calcOut'); if (!out) return;
  const c = currentCalc();
  const editing = !!S.calc.editLineId;
  const cancel = editing ? '<button class="btn ghost" data-act="lineEditCancel">إلغاء التعديل</button>' : '';
  if (!c) { setCalcOut(`<div class="ticket"><div class="t-sec muted">اختر منتجاً للبدء.</div></div>`, cancel ? `<div class="actions" style="margin-top:12px">${cancel}</div>` : ''); return; }
  const filled = !E.isEmpty(c.inp.quantity);
  const acts = filled && c.res.ok && canQ()
    ? `<div class="actions" style="margin-top:12px"><button class="btn primary" data-act="lineAdd">${editing ? 'حفظ تعديل البند في العرض' : 'إضافة إلى عرض العميل'}</button>${cancel}</div>`
    : (cancel ? `<div class="actions" style="margin-top:12px">${cancel}</div>` : '');
  setCalcOut(filled ? ticketHTML(c.res, summaryOf(c.p, c.inp, c.cfg), { manualReason: c.inp.manualReason, title: editing ? 'تعديل بند في العرض' : 'بطاقة التسعير' })
    : `<div class="ticket"><div class="ticket-h"><div><h2>بطاقة التسعير</h2><p>أدخل الكمية لبدء الحساب</p></div>${REG(26)}</div></div>`, acts);
  $$('#calcForm [aria-invalid]').forEach(x => x.removeAttribute('aria-invalid'));
  if (filled) (c.res.errors || []).forEach(e => { if (e.field) { const el = $(`#ci-${e.field}`); if (el) el.setAttribute('aria-invalid', 'true'); } });
}
function quoteNumber() { const d = new Date(); return `${S.settings.quotePrefix || 'Q'}-${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`; }

/* ====== عرض السعر الجاري (متعدد البنود) ====== */
let _ffCss = null;
function FONT_FACE_CSS() { if (_ffCss === null) { try { _ffCss = [...document.styleSheets].flatMap(ss => [...ss.cssRules]).filter(r => r instanceof CSSFontFaceRule).map(r => r.cssText).join(''); } catch (e) { _ffCss = ''; } } return _ffCss; }
function emptyDraft() { return { lines: [], customer: '', customerPhone: '', notes: '', validDays: '' }; }
function draftKey() { try { if (S.mode === 'portable' && PDB.file) return `matba3ty:draft:${PDB.file.dbId}:${S.me}`; } catch (e) { } return 'matba3ty:draft'; }
function loadDraft() {
  try {
    if (S.mode === 'portable') {
      const e = (PDB.drafts || {})[S.me]; if (e && Array.isArray(e.lines)) return { ...emptyDraft(), ...e };
      // plaintext draft left by an older version: move it into the encrypted file; delete the old copy only after the file itself was written
      const old = JSON.parse(localStorage.getItem(draftKey()) || 'null');
      if (old && Array.isArray(old.lines)) { const k = draftKey(); PDB.drafts = PDB.drafts || {}; PDB.drafts[S.me] = old; schedulePersist(); persistNow().then(ok => { if (ok && PDB.handle && !PDB.dirty) { try { localStorage.removeItem(k); } catch (e) { } } }); return { ...emptyDraft(), ...old }; }
      return emptyDraft();
    }
    const d = JSON.parse(localStorage.getItem(draftKey()) || 'null'); if (d && Array.isArray(d.lines)) return { ...emptyDraft(), ...d };
  } catch (e) { } return emptyDraft();
}
function saveDraft() { try { if (S.mode === 'portable') { if (!PDB.dk || !S.me) return; PDB.drafts = PDB.drafts || {}; PDB.drafts[S.me] = clone(S.draft); schedulePersist(); return; } localStorage.setItem(draftKey(), JSON.stringify(S.draft)); } catch (e) { } }
function makeLine(c) {
  return {
    lineId: uid(), productId: c.p.id, productName: c.p.name, quantity: c.inp.quantity, unitLabel: c.p.unitLabel || '', sample: !!c.p.sample,
    inputs: c.inp, uiInputs: clone(S.calc.inputs), snapshot: snapshotCfg(c.cfg, c.inp), summary: summaryOf(c.p, c.inp, c.cfg), result: c.res,
    override: c.res.manualPrice ? { price: c.res.manualPrice, suggested: c.res.finalSuggested, reason: c.inp.manualReason, by: S.me || null, at: nowISO() } : null,
  };
}
function addLine() {
  readCalc(); const c = currentCalc();
  if (!c || !c.res.ok) { toast('لا يمكن الإضافة: النتيجة بها أخطاء', 'err'); return; }
  const line = makeLine(c);
  const i = S.calc.editLineId ? S.draft.lines.findIndex(l => l.lineId === S.calc.editLineId) : -1;
  if (i >= 0) { line.lineId = S.calc.editLineId; S.draft.lines[i] = line; }
  else { if (S.draft.lines.length >= 40) { toast('الحد الأقصى 40 بنداً في العرض الواحد', 'err'); return; } S.draft.lines.push(line); }
  S.calc = { productId: S.calc.productId, inputs: {} };
  saveDraft(); render(true);
  toast(i >= 0 ? 'تم تعديل البند' : `أُضيف البند (${S.draft.lines.length} في العرض)`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function editLine(id) {
  const l = S.draft.lines.find(x => x.lineId === id); if (!l) return;
  S.calc = { productId: l.productId, inputs: clone(l.uiInputs || {}), editLineId: id };
  if (S.ui.page !== 'calc') go('calc'); else { render(true); window.scrollTo(0, 0); }
}
async function delLine(id) {
  const l = S.draft.lines.find(x => x.lineId === id); if (!l) return;
  if (!await confirmBox(`حذف البند «${esc(l.productName)}» من العرض الجاري؟`, 'حذف')) return;
  S.draft.lines = S.draft.lines.filter(x => x.lineId !== id);
  if (S.calc.editLineId === id) S.calc = { productId: S.calc.productId, inputs: {} };
  saveDraft(); render(true);
}
async function clearDraft() {
  if (!await confirmBox('تفريغ العرض الجاري وحذف كل بنوده؟ لا يؤثر على العروض المحفوظة.', 'تفريغ')) return;
  S.draft = emptyDraft(); S.calc = { productId: S.calc.productId, inputs: {} }; saveDraft(); render(true);
}
function quoteTotals(lines) {
  const D = E.D; let price = new D(0), cost = new D(0), known = true;
  lines.forEach(l => { const r = l.result || {}; price = price.plus(r.actualPrice || 0); if (r.costKnown) cost = cost.plus(r.productionCost || 0); else known = false; });
  const t = { price: price.toString(), costKnown: known };
  if (known) { const p = price.minus(cost); t.cost = cost.toString(); t.profit = p.toString(); t.marginPct = price.gt(0) ? p.div(price).times(100).toDecimalPlaces(4).toString() : null; }
  return t;
}
function qLines(q) {
  if (Array.isArray(q.lines)) return q.lines;
  return [{ lineId: 'l1', productId: q.productId, productName: q.productName, quantity: q.quantity, unitLabel: q.unitLabel, sample: q.sample, inputs: q.inputs, uiInputs: q.uiInputs, snapshot: q.snapshot, summary: q.summary, result: q.result || {}, override: q.override }];
}
function qTotals(q) { return q.totals || quoteTotals(qLines(q)); }
function dateOnly(iso) { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function validUntil(q) {
  const p = E.parse(q.validDays); if (p.state !== 'ok' || !p.d.isInteger() || p.d.lte(0)) return '';
  const d = new Date(q.createdAt); d.setDate(d.getDate() + p.d.toNumber()); return dateOnly(d.toISOString());
}
function renderDraft() {
  const box = $('#draftOut'); if (!box) return;
  if (!canQ()) { box.innerHTML = ''; return; }
  const D = S.draft, L = D.lines;
  const bar = $('#draftBar'); if (bar) bar.innerHTML = L.length ? `<div class="banner info" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px"><span><b>عرض العميل الحالي:</b> <span class="num">${L.length}</span> ${L.length === 1 ? 'بند' : 'بنود'} — الإجمالي <b>${money(quoteTotals(L).price)}</b>${D.customer ? ' — ' + esc(D.customer) : ''}</span><span style="margin-inline-start:auto;display:flex;gap:8px;flex-wrap:wrap"><span class="small muted" style="align-self:center">اختر منتجاً آخر وأضفه، أو</span><button type="button" class="btn sm primary" data-act="draftJump">مراجعة وحفظ العرض</button></span></div>` : '';
  if (!L.length) { box.innerHTML = `<p class="small muted" style="margin:12px 4px 0">العرض يمكن أن يضم منتجاً واحداً أو أكثر: احسب البند ثم اضغط «إضافة إلى عرض العميل»، ثم اختر منتجاً آخر وكرّر، وكل البنود تذهب إلى عرض واحد لنفس العميل. في النهاية اكتب اسم العميل واحفظ العرض.</p>`; return; }
  const T = quoteTotals(L); const bad = L.filter(l => !l.result.ok).length;
  const f = (k, l, o = {}) => `<div class="fld${o.wide ? ' wide' : ''}"><label for="d-${k}">${l}</label><input type="text" id="d-${k}" data-dmeta="${k}" value="${esc(D[k] || '')}" ${o.num ? 'inputmode="numeric" class="numin"' : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}></div>`;
  box.innerHTML = `<div class="panel" style="margin-top:16px"><div class="panel-h"><h2>عرض السعر الجاري</h2>${chip(L.length + ' ' + (L.length === 1 ? 'بند' : 'بنود'), 'acc')}</div>
  <div class="tbl-wrap"><table class="tbl"><tbody>${L.map((l, i) => { const ed = S.calc.editLineId === l.lineId; const sp = lineSpec(l); return `<tr class="${ed ? 'editing' : ''}"><td class="num muted">${i + 1}</td><td><span class="t-name">${esc(l.productName)}</span>${l.sample ? ' ' + chip('تجريبي', 'warn') : ''}${l.override ? ' ' + chip('سعر يدوي', 'acc') : ''}<span class="t-sub">${Q(l.quantity)} ${esc(l.unitLabel)}${sp ? ' — ' + esc(sp) : ''}</span>${!l.result.ok ? `<span class="t-sub err-t">${esc((l.result.errors[0] || {}).message || 'يحتاج مراجعة')}</span>` : ''}${ed ? `<span class="t-sub">${chip('قيد التعديل في الحاسبة', 'acc')}</span>` : ''}</td><td class="r">${l.result.ok ? money(l.result.actualPrice) : chip('يحتاج مراجعة', 'err')}</td><td class="r"><div class="row-act"><button class="btn sm" data-act="lineEdit" data-id="${l.lineId}">تعديل</button><button class="btn sm ghost danger" data-act="lineDel" data-id="${l.lineId}" aria-label="حذف البند ${i + 1}">حذف</button></div></td></tr>`; }).join('')}</tbody></table></div>
  <div class="panel-b" style="border-top:1px solid var(--line-2)"><dl class="totals"><dt class="strong">إجمالي العرض</dt><dd class="strong">${money(T.price)}</dd>${!canCost() ? '' : T.costKnown ? `<dt>إجمالي التكلفة</dt><dd>${money(T.cost)}</dd><dt>الربح</dt><dd class="${Number(T.profit) < 0 ? 'err-t' : ''}">${money(T.profit)} <span class="muted small num">(${fmtNum(T.marginPct, 1)}٪)</span></dd>` : `<dt>الربح</dt><dd class="muted small">غير معروف لبند واحد أو أكثر</dd>`}</dl>
  <div class="grid2" style="margin-top:14px">${f('customer', 'العميل')}${f('customerPhone', 'هاتف العميل')}${f('validDays', 'صلاحية العرض (أيام)', { num: 1, ph: S.settings.defaultValidDays ? 'الافتراضي ' + S.settings.defaultValidDays : 'اختياري' })}${f('notes', 'ملاحظات تظهر للعميل', { wide: 1 })}</div>
  <div class="actions" style="margin-top:12px"><button class="btn primary" data-act="draftSave" ${bad ? 'disabled' : ''}>حفظ العرض</button><button class="btn ghost danger" data-act="draftClear">تفريغ العرض</button></div>${bad ? `<p class="small err-t" style="margin-bottom:0">${bad} بند يحتاج مراجعة: اضغط «تعديل» ثم أعد إضافته.</p>` : ''}</div></div>`;
}
async function saveDraftQuote() {
  const L = S.draft.lines;
  if (!L.length || L.some(l => !l.result.ok)) return;
  const vd = E.norm(S.draft.validDays || S.settings.defaultValidDays || '');
  if (vd && !/^\d+$/.test(vd)) { toast('صلاحية العرض يجب أن تكون عدد أيام صحيحاً', 'err'); return; }
  const id = uid();
  const doc = { id, number: quoteNumber(), version: 2, customer: S.draft.customer || '', customerPhone: S.draft.customerPhone || '', notes: S.draft.notes || '', validDays: vd, currency: S.settings.currency || '',
    status: 'draft', createdAt: nowISO(), createdBy: S.me || null, lines: clone(L), totals: quoteTotals(L), sample: L.some(l => l.sample) };
  if (JSON.stringify(doc).length > 240000) { toast('العرض كبير جداً للحفظ. قسّمه إلى عرضين.', 'err'); return; }
  try {
    await put('quotes', id, doc);
    await audit('create', 'quotes', id, doc.number, null, { number: doc.number, lines: L.length, total: doc.totals.price, cost: doc.totals.cost });
    for (const l of L) if (l.override) await audit('override', 'quotes', id, `${doc.number} — ${l.productName}`, { price: l.override.suggested }, { price: l.override.price }, l.override.reason);
    S.draft = emptyDraft(); saveDraft(); S.calc = { productId: S.calc.productId, inputs: {} };
    render(true); toast(`تم حفظ العرض ${doc.number}`); openQuote(id);
  } catch (e) { toast(dbErrMsg(e), 'err'); }
}

/* ====== عروض الأسعار ====== */
const STATUS = { draft: ['مسودة', ''], approved: ['معتمد', 'ok'] };
const statusChip = s => chip((STATUS[s] || [s])[0], (STATUS[s] || [])[1]);
const qProducts = q => { const L = qLines(q); return L.length === 1 ? L[0].productName : `${L.length} بنود: ${L.map(l => l.productName).join('، ')}`; };
PAGES.quotes = {
  render() {
    const rows = Object.values(S.quotes).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return head('عروض الأسعار', 'كل عرض يحتفظ بنسخة كاملة من المدخلات والإعدادات والنتيجة وقت إنشائه. تغيير الأسعار لاحقاً لا يغيّره.', (canQ() ? `<button class="btn primary" data-nav="calc">عرض جديد</button>` : '') + (canExport() && rows.length ? `<button class="btn" data-act="exportQuotes">تصدير العروض Excel</button>` : '')) +
      listTable({ page: 'quotes', rows, empty: '<b>لا توجد عروض أسعار</b>احسب بنداً في الحاسبة، أضفه إلى العرض، ثم احفظ العرض.',
        filters: { opts: [['', 'كل الحالات'], ['draft', 'مسودة'], ['approved', 'معتمد']], fn: f => r => r.status === f },
        cols: [
          { k: 'number', l: 'الرقم', v: r => r.number, h: r => `<button class="btn sm ghost" data-act="openQuote" data-id="${r.id}"><span class="num">${esc(r.number)}</span></button>` },
          { k: 'date', l: 'التاريخ', v: r => r.createdAt, h: r => `<span class="num small">${dt(r.createdAt)}</span>` },
          { k: 'cust', l: 'العميل', v: r => r.customer || '', h: r => esc(r.customer || '—') },
          { k: 'prod', l: 'المنتجات', v: r => qProducts(r), h: r => { const L = qLines(r); return (L.length === 1 ? `${esc(L[0].productName)}<span class="t-sub">${Q(L[0].quantity)} ${esc(L[0].unitLabel)}</span>` : `${chip(L.length + ' بنود', 'acc')}<span class="t-sub">${esc(L.map(l => l.productName).join('، '))}</span>`) + (r.sample ? ' ' + chip('تجريبي', 'warn') : ''); } },
          canCost() && { k: 'cost', l: 'التكلفة', r: 1, v: r => Number(qTotals(r).cost) || 0, h: r => { const T = qTotals(r); return T.costKnown ? money(T.cost) : '—'; } },
          { k: 'price', l: 'الإجمالي', r: 1, v: r => Number(qTotals(r).price) || 0, h: r => money(qTotals(r).price) + (qLines(r).some(l => l.override) ? `<span class="t-sub">${chip('به سعر يدوي', 'acc')}</span>` : '') },
          canCost() && { k: 'margin', l: 'الهامش', r: 1, v: r => Number(qTotals(r).marginPct) || 0, h: r => { const T = qTotals(r); return T.costKnown ? `<span class="num ${Number(T.profit) < 0 ? 'err-t' : ''}">${fmtNum(T.marginPct, 1)}٪</span>` : '—'; } },
          { k: 'valid', l: 'صالح حتى', v: r => validUntil(r), h: r => { const v = validUntil(r); return v ? `<span class="num small">${v}</span>` + (r.status === 'draft' && v < dateOnly(nowISO()) ? ' ' + chip('انتهت', 'warn') : '') : '—'; } },
          { k: 'by', l: 'بواسطة', v: r => S.names[r.createdBy] || '', h: r => esc(r.createdBy ? (r.createdBy === S.me ? 'أنت' : (S.names[r.createdBy] || '—')) : '—') },
          { k: 'st', l: 'الحالة', v: r => r.status, h: r => statusChip(r.status) }].filter(Boolean) });
  },
};
function openQuote(id) {
  const q = S.quotes[id]; if (!q) return;
  const L = qLines(q), T = qTotals(q), vu = validUntil(q);
  const neg = Number(T.profit) < 0;
  openDlg(`<div class="dlg"><header class="dlg-h"><h2>عرض السعر <span class="num">${esc(q.number)}</span> ${statusChip(q.status)}</h2><button type="button" class="icon-btn" data-act="close" aria-label="إغلاق">×</button></header>
    <div class="dlg-b"><dl class="kv" style="margin-bottom:14px"><dt>العميل</dt><dd>${esc(q.customer || '—')}</dd>${q.customerPhone ? `<dt>الهاتف</dt><dd class="num">${esc(q.customerPhone)}</dd>` : ''}<dt>أُنشئ في</dt><dd class="num">${dt(q.createdAt)}</dd>${vu ? `<dt>صالح حتى</dt><dd class="num">${vu}</dd>` : ''}${q.approvedAt ? `<dt>اعتُمد في</dt><dd class="num">${dt(q.approvedAt)}</dd>` : ''}${q.notes ? `<dt>ملاحظات</dt><dd>${esc(q.notes)}</dd>` : ''}</dl>
    ${q.sample ? `<div class="banner warn" style="margin-bottom:12px">هذا العرض به بنود محسوبة من بيانات تجريبية.</div>` : ''}
    <div class="qlines">${L.map((l, i) => { const sp = lineSpec(l); return `<details class="qline" ${L.length === 1 ? 'open' : ''}><summary><span class="num muted">${i + 1}</span><span><b>${esc(l.productName)}</b><span class="t-sub">${Q(l.quantity)} ${esc(l.unitLabel)}${sp ? ' — ' + esc(sp) : ''}</span></span><span>${money(l.result.actualPrice)}</span></summary><div class="qline-b">${ticketHTML(l.result, l.summary, { title: 'تفاصيل البند', sub: 'لقطة وقت الحفظ — لا تتغير بتغيير الأسعار', manualReason: l.override && l.override.reason })}</div></details>`; }).join('')}</div>
    <div class="final" style="border-radius:12px;margin-top:14px"><div><small>إجمالي العرض${L.length > 1 ? ` (${L.length} بنود)` : ''}</small><div class="big">${money(T.price)}</div></div>${T.costKnown && canCost() ? `<div class="kpis"><div><small>التكلفة</small><b>${money(T.cost)}</b></div><div><small>الربح</small><b class="${neg ? 'neg' : ''}">${money(T.profit)}</b></div><div><small>الهامش</small><b class="${neg ? 'neg' : ''}"><span class="num">${fmtNum(T.marginPct, 1)}٪</span></b></div></div>` : ''}</div>
    <p class="small muted" style="margin:8px 0 0">كل بند مُقرّب حسب سياسة منتجه، والإجمالي مجموع البنود بدون تقريب إضافي.${canCost() ? ' التكلفة والربح لا يظهران في ملف العميل.' : ''}${q.createdBy && S.names[q.createdBy] ? ' سجّله: ' + esc(S.names[q.createdBy]) + '.' : ''}</p>
    <div id="verifyOut" style="margin-top:12px"></div></div>
    <footer class="dlg-f">${canExport() ? `<button class="btn primary" data-act="qPdf" data-id="${id}">تنزيل PDF للعميل</button><button class="btn" data-act="qHtml" data-id="${id}">نسخة للطباعة</button>` : ''}<button class="btn" data-act="qVerify" data-id="${id}">التحقق من إعادة الحساب</button>${canQ() ? `<button class="btn" data-act="qDup" data-id="${id}">نسخ بالأسعار الحالية</button>${q.status === 'draft' ? `<button class="btn" data-act="qEdit" data-id="${id}">تعديل بيانات العميل</button>` : ''}` : ''}${canW() && q.status === 'draft' ? `<button class="btn" data-act="qApprove" data-id="${id}">اعتماد</button><button class="btn ghost danger" data-act="qDel" data-id="${id}">حذف المسودة</button>` : ''}</footer></div>`);
}
function verifyQuote(id) {
  // Re-runs the CURRENT engine on each line's saved inputs + saved pricing snapshot and compares EVERY field of the result with the saved result (nested values, component costs, warnings, override-related prices). Never changes the saved quotation.
  const q = S.quotes[id]; const L = qLines(q); const VOL = new Set(['verifiedAt', 'calculatedAt', 'timestamp', 'engineVersion']);
  const flat = (v, p, o) => {
    if (v === null || v === undefined) o[p] = '';
    else if (v instanceof E.D) o[p] = v.toString();
    else if (Array.isArray(v)) { o[p + '#len'] = String(v.length); v.forEach((x, i) => flat(x, `${p}[${i}]`, o)); }
    else if (typeof v === 'object') Object.keys(v).forEach(k => { if (!VOL.has(k)) flat(v[k], p ? `${p}.${k}` : k, o); });
    else o[p] = String(v);
    return o;
  };
  const bad = [], part = []; let full = 0;
  L.forEach((l, i) => {
    const tag = `البند ${i + 1} (${(l && l.productName) || '—'})`;
    if (!l || !l.inputs || !l.snapshot || !l.result || !Object.keys(l.result).length) { part.push(`${tag}: بيانات الحساب المحفوظة غير كاملة (عرض قديم أو تالف)، لذلك لا يمكن التحقق منه.`); return; }
    let r; try { r = E.calculate(l.inputs, l.snapshot); } catch (e) { part.push(`${tag}: تعذر تشغيل الحساب على اللقطة المحفوظة.`); return; }
    const a = flat(r, '', {}), b = flat(l.result, '', {}); const diff = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]);
    if (diff.length) {
      const txt = diff.slice(0, 6).map(k => `${k || '(الجذر)'} (محفوظ: ${b[k] ?? '—'} | المحسوب الآن: ${a[k] ?? '—'})`).join('، ') + (diff.length > 6 ? ` و${diff.length - 6} حقولاً أخرى` : ''), sv = l.result.engineVersion;
      if (sv === E.ENGINE_VERSION) bad.push(`${tag}: ${txt}`);
      else part.push(`${tag}: ${sv ? 'حُسب بإصدار المحرك ' + sv + ' والإصدار الحالي ' + E.ENGINE_VERSION : 'إصدار المحرك الذي حُسب به غير مسجّل'}، وتوجد فروق (${txt}). لا يمكن الجزم بأنها خطأ لأن نسخة المحرك القديمة غير متوفرة.`);
    } else full++;
  });
  const eng = `<p class="small muted" style="margin:6px 0 0">يعتمد التحقق على نسخة محرك الحساب الحالية (${esc(String(E.ENGINE_VERSION))}). لو حُسب العرض بنسخة أقدم من المحرك قد تظهر فروق لا تعني خطأً في السعر المحفوظ.</p>`;
  $('#verifyOut').innerHTML = `<p class="small muted" style="margin:0 0 6px">سعر العرض المحفوظ يُعاد إنتاجه من مدخلاته ولقطة الأسعار المحفوظة معه، ولا يتأثر بتغيّر الأسعار أو الإعدادات بعد حفظه. الفحص التالي يقارنه بمحرك الحساب الحالي:</p>` + (bad.length ? `<div class="banner err"><b>تم اكتشاف اختلاف.</b> إعادة الحساب من اللقطة المحفوظة أعطت نتيجة مختلفة في: ${bad.map(esc).join(' | ')}.${part.length ? '<br>وبنود لم يمكن التحقق منها: ' + part.map(esc).join(' | ') : ''}</div>`
    : part.length ? `<div class="banner warn"><b>تحقق جزئي فقط.</b> تم التحقق بالكامل من ${full} من ${L.length} بند. ${part.map(esc).join(' | ')}</div>`
      : `<div class="banner info"><b>مطابق بالكامل.</b> إعادة حساب ${L.length > 1 ? 'كل البنود' : 'العرض'} من المدخلات واللقطة المحفوظة أعطت نفس كل حقول النتيجة (التكاليف والمضاعف والتقريب والسعر والربح والتحذيرات).</div>`) + eng +
    `<p class="small" style="margin:10px 0 2px"><b>إعادة التسعير بأسعار اليوم (للمقارنة فقط):</b></p><p class="small muted" style="margin:0">${esc(currentFor(q))}</p>`;
}
function currentFor(q) {
  let sum = new E.D(0); const fails = [];
  qLines(q).forEach(l => {
    const p = S.products[l.productId]; if (!p) { fails.push(`${l.productName}: المنتج لم يعد موجوداً`); return; }
    const r = E.calculate(l.inputs, buildCfg(p, l.inputs));
    if (!r.ok) fails.push(`${l.productName}: ${(r.errors[0] || {}).message}`); else sum = sum.plus(r.actualPrice);
  });
  if (fails.length) return 'بالإعدادات الحالية لا يمكن حساب: ' + fails.join(' | ');
  return `للمقارنة فقط — بالأسعار الحالية سيكون الإجمالي ${fmtNum(sum.toString())} ${S.settings.currency || ''} (العرض المحفوظ لم يتغير).`;
}
async function approveQuote(id) {
  if (!await confirmBox('اعتماد هذا العرض؟ بعد الاعتماد لا يمكن حذفه أو تعديل بياناته.', 'اعتماد', false)) return;
  const q = clone(S.quotes[id]); q.status = 'approved'; q.approvedAt = nowISO(); q.approvedBy = S.me || null;
  try { await put('quotes', id, q); await audit('approve', 'quotes', id, q.number, { status: 'draft' }, { status: 'approved' }); toast('تم الاعتماد'); openQuote(id); } catch (e) { toast(dbErrMsg(e), 'err'); }
}
async function deleteQuote(id) {
  const q = S.quotes[id]; if (q.status !== 'draft') return;
  if (!await confirmBox(`حذف المسودة ${esc(q.number)} نهائياً؟`, 'حذف')) return;
  try { await remove('quotes', id); await audit('delete', 'quotes', id, q.number, { number: q.number, total: qTotals(q).price }, null); closeDlg(); toast('تم الحذف'); } catch (e) { toast(dbErrMsg(e), 'err'); }
}
async function duplicateQuote(id) {
  const q = S.quotes[id];
  if (S.draft.lines.length && !await confirmBox(`العرض الجاري في الحاسبة به ${S.draft.lines.length} بند. استبداله ببنود العرض ${esc(q.number)}؟`, 'استبدال', false)) return;
  const lines = qLines(q).map(l => {
    const p = S.products[l.productId];
    const ui = clone(l.uiInputs || {}); ui.useManual = false; ui.manualPrice = ''; ui.manualReason = '';
    const inp = engineInput(ui); const cfg = buildCfg(p || null, inp); const res = E.calculate(inp, cfg);
    return { lineId: uid(), productId: l.productId, productName: p ? p.name : l.productName, quantity: inp.quantity, unitLabel: p ? (p.unitLabel || '') : l.unitLabel, sample: p ? !!p.sample : !!l.sample,
      inputs: inp, uiInputs: ui, snapshot: p ? snapshotCfg(cfg, inp) : null, summary: p ? summaryOf(p, inp, cfg) : (l.summary || []), result: res, override: null };
  });
  S.draft = { lines, customer: q.customer || '', customerPhone: q.customerPhone || '', notes: q.notes || '', validDays: q.validDays || '' };
  S.calc = { productId: S.calc.productId, inputs: {} }; saveDraft();
  closeDlg(); go('calc');
  const bad = lines.filter(l => !l.result.ok).length;
  toast(bad ? `تم النسخ بالأسعار الحالية. ${bad} بند يحتاج مراجعة.` : 'تم النسخ بالأسعار الحالية، بدون الأسعار اليدوية');
}
function editQuoteInfo(id) {
  const q = S.quotes[id]; if (!q || q.status !== 'draft') return;
  const sections = [{ fields: [{ k: 'customer', l: 'العميل' }, { k: 'customerPhone', l: 'هاتف العميل' }, { k: 'validDays', l: 'صلاحية العرض (أيام)', t: 'int' }, { k: 'notes', l: 'ملاحظات تظهر للعميل', t: 'textarea' }] }];
  editDialog({ title: `بيانات العرض ${q.number}`, sections, vals: { customer: q.customer, customerPhone: q.customerPhone, validDays: q.validDays, notes: q.notes },
    onSave: async v => {
      const { errs, n } = V(); n(v.validDays, 'صلاحية العرض', { int: 1, pos: 1 }); if (errs.length) return errs;
      const before = { customer: q.customer, customerPhone: q.customerPhone, validDays: q.validDays, notes: q.notes };
      const doc = { ...clone(S.quotes[id]), ...v, validDays: E.norm(v.validDays) };
      await put('quotes', id, doc); await audit('update', 'quotes', id, q.number, before, v);
      setTimeout(() => openQuote(id), 0); return [];
    } });
}

/* ====== ملف العميل: PDF ونسخة للطباعة ====== */
const QD_CSS = `
.qd-page{width:794px;height:1123px;box-sizing:border-box;padding:46px 52px 80px;background:#fff;color:#1A2630;font-family:"Readex Pro",Tahoma,"Segoe UI",Arial,sans-serif;direction:rtl;position:relative;font-size:13px;line-height:1.6;overflow:hidden;text-align:right}
.qd-page,.qd-page *{letter-spacing:normal;box-sizing:border-box}
.qd-page .n{direction:ltr;unicode-bidi:isolate;font-variant-numeric:tabular-nums}
.qd-top{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;padding-bottom:16px;border-bottom:3px solid #0B6B7C}
.qd-org b{display:block;font-size:22px;font-weight:600;line-height:1.35}
.qd-org span{display:block;font-size:12px;color:#5A6872}
.qd-title{text-align:left;flex:none}
.qd-title h1{margin:0;font-size:28px;font-weight:600;color:#0B6B7C;line-height:1.2}
.qd-title .n{font-size:13px;color:#5A6872}
.qd-meta{display:flex;flex-wrap:wrap;gap:10px 40px;padding:14px 0 18px}
.qd-meta span{display:block;font-size:11px;color:#7A8890}
.qd-meta b{font-weight:500;font-size:14px}
.qd-t{width:100%;border-collapse:collapse}
.qd-t th{background:#EAF2F4;color:#2F4450;font-weight:500;font-size:12px;padding:8px 10px;text-align:right;border-bottom:1px solid #C9D7DB}
.qd-t td{padding:10px;border-bottom:1px solid #E3E9EA;vertical-align:top}
.qd-t th:nth-child(n+3),.qd-t td:nth-child(n+3){text-align:left;white-space:nowrap}
.qd-t td.i{color:#7A8890;width:30px}
.qd-t td b{font-weight:500}
.qd-t .s{display:block;font-size:11.5px;color:#5A6872}
.qd-t .u{font-size:11px;color:#7A8890}
.qd-tail{padding-top:16px}
.qd-sum{display:flex;justify-content:space-between;align-items:baseline;gap:20px;margin-right:auto;width:320px;padding:12px 18px;background:#0B6B7C;color:#fff;border-radius:6px}
.qd-sum b{font-size:20px;font-weight:600}
.qd-sum .c{font-size:12px;font-weight:400}
.qd-approx{font-size:11px;color:#7A8890;margin:6px 0 0;text-align:left}
.qd-block{margin-top:18px}
.qd-block h3{margin:0 0 4px;font-size:12.5px;font-weight:600;color:#2F4450}
.qd-block p{margin:0;white-space:pre-line;font-size:12.5px;color:#33434D}
.qd-cont{font-size:12px;color:#5A6872;padding-bottom:10px;border-bottom:2px solid #0B6B7C;margin-bottom:12px}
.qd-foot{position:absolute;left:52px;right:52px;bottom:30px;display:flex;justify-content:space-between;gap:16px;font-size:10.5px;color:#7A8890;border-top:1px solid #E3E9EA;padding-top:8px}
.qd-wm{position:absolute;top:42%;left:0;right:0;text-align:center;font-size:46px;font-weight:600;color:rgba(179,38,30,.14);transform:rotate(-22deg)}
`;
function injectQdCss() { if (document.getElementById('qd-css')) return; const s = document.createElement('style'); s.id = 'qd-css'; s.textContent = QD_CSS; document.head.appendChild(s); }
const colorsTxt = n => { const x = Number(E.norm(n)); return x === 1 ? 'لون واحد' : x === 2 ? 'لونان' : `${x} ${x <= 10 ? 'ألوان' : 'لوناً'}`; };
function lineSpec(l) {
  const s = l.snapshot || {}, i = l.inputs || {}, out = [];
  if (i.variant) out.push(i.variant);
  if (s.paper) out.push(s.paper.name);
  if (s.machine && i.colorsFront) out.push(i.sides === '2' ? `طباعة وجهين (${colorsTxt(i.colorsFront)} / ${colorsTxt(i.colorsBack)})` : `طباعة وجه واحد (${colorsTxt(i.colorsFront)})`);
  const fin = (i.finishing || []).map(f => ((s.finishingOps || {})[f.opId] || {}).name).filter(Boolean);
  if (fin.length) out.push(fin.join('، '));
  return out.join(' — ');
}
function fmtUnit(v) { const p = E.parse(v); if (p.state !== 'ok') return '—'; return p.d.toDecimalPlaces(2).eq(p.d) ? fmtNum(v, 2) : fmtNum(v, 3); }
function qdParts(q) {
  const L = qLines(q), T = qTotals(q), st = S.settings, cur = q.currency || st.currency || '';
  let approx = false;
  const rows = L.map((l, i) => {
    const u = E.parse(l.result.unitPrice); if (u.state === 'ok' && !u.d.toDecimalPlaces(3).eq(u.d)) approx = true;
    const sp = lineSpec(l);
    return `<tr><td class="i"><span class="n">${i + 1}</span></td><td><b>${esc(l.productName)}</b>${sp ? `<span class="s">${esc(sp)}</span>` : ''}</td><td><span class="n">${fmtNum(l.quantity, 0)}</span> <span class="u">${esc(l.unitLabel)}</span></td><td><span class="n">${fmtUnit(l.result.unitPrice)}</span></td><td><span class="n">${fmtNum(l.result.actualPrice)}</span></td></tr>`;
  });
  const vu = validUntil(q);
  const head = `<div class="qd-head"><div class="qd-top"><div class="qd-org">${st.orgName ? `<b>${esc(st.orgName)}</b>` : ''}${[st.orgAddress, st.orgPhone, st.orgExtra].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}</div><div class="qd-title"><h1>عرض سعر</h1><span class="n">${esc(q.number)}</span></div></div>
    <div class="qd-meta"><div><span>العميل</span><b>${esc(q.customer || '—')}</b></div>${q.customerPhone ? `<div><span>الهاتف</span><b class="n">${esc(q.customerPhone)}</b></div>` : ''}<div><span>التاريخ</span><b class="n">${dateOnly(q.createdAt)}</b></div>${vu ? `<div><span>صالح حتى</span><b class="n">${vu}</b></div>` : ''}</div></div>`;
  const thead = `<thead><tr><th>#</th><th>البيان</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي${cur ? ' (' + esc(cur) + ')' : ''}</th></tr></thead>`;
  const tail = `<div class="qd-tail"><div class="qd-sum"><span>الإجمالي</span><b><span class="n">${fmtNum(T.price)}</span>${cur ? ` <span class="c">${esc(cur)}</span>` : ''}</b></div>${approx ? '<p class="qd-approx">سعر الوحدة مقرّب للعرض؛ الإجمالي هو المعتمد.</p>' : ''}${q.notes ? `<div class="qd-block"><h3>ملاحظات</h3><p>${esc(q.notes)}</p></div>` : ''}${st.quoteTerms ? `<div class="qd-block"><h3>الشروط</h3><p>${esc(st.quoteTerms)}</p></div>` : ''}</div>`;
  const cont = `<div class="qd-cont">عرض سعر <span class="n">${esc(q.number)}</span> — تابع</div>`;
  const foot = (i, n) => `<div class="qd-foot"><span>${esc([st.orgName, st.orgPhone].filter(Boolean).join(' — '))}</span><span>صفحة <span class="n">${i}</span> من <span class="n">${n}</span></span></div>`;
  const wm = L.some(l => l.sample) ? '<div class="qd-wm">تجريبي — ليس سعراً معتمداً</div>' : '';
  return { head, thead, rows, tail, cont, foot, wm };
}
function qdPages(q, host) {
  const P = qdParts(q);
  let chunks = [P.rows], tailOnNew = false;
  if (host) {
    host.innerHTML = `<div class="qd-page" style="height:auto">${P.head}<table class="qd-t">${P.thead}<tbody>${P.rows.join('')}</tbody></table>${P.tail}${P.cont}</div>`;
    const pg = host.firstElementChild;
    const hH = pg.querySelector('.qd-head').offsetHeight, thH = pg.querySelector('thead').offsetHeight, tH = pg.querySelector('.qd-tail').offsetHeight, cH = pg.querySelector('.qd-cont').offsetHeight + 12;
    const rH = $$('tbody tr', pg).map(r => r.offsetHeight);
    if (hH > 0) {
      const AV = 1123 - 46 - 80 - 16;
      chunks = []; let cur = [], used = hH + thH;
      P.rows.forEach((r, i) => { if (cur.length && used + rH[i] > AV) { chunks.push(cur); cur = []; used = cH + thH; } cur.push(r); used += rH[i]; });
      chunks.push(cur);
      if (used + tH > AV) {
        // لا نترك الإجمالي وحده في صفحة: ننقل آخر بندين معه
        const last = chunks[chunks.length - 1];
        if (last.length > 2) chunks.push(last.splice(last.length - 2, 2)); else tailOnNew = true;
      }
    }
  }
  const n = chunks.length + (tailOnNew ? 1 : 0);
  const page = (inner, i) => `<div class="qd-page">${P.wm}${inner}${P.foot(i, n)}</div>`;
  const pages = chunks.map((c, i) => page(`${i === 0 ? P.head : P.cont}<table class="qd-t">${P.thead}<tbody>${c.join('')}</tbody></table>${!tailOnNew && i === chunks.length - 1 ? P.tail : ''}`, i + 1));
  if (tailOnNew) pages.push(page(`${P.cont}${P.tail}`, n));
  return pages;
}
async function saveBlob(filename, blob) {
  if (!downloads) { toast('تنزيل الملفات غير متاح في هذا العرض. افتح الصفحة المنشورة.', 'err'); return false; }
  try { await downloads.save({ filename, data: blob }); toast('تم حفظ الملف'); return true; }
  catch (e) { if (e && e.code === 'declined') return false; toast(e && e.code === 'rate_limited' ? 'انتظر قليلاً ثم أعد المحاولة' : 'تعذر حفظ الملف', 'err'); return false; }
}
let pdfBusy = false;
async function quotePDF(id) {
  const q = S.quotes[id]; if (!q || pdfBusy) return;
  if (typeof html2canvas === 'undefined' || !window.jspdf) { toast('مكتبة PDF لم تُحمّل. استخدم «نسخة للطباعة» ثم احفظها PDF من المتصفح.', 'err'); return; }
  if (!downloads) { toast('تنزيل الملفات غير متاح في هذا العرض. افتح الصفحة المنشورة.', 'err'); return; }
  pdfBusy = true;
  const btn = document.querySelector('[data-act="qPdf"]'); if (btn) { btn.disabled = true; btn.textContent = 'جارِ إنشاء PDF…'; }
  const host = document.createElement('div'); host.id = 'qd-host'; host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:absolute;left:-30000px;top:0;width:794px;background:#fff';
  document.body.appendChild(host);
  try {
    try { await Promise.all([document.fonts.load('400 14px "Readex Pro"'), document.fonts.load('600 14px "Readex Pro"')]); } catch (e) { }
    const pages = qdPages(q, host);
    const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    for (let i = 0; i < pages.length; i++) {
      host.innerHTML = pages[i];
      const canvas = await html2canvas(host.firstElementChild, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false,
        onclone: d => { const h = d.getElementById('qd-host'); if (h) { h.style.position = 'fixed'; h.style.left = '0px'; h.style.top = '0px'; } } });
      if (i) pdf.addPage();
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297);
    }
    pdf.setProperties({ title: `عرض سعر ${q.number}` });
    if (await saveBlob(`عرض-سعر-${q.number}.pdf`, pdf.output('blob'))) await audit('export', 'quotes', id, `PDF ${q.number}`, null, null);
  } catch (e) { toast('تعذر إنشاء PDF. استخدم «نسخة للطباعة» ثم احفظها PDF من المتصفح.', 'err'); }
  finally { host.remove(); pdfBusy = false; const b = document.querySelector('[data-act="qPdf"]'); if (b) { b.disabled = false; b.textContent = 'تنزيل PDF للعميل'; } }
}
async function quoteHTML(id) {
  const q = S.quotes[id]; if (!q) return;
  const P = qdParts(q);
  const doc = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>عرض سعر ${esc(q.number)}</title><style>${FONT_FACE_CSS()}</style><style>${QD_CSS}
body{margin:0;background:#E7ECED}.qd-page{height:auto;min-height:1123px;margin:20px auto;box-shadow:0 4px 24px rgba(0,0,0,.12)}.qd-foot{position:static;margin-top:28px}
.qd-hint{max-width:794px;margin:16px auto 0;padding:0 8px;font-family:Tahoma,sans-serif;color:#4F5F69;font-size:13px;direction:rtl}
@media print{@page{size:A4;margin:12mm}body{background:#fff}.qd-hint{display:none}.qd-page{width:auto;min-height:0;margin:0;padding:0;box-shadow:none}.qd-t tr{break-inside:avoid}.qd-t thead{display:table-header-group}}
</style></head><body><p class="qd-hint">لحفظه PDF: اطبع الصفحة (Ctrl+P على الكمبيوتر، أو مشاركة ثم طباعة على الهاتف) واختر «حفظ كـ PDF».</p><div class="qd-page">${P.wm}${P.head}<table class="qd-t">${P.thead}<tbody>${P.rows.join('')}</tbody></table>${P.tail}${P.foot(1, 1).replace(/<span>صفحة.*<\/span><\/div>$/, '</div>')}</div></body></html>`;
  if (await saveBlob(`عرض-سعر-${q.number}.html`, new Blob([doc], { type: 'text/html' }))) await audit('export', 'quotes', id, `نسخة طباعة ${q.number}`, null, null);
}

/* ====== السجل ====== */
const ACTION = { create: 'إضافة', update: 'تعديل', delete: 'حذف', import: 'استيراد', export: 'تصدير', override: 'سعر يدوي', approve: 'اعتماد', settings: 'إعدادات', backup: 'نسخة احتياطية' };
const ENTITY = { database: 'قاعدة البيانات', users: 'حساب', products: 'منتج', papers: 'ورق', machines: 'ماكينة', finishing: 'تشطيب', tables: 'جدول أسعار', rounding: 'سياسة تقريب', quotes: 'عرض سعر', settings: 'الإعدادات', excel: 'Excel' };
PAGES.audit = {
  render() {
    const rows = Object.values(S.audit).flatMap(d => (d.entries || []).map((e, i) => ({ ...e, id: d.day + i }))).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return head('سجل التعديلات', 'كل تغيير في الأسعار والقواعد والاستيراد والأسعار اليدوية، بمن قام به ومتى. يُعرض آخر 90 يوم نشاط.') +
      listTable({ page: 'audit', rows, empty: '<b>السجل فارغ</b>ستظهر هنا كل التعديلات بمجرد البدء.',
        filters: { opts: [['', 'كل الأنواع'], ...Object.entries(ENTITY)], fn: f => r => r.entity === f },
        cols: [
          { k: 'at', l: 'الوقت', v: r => r.at, h: r => `<span class="num small">${dt(r.at)}</span>` },
          { k: 'by', l: 'بواسطة', v: r => S.names[r.by] || '', h: r => esc(r.by ? (r.by === S.me ? 'أنت' : (S.names[r.by] || 'مستخدم آخر')) : '—') },
          { k: 'act', l: 'العملية', v: r => ACTION[r.action] || r.action, h: r => chip(ACTION[r.action] || r.action, r.action === 'delete' ? 'err' : r.action === 'override' ? 'warn' : '') },
          { k: 'ent', l: 'النوع', v: r => ENTITY[r.entity] || r.entity, h: r => esc(ENTITY[r.entity] || r.entity) },
          { k: 'label', l: 'العنصر', v: r => r.label + ' ' + (r.reason || ''), h: r => esc(r.label) + (r.reason ? `<span class="t-sub">السبب: ${esc(r.reason)}</span>` : '') },
          { k: 'd', l: '', h: r => (r.before || r.after) ? `<details><summary class="small" style="cursor:pointer">التفاصيل</summary>${r.before ? `<div class="small muted">قبل</div><pre class="diff">${esc(r.before)}</pre>` : ''}${r.after ? `<div class="small muted">بعد</div><pre class="diff">${esc(r.after)}</pre>` : ''}</details>` : '' }] });
  },
  async after() {
    if (!userCap || S.namesPending) return;
    const ids = [...new Set(Object.values(S.audit).flatMap(d => (d.entries || []).map(e => e.by)).filter(x => x && x !== S.me && !(x in S.names)))];
    if (!ids.length) return;
    S.namesPending = true;
    try { const ps = await userCap.profiles(ids); ids.forEach(i => { S.names[i] = (ps[i] && ps[i].name) || ''; }); } catch (e) { ids.forEach(i => { S.names[i] = ''; }); }
    S.namesPending = false; schedule();
  },
};

/* ====== الإعدادات ====== */
const PREF_SECTIONS = [{ title: 'عام', fields: [
  { k: 'orgName', l: 'اسم المطبعة' }, { k: 'currency', l: 'العملة', req: 1, ph: 'مثل: ج.م', hint: 'تظهر بجوار كل المبالغ وتُحفظ مع كل عرض سعر' },
  { k: 'quotePrefix', l: 'بادئة رقم عرض السعر', ph: 'Q' },
  { k: 'lowMarginPct', l: 'تنبيه إذا قل هامش الربح عن (٪)', t: 'num', hint: 'اختياري. بدون قيمة لا يظهر هذا التنبيه' }] },
  { title: 'بيانات تظهر في ملف عرض السعر للعميل', hint: 'التكلفة والربح لا يظهران أبداً في ملف العميل.', fields: [
  { k: 'orgPhone', l: 'الهاتف' }, { k: 'orgAddress', l: 'العنوان' }, { k: 'orgExtra', l: 'سطر إضافي', ph: 'مثل: السجل التجاري أو البطاقة الضريبية' },
  { k: 'defaultValidDays', l: 'صلاحية العرض الافتراضية (أيام)', t: 'int', hint: 'اختياري. يمكن تغييرها لكل عرض' },
  { k: 'quoteTerms', l: 'الشروط', t: 'textarea', ph: 'مثل: الأسعار لا تشمل النقل. مدة التنفيذ تُحدد عند التأكيد.' }] }];
PAGES.prefs = {
  render() {
    return head('الإعدادات', '') + `<form class="panel" id="prefsForm" novalidate><div class="panel-b">${sectionsHTML(PREF_SECTIONS, S.settings)}<div class="form-errs" id="prefErrs" role="alert"></div>${canW() ? `<div class="actions" style="margin-top:14px"><button class="btn primary" type="submit">حفظ الإعدادات</button></div>` : ''}</div></form>
    ${isPortable() ? `<div class="panel" style="margin-top:18px"><div class="panel-h"><h2>ملف قاعدة البيانات</h2></div><div class="panel-b small"><dl class="kv"><dt>الملف</dt><dd>${esc(PDB.fileName)}</dd><dt>الحفظ</dt><dd>${PDB.handle ? 'تلقائي بعد كل تعديل' : 'يدوي: اضغط «حفظ الآن» ثم استبدل الملف القديم'}</dd><dt>آخر حفظ</dt><dd>${PDB.lastSaved ? dt(PDB.lastSaved.toISOString()) : '—'}</dd></dl>
      <p>لنقل البرنامج لجهاز آخر: انسخ ملف البرنامج وملف قاعدة البيانات معاً، ثم افتح البرنامج على الجهاز الجديد واختر «فتح ملف قاعدة البيانات». البيانات مشفّرة ولا تُفتح إلا بحساب صحيح.</p>
      <div class="actions"><button class="btn" data-act="saveNow">حفظ الآن</button><button class="btn" data-act="backup">تنزيل نسخة احتياطية</button></div></div></div>
      <div class="panel" style="margin-top:18px"><div class="panel-h"><h2>نقل البيانات من النسخة الأونلاين</h2></div><div class="panel-b small"><p style="margin-top:0">في النسخة الأونلاين افتح «استيراد وتصدير Excel» واضغط «تصدير ملف نقل»، ثم اختر الملف هنا. سيستبدل الأسعار والإعدادات والعروض الحالية، ولا يغيّر الحسابات.</p><input type="file" accept=".json,application/json" data-transfer="1" aria-label="اختيار ملف النقل"></div></div>`
    : `<div class="panel" style="margin-top:18px"><div class="panel-h"><h2>الصلاحيات</h2></div><div class="panel-b small"><p style="margin-top:0">الصفحة خاصة بك حتى تشاركها. عند المشاركة من زر المشاركة:</p><dl class="kv"><dt>المالك والمحرر</dt><dd>تعديل كل الأسعار والقواعد واعتماد العروض.</dd><dt>المساهم</dt><dd>عرض الأسعار والعروض فقط بدون تعديل.</dd><dt>المشاهد والمعلق</dt><dd>لا يرى بيانات التكلفة والأسعار.</dd></dl><p style="margin-bottom:0">صلاحيتك الآن: <b>${S.canWrite ? 'تعديل' : 'عرض فقط'}</b>. الصلاحيات مفروضة من الخادم، وليس فقط بإخفاء الأزرار.</p></div></div>`}`;
  },
};
async function savePrefs(form) {
  const v = readForm(form, PREF_SECTIONS); const { errs, n, req } = V();
  req(v.currency, 'العملة'); n(v.lowMarginPct, 'حد الهامش'); n(v.defaultValidDays, 'صلاحية العرض', { int: 1, pos: 1 });
  const box = $('#prefErrs');
  if (errs.length) { box.innerHTML = `<div class="banner err"><ul style="margin:0">${errs.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>`; return; }
  const before = clone(S.settings); const doc = { ...S.settings, ...v, updatedAt: nowISO(), updatedBy: S.me || null };
  try { if (db && !S.canWrite) { const pe = new Error('permission'); pe.code = 'permission-denied'; throw pe; } if (db) await db.doc('config/settings').set(doc); S.settings = doc; if (isPortable()) schedulePersist(); await audit('settings', 'settings', 'settings', 'الإعدادات العامة', before, doc); toast('تم حفظ الإعدادات'); renderShell(); render(true); }
  catch (e) { box.innerHTML = `<div class="banner err">${esc(dbErrMsg(e))}</div>`; }
}

/* ====== Excel ====== */
const PAPER_HEAD = ['المعرف', 'الاسم', 'النوع', 'الجرام', 'العرض (سم)', 'الطول (سم)', 'وحدة السعر', 'أفرخ الرزمة', 'المورد', 'السعر', 'ساري من', 'سبب السعر'];
const TABLE_HEAD = ['الكمية', 'المتغير', 'السعر'];
const UNIT_IN = { 'فرخ': 'sheet', 'رزمة': 'ream', 'كيلو': 'kg', 'كيلوجرام': 'kg', 'كجم': 'kg', sheet: 'sheet', ream: 'ream', kg: 'kg' };
const tiersTxt = t => (t || []).map(x => `${E.norm(x.from)}-${E.norm(x.to)}=${E.norm(x.value)}`).join(' | ');
function sheet(rows) { const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = (rows[0] || []).map((_, i) => ({ wch: Math.min(40, Math.max(10, ...rows.slice(0, 50).map(r => String(r[i] ?? '').length + 2))) })); return ws; }
function needX() { if (typeof XLSX === 'undefined') { toast('مكتبة Excel لم تُحمّل. تحقق من الاتصال وأعد فتح الصفحة.', 'err'); return false; } return true; }
function newWb() { const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] }; return wb; }
async function saveFile(filename, wb) {
  if (!downloads) { toast('تنزيل الملفات غير متاح في هذا العرض. افتح الصفحة المنشورة.', 'err'); return false; }
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  try { await downloads.save({ filename, data: new Blob([buf]) }); toast('تم حفظ الملف'); return true; }
  catch (e) { if (e && e.code === 'declined') return false; toast(e && e.code === 'rate_limited' ? 'انتظر قليلاً ثم أعد المحاولة' : 'تعذر حفظ الملف', 'err'); return false; }
}
async function exportAll() {
  if (!needX()) return;
  const wb = newWb(); const cur = S.settings.currency || '';
  XLSX.utils.book_append_sheet(wb, sheet([['Print Calc — تصدير البيانات'], ['تاريخ التصدير', dt(nowISO())], ['العملة', cur], ['إصدار المحرك', E.ENGINE_VERSION], ['ملاحظة', 'العناصر المعلّمة «تجريبي» ليست أسعاراً معتمدة. الأرقام محفوظة كنصوص للحفاظ على الدقة.']]), 'معلومات');
  XLSX.utils.book_append_sheet(wb, sheet([[...PAPER_HEAD.slice(0, 9), 'نشط', 'تجريبي', 'السعر الساري', 'ساري من', 'ملاحظات'], ...Object.values(S.papers).sort(byName).map(p => { const e = E.effectivePaperPrice(p, today()); return [p.id, p.name, p.grade || '', E.norm(p.gsm), E.norm(p.widthCm), E.norm(p.heightCm), E.UNIT_LABEL[p.unit] || '', E.norm(p.sheetsPerUnit), p.supplier || '', p.active === false ? 'لا' : 'نعم', p.sample ? 'نعم' : '', e ? E.norm(e.price) : '', e ? e.effectiveFrom : '', p.notes || '']; })]), 'الورق');
  XLSX.utils.book_append_sheet(wb, sheet([['معرف الورق', 'اسم الورق', 'السعر', 'الوحدة', 'ساري من', 'السبب', 'تاريخ الإدخال'], ...Object.values(S.papers).sort(byName).flatMap(p => (p.prices || []).map(x => [p.id, p.name, E.norm(x.price), E.UNIT_LABEL[p.unit] || '', x.effectiveFrom, x.reason || '', dt(x.createdAt)]))]), 'سجل أسعار الورق');
  XLSX.utils.book_append_sheet(wb, sheet([['المعرف', 'الاسم', 'الطريقة', 'قاعدة الزنكات', 'سعر الزنك', 'تجهيز الزنكات', 'عدد ثابت', 'أساس الطباعة', 'السعر', 'حساب الألف', 'قيمة الشريحة', 'الشرائح', 'لكل لون', 'معامل الظهر', 'تجهيز الطباعة', 'حد أدنى', 'رسوم إضافية', 'نشط'], ...Object.values(S.machines).sort(byName).map(m => { const p = m.plateRule || {}, r = m.printRule || {}; return [m.id, m.name, m.method || '', E.PLATE_MODES[p.mode] || '', E.norm(p.perPlate), E.norm(p.setup), E.norm(p.fixedCount), E.PRINT_BASES[r.basis] || '', E.norm(r.rate), r.thousandRounding || '', r.tierPriceType || '', tiersTxt(r.tiers), r.perColor ? 'نعم' : 'لا', E.norm(r.backFactor), E.norm(r.setup), E.norm(r.minCharge), (r.extras || []).map(x => x.name + '=' + E.norm(x.amount)).join(' | '), m.active === false ? 'لا' : 'نعم']; })]), 'الماكينات');
  XLSX.utils.book_append_sheet(wb, sheet([['المعرف', 'الاسم', 'الطريقة', 'ثابت لكل طلب', 'لكل فرخ', 'لكل وحدة', 'لكل مرة', 'حد أدنى', 'التكرار', 'أساس الشرائح', 'قيمة الشريحة', 'الشرائح', 'نشط'], ...Object.values(S.finishing).sort(byName).map(o => [o.id, o.name, o.method || '', E.norm(o.fixed), E.norm(o.perSheet), E.norm(o.perUnit), E.norm(o.perOperation), E.norm(o.minCharge), o.repeatMode || '', o.tierBasis || '', o.tierPriceType || '', tiersTxt(o.tiers), o.active === false ? 'لا' : 'نعم'])]), 'التشطيبات');
  XLSX.utils.book_append_sheet(wb, sheet([['المعرف', 'الاسم', 'الكود', 'التصنيف', 'الوحدة', 'النظام', 'الجدول', 'البنود', 'المعامل', 'سياسة التقريب', 'أقل سعر', 'نشط'], ...Object.values(S.products).sort(byName).map(p => [p.id, p.name, p.code || '', p.category || '', p.unitLabel || '', E.STRATEGIES[p.strategy] || '', (S.tables[p.tableId] || {}).name || '', Object.keys(p.components || {}).filter(k => p.components[k]).join(', '), E.norm(p.multiplier), (S.rounding[p.roundingPolicyId] || {}).name || '', E.norm(p.minPrice), p.active === false ? 'لا' : 'نعم'])]), 'المنتجات');
  XLSX.utils.book_append_sheet(wb, sheet([['معرف الجدول', 'اسم الجدول', 'نوع السعر', 'معنى القيمة', ...TABLE_HEAD], ...Object.values(S.tables).sort(byName).flatMap(t => (t.entries || []).map(e => [t.id, t.name, t.priceType || '', t.valueType || '', E.norm(e.qty), e.variant || '', E.norm(e.price)]))]), 'جداول الأسعار');
  XLSX.utils.book_append_sheet(wb, sheet([['المعرف', 'الاسم', 'الطريقة', 'المقدار', 'الشرائح'], ...Object.values(S.rounding).sort(byName).map(r => [r.id, r.name, E.ROUND_MODES[r.mode] || '', E.norm(r.increment), (r.bands || []).map(b => `${E.norm(b.upTo) || '∞'}:${E.norm(b.increment)}:${b.direction}`).join(' | ')])]), 'سياسات التقريب');
  XLSX.utils.book_append_sheet(wb, sheet([['رقم العرض', 'التاريخ', 'العميل', 'الحالة', 'البند', 'المنتج', 'الكمية', 'تكلفة الإنتاج', 'المقترح', 'سعر البيع', 'يدوي', 'الربح', 'الهامش ٪', 'إجمالي العرض', 'تجريبي'], ...Object.values(S.quotes).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).flatMap(q => qLines(q).map((l, i) => [q.number, dt(q.createdAt), q.customer || '', (STATUS[q.status] || [q.status])[0], i + 1, l.productName, E.norm(l.quantity), l.result.productionCost || '', l.result.finalSuggested || '', l.result.actualPrice, l.override ? 'نعم' : '', l.result.profit || '', l.result.marginPct ? Number(l.result.marginPct).toFixed(2) : '', qTotals(q).price, l.sample ? 'نعم' : '']))]), 'عروض الأسعار');
  if (await saveFile(`print-calc-${today()}.xlsx`, wb)) await audit('export', 'excel', '', 'تصدير كل البيانات', null, null);
}
async function downloadTemplate(kind) {
  if (!needX()) return;
  const wb = newWb();
  if (kind === 'papers') {
    XLSX.utils.book_append_sheet(wb, sheet([PAPER_HEAD]), 'الورق');
    XLSX.utils.book_append_sheet(wb, sheet([['العمود', 'الشرح'], ['المعرف', 'اتركه فارغاً لإضافة ورق جديد. لتحديث ورق موجود انسخ المعرف من ملف التصدير.'], ['الاسم', 'مطلوب. لا يتكرر.'], ['وحدة السعر', 'مطلوب: فرخ أو رزمة أو كيلو'], ['أفرخ الرزمة', 'مطلوب إذا كانت الوحدة رزمة'], ['الجرام / العرض / الطول', 'مطلوبة إذا كانت الوحدة كيلو'], ['السعر', 'اختياري. إذا كُتب يُضاف كسعر جديد في سجل الأسعار (ولا يُستبدل السعر القديم).'], ['ساري من', 'مطلوب مع السعر، بصيغة 2026-10-28'], ['سبب السعر', 'اختياري'], ['ملاحظة', 'المعادلات غير مقبولة: اكتب القيم فقط. أي سطر به خطأ يمنع حفظ الملف كله.']]), 'تعليمات');
  } else {
    XLSX.utils.book_append_sheet(wb, sheet([TABLE_HEAD]), 'بنود الجدول');
    XLSX.utils.book_append_sheet(wb, sheet([['العمود', 'الشرح'], ['الكمية', 'مطلوب، عدد صحيح أكبر من صفر'], ['المتغير', 'اختياري، مثل المقاس أو الخامة. يجب أن يطابق ما يُختار في الحاسبة'], ['السعر', 'مطلوب، حسب «نوع السعر» في الجدول (إجمالي أو للوحدة)'], ['ملاحظة', 'الاستيراد يستبدل كل بنود الجدول المختار. لا يُسمح بتكرار نفس الكمية والمتغير.']]), 'تعليمات');
  }
  await saveFile(kind === 'papers' ? 'قالب-الورق.xlsx' : 'قالب-جدول-الأسعار.xlsx', wb);
}
const cellStr = v => v instanceof Date ? `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}` : String(v ?? '').trim();
async function readImport(file) {
  const st = S.ui.imp; st.rows = null; st.fileErr = null; st.fileName = file.name;
  if (typeof XLSX === 'undefined') { st.fileErr = 'مكتبة Excel لم تُحمّل. تحقق من الاتصال وأعد فتح الصفحة.'; return; }
  if (!/\.xlsx$/i.test(file.name)) { st.fileErr = 'الملف يجب أن يكون بصيغة ‎.xlsx'; return; }
  if (file.size > 5 * 1024 * 1024) { st.fileErr = 'حجم الملف أكبر من 5 ميجابايت'; return; }
  let wb;
  try { wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellFormula: true, cellDates: true, bookVBA: false }); } catch (e) { st.fileErr = 'تعذرت قراءة الملف. تأكد أنه ملف Excel سليم.'; return; }
  const want = st.type === 'papers' ? 'الورق' : 'بنود الجدول';
  const ws = wb.Sheets[want] || wb.Sheets[wb.SheetNames[0]];
  st.sheetNote = wb.Sheets[want] ? '' : `لم توجد ورقة باسم «${want}»؛ قُرئت الورقة الأولى «${wb.SheetNames[0]}».`;
  const formulaRows = new Set();
  Object.keys(ws).forEach(a => { if (a[0] !== '!' && ws[a] && ws[a].f) formulaRows.add(XLSX.utils.decode_cell(a).r); });
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
  const heads = (aoa[0] || []).map(h => String(h).trim());
  const need = st.type === 'papers' ? ['الاسم', 'وحدة السعر'] : ['الكمية', 'السعر'];
  const miss = need.filter(h => !heads.includes(h));
  if (miss.length) { st.fileErr = `أعمدة مطلوبة غير موجودة: ${miss.join('، ')}. استخدم القالب.`; return; }
  const col = h => heads.indexOf(h);
  const rows = [];
  aoa.slice(1).forEach((r, i) => {
    if (!r.some(c => cellStr(c) !== '')) return;
    const get = h => col(h) >= 0 ? cellStr(r[col(h)]) : '';
    const obj = {}; (st.type === 'papers' ? PAPER_HEAD : TABLE_HEAD).forEach(h => obj[h] = get(h));
    rows.push({ n: i + 2, d: obj, cells: r, errs: formulaRows.has(i + 1) ? ['السطر يحتوي على معادلة؛ اكتب القيم فقط'] : [] });
  });
  if (!rows.length) { st.fileErr = 'الملف لا يحتوي أي سطور بيانات'; return; }
  st.heads = heads;
  st.type === 'papers' ? validatePaperRows(rows) : validateTableRows(rows);
  st.rows = rows;
}
function vnum(errs, v, label, o = {}) { const p = E.parse(v); if (p.state === 'empty') { if (o.req) errs.push(`${label} مطلوب`); return; } if (p.state === 'invalid') { errs.push(`${label} ليس رقماً`); return; } if (o.int && !p.d.isInteger()) errs.push(`${label} يجب أن يكون عدداً صحيحاً`); if (o.pos ? p.d.lte(0) : p.d.lt(0)) errs.push(`${label} ${o.pos ? 'يجب أن يكون أكبر من صفر' : 'لا يمكن أن يكون سالباً'}`); }
function validatePaperRows(rows) {
  const names = new Map(), ids = new Set();
  rows.forEach(r => {
    const d = r.d, e = r.errs;
    if (!d['الاسم']) e.push('الاسم مطلوب');
    const unit = UNIT_IN[d['وحدة السعر']];
    if (!unit) e.push('وحدة السعر يجب أن تكون: فرخ أو رزمة أو كيلو');
    if (unit === 'ream') vnum(e, d['أفرخ الرزمة'], 'أفرخ الرزمة', { req: 1, int: 1, pos: 1 });
    ['الجرام', 'العرض (سم)', 'الطول (سم)'].forEach(h => vnum(e, d[h], h, { pos: 1, req: unit === 'kg' }));
    if (d['السعر']) { vnum(e, d['السعر'], 'السعر', { pos: 1 }); if (!/^\d{4}-\d{2}-\d{2}$/.test(E.norm(d['ساري من']).replace(/\//g, '-'))) e.push('«ساري من» مطلوب بصيغة 2026-10-28'); }
    if (d['المعرف']) {
      if (!S.papers[d['المعرف']]) e.push('المعرف غير موجود في البيانات الحالية');
      if (ids.has(d['المعرف'])) e.push('المعرف مكرر في الملف'); ids.add(d['المعرف']);
      r.action = 'update';
    } else {
      if (d['الاسم'] && !uniqueName('papers', d['الاسم'], null)) e.push('يوجد ورق بنفس الاسم؛ أضف المعرف لتحديثه');
      r.action = 'create';
    }
    if (d['الاسم']) { if (names.has(d['الاسم'])) e.push(`الاسم مكرر في السطر ${names.get(d['الاسم'])}`); else names.set(d['الاسم'], r.n); }
    if (d['المعرف'] && d['الاسم'] && !uniqueName('papers', d['الاسم'], d['المعرف'])) e.push('الاسم مستخدم لورق آخر');
  });
}
function validateTableRows(rows) {
  const seen = new Map();
  rows.forEach(r => {
    const d = r.d, e = r.errs;
    vnum(e, d['الكمية'], 'الكمية', { req: 1, int: 1, pos: 1 }); vnum(e, d['السعر'], 'السعر', { req: 1 });
    const k = E.norm(d['الكمية']) + '|' + d['المتغير'];
    if (seen.has(k)) e.push(`مكرر مع السطر ${seen.get(k)}`); else seen.set(k, r.n);
    r.action = 'create';
  });
}
async function applyImport() {
  const st = S.ui.imp; const rows = st.rows || [];
  if (!rows.length || rows.some(r => r.errs.length)) return;
  if (st.type === 'table' && !S.tables[st.tableId]) { toast('اختر الجدول', 'err'); return; }
  const msg = st.type === 'papers' ? `سيتم حفظ ${rows.length} سطر من «${esc(st.fileName)}». الأسعار تُضاف كسجلات جديدة ولا تُستبدل القديمة.` : `سيتم استبدال كل بنود الجدول «${esc(S.tables[st.tableId].name)}» بـ ${rows.length} سطر.`;
  if (!await confirmBox(msg, 'تأكيد الاستيراد', false)) return;
  let done = 0, added = 0, updated = 0, prices = 0;
  try {
    if (st.type === 'papers') {
      for (const r of rows) {
        const d = r.d; const id = d['المعرف'] || uid(); const prev = S.papers[id] ? clone(S.papers[id]) : { active: true, prices: [] };
        const doc = { ...prev, name: d['الاسم'], grade: d['النوع'], gsm: E.norm(d['الجرام']), widthCm: E.norm(d['العرض (سم)']), heightCm: E.norm(d['الطول (سم)']), unit: UNIT_IN[d['وحدة السعر']], sheetsPerUnit: E.norm(d['أفرخ الرزمة']), supplier: d['المورد'] };
        doc.prices = [...(prev.prices || [])];
        if (d['السعر']) { const from = E.norm(d['ساري من']).replace(/\//g, '-'); if (!doc.prices.some(p => p.effectiveFrom === from && E.norm(p.price) === E.norm(d['السعر']))) { doc.prices.push({ price: E.norm(d['السعر']), effectiveFrom: from, reason: d['سبب السعر'] || `استيراد: ${st.fileName}`, createdAt: nowISO(), by: S.me || null }); prices++; } }
        const before = S.papers[id] ? clone(S.papers[id]) : null;
        await put('papers', id, { ...doc, id, version: ((before && before.version) || 0) + 1, createdAt: (before && before.createdAt) || nowISO(), updatedAt: nowISO(), updatedBy: S.me || null });
        before ? updated++ : added++; done++;
      }
    } else {
      const t = clone(S.tables[st.tableId]); t.entries = rows.map(r => ({ qty: E.norm(r.d['الكمية']), variant: r.d['المتغير'], price: E.norm(r.d['السعر']) }));
      await saveEntity('tables', st.tableId, t, `${t.name}: استيراد ${rows.length} بند`, `استيراد: ${st.fileName}`); done = rows.length;
    }
    await audit('import', st.type === 'papers' ? 'papers' : 'tables', st.tableId || '', `استيراد ${st.fileName}`, null, st.type === 'papers' ? { added, updated, prices } : { rows: rows.length }, '');
    toast(`تم الاستيراد: ${done} سطر`); S.ui.imp = { type: st.type, tableId: st.tableId }; render(true);
  } catch (e) {
    toast(`${dbErrMsg(e)} — حُفظ ${done} من ${rows.length} قبل حدوث الخطأ.`, 'err');
    await audit('import', 'excel', '', `استيراد غير مكتمل ${st.fileName}`, null, { done, total: rows.length }, '');
  }
}
async function errorReport() {
  if (!needX()) return;
  const st = S.ui.imp; const wb = newWb();
  const H = st.type === 'papers' ? PAPER_HEAD : TABLE_HEAD;
  XLSX.utils.book_append_sheet(wb, sheet([['رقم السطر', ...H, 'الأخطاء'], ...st.rows.map(r => [r.n, ...H.map(h => r.d[h]), r.errs.join(' — ') || 'سليم'])]), 'تقرير الأخطاء');
  await saveFile('تقرير-أخطاء-الاستيراد.xlsx', wb);
}
PAGES.excel = {
  render() {
    const st = S.ui.imp; const tables = Object.values(S.tables).sort(byName);
    const rows = st.rows || []; const bad = rows.filter(r => r.errs.length).length;
    const preview = st.fileErr ? `<div class="banner err" style="margin-top:14px">${esc(st.fileErr)}</div>` : rows.length ? `
      ${st.sheetNote ? `<div class="banner warn" style="margin-top:14px">${esc(st.sheetNote)}</div>` : ''}
      <div class="banner ${bad ? 'err' : 'info'}" style="margin-top:14px">${bad ? `<b>${bad} سطر به أخطاء من ${rows.length}.</b> لن يُحفظ أي شيء حتى تصحح الملف وترفعه مرة أخرى.` : `<b>كل السطور سليمة (${rows.length}).</b> راجع المعاينة ثم أكد الاستيراد.`}</div>
      <div class="tbl-wrap" style="margin-top:10px;max-height:420px;overflow:auto;border:1px solid var(--line-2);border-radius:8px"><table class="tbl"><thead><tr><th>السطر</th>${st.type === 'papers' ? '<th>الإجراء</th><th>الاسم</th><th>الوحدة</th><th>السعر</th><th>ساري من</th>' : '<th>الكمية</th><th>المتغير</th><th>السعر</th>'}<th>الحالة</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td class="num">${r.n}</td>${st.type === 'papers' ? `<td>${r.action === 'update' ? 'تحديث' : 'إضافة'}</td><td>${esc(r.d['الاسم'])}</td><td>${esc(r.d['وحدة السعر'])}</td><td>${raw(r.d['السعر'])}</td><td>${raw(r.d['ساري من'])}</td>` : `<td>${raw(r.d['الكمية'])}</td><td>${esc(r.d['المتغير'])}</td><td>${raw(r.d['السعر'])}</td>`}<td>${r.errs.length ? `<span class="err-t small">${r.errs.map(esc).join('<br>')}</span>` : '<span class="ok-t">سليم</span>'}</td></tr>`).join('')}</tbody></table></div>
      <div class="actions" style="margin-top:12px"><button class="btn primary" data-act="impApply" ${bad || (st.type === 'table' && !st.tableId) ? 'disabled' : ''}>تأكيد الاستيراد</button><button class="btn" data-act="impReport">تنزيل تقرير الأخطاء</button><button class="btn ghost" data-act="impClear">إلغاء</button></div>` : '';
    return head('استيراد وتصدير Excel', 'Excel وسيلة لتبادل البيانات فقط؛ النظام يعمل بدونه. لا تُنفذ أي معادلات أو ماكرو من الملفات المرفوعة.') +
      `<div class="stack"><div class="panel"><div class="panel-h"><h2>تصدير</h2></div><div class="panel-b"><p class="small muted" style="margin-top:0">ملف واحد يحتوي: الورق وسجل أسعاره، الماكينات، التشطيبات، المنتجات، جداول الأسعار، سياسات التقريب، وعروض الأسعار. لا يحتوي كلمات مرور أو بيانات دخول.</p><div class="actions"><button class="btn primary" data-act="exportAll">تصدير كل البيانات</button>${canW() ? '<button class="btn" data-act="transferExport">تصدير ملف نقل</button>' : ''}<button class="btn" data-act="tpl" data-k="papers">قالب الورق</button><button class="btn" data-act="tpl" data-k="table">قالب جدول الأسعار</button></div></div></div>
      ${canW() ? `<div class="panel"><div class="panel-h"><h2>استيراد</h2></div><div class="panel-b"><div class="grid2">
        <div class="fld"><label for="impType">نوع البيانات</label><select id="impType" data-imp="type"><option value="papers" ${st.type === 'papers' ? 'selected' : ''}>الورق وأسعاره</option><option value="table" ${st.type === 'table' ? 'selected' : ''}>بنود جدول أسعار</option></select></div>
        ${st.type === 'table' ? `<div class="fld"><label for="impTable">الجدول المستهدف</label><select id="impTable" data-imp="tableId"><option value="">— اختر —</option>${tables.map(t => `<option value="${t.id}" ${st.tableId === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>${tables.length ? '' : '<small class="hint">أنشئ الجدول أولاً من صفحة جداول الأسعار.</small>'}</div>` : ''}
        <div class="fld wide"><label for="impFile">ملف ‎.xlsx</label><div class="drop"><input type="file" id="impFile" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" data-imp="file"><small class="hint">الحد الأقصى 5 ميجابايت. استخدم القالب لضمان أسماء الأعمدة الصحيحة.</small></div></div></div>${preview}</div></div>` : ''}</div>`;
  },
};

/* ====== بيانات تجريبية ====== */
async function sampleAdd() {
  if (!await confirmBox('إضافة منتج وورق وماكينة وتشطيب وسياسة تقريب بأرقام اصطناعية للتجربة؟ كلها معلّمة «تجريبي» ويمكن حذفها بزر واحد.', 'إضافة', false)) return;
  const T = 'مثال تجريبي — ';
  const r = uid(), pa = uid(), m = uid(), f = uid(), p = uid();
  try {
    await saveEntity('rounding', r, { name: T + 'لأعلى لأقرب وحدة', mode: 'up_unit', sample: true }, 'بيانات تجريبية');
    await saveEntity('papers', pa, { name: T + 'ورق', unit: 'sheet', gsm: '100', widthCm: '70', heightCm: '100', active: true, sample: true, prices: [{ price: '1', effectiveFrom: today(), reason: 'رقم اصطناعي للتجربة', createdAt: nowISO() }] }, 'بيانات تجريبية');
    await saveEntity('machines', m, { name: T + 'ماكينة', method: 'تجربة', active: true, sample: true, plateRule: { mode: 'per_color_per_side', perPlate: '10' }, printRule: { basis: 'per_1000_sheets', rate: '100', thousandRounding: 'ceil', perColor: true, backFactor: '1' } }, 'بيانات تجريبية');
    await saveEntity('finishing', f, { name: T + 'قص', fixed: '10', perSheet: '0.01', repeatMode: 'variable', active: true, sample: true, tiers: [] }, 'بيانات تجريبية');
    await saveEntity('products', p, { name: T + 'منتج', unitLabel: 'قطعة', strategy: 'detailed', components: { paper: true, plates: true, printing: true, finishing: true }, allowedMachines: [m], allowedFinishing: [f], requiredFinishing: [], extras: [], multiplier: '1.5', roundingPolicyId: r, active: true, sample: true }, 'بيانات تجريبية');
    S.calc = { productId: p, inputs: { quantity: '1000', paperId: pa, paperSheets: '260', sides: '1', colorsFront: '4', machineId: m } };
    toast('تمت إضافة المثال. جرّبه في الحاسبة.'); go('calc');
  } catch (e) { toast(dbErrMsg(e), 'err'); }
}
async function sampleDel() {
  if (!await confirmBox('حذف كل العناصر المعلّمة «تجريبي» (المنتجات والورق والماكينات والتشطيبات والسياسات)؟ عروض الأسعار التجريبية المحفوظة تبقى في السجل معلّمة.', 'حذف')) return;
  try { for (const c of COLLS) for (const o of Object.values(S[c]).filter(x => x.sample)) { await remove(c, o.id); await audit('delete', c, o.id, o.name, o, null, 'حذف البيانات التجريبية'); } toast('تم حذف البيانات التجريبية'); }
  catch (e) { toast(dbErrMsg(e), 'err'); }
}

/* ====== الأحداث ====== */
async function onClick(e) {
  const nav = e.target.closest('[data-nav]');
  if (nav) { e.preventDefault(); if ($('#dlg').open) closeDlg(); go(nav.dataset.nav); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const { act, c, id, k, p } = b.dataset;
  switch (act) {
    case 'add': openEdit(c, null, b.dataset.cat === '1'); break;
    case 'edit': openEdit(c, id); break;
    case 'del': delEntity(c, id); break;
    case 'toggle': toggleEntity(c, id); break;
    case 'paperPrice': addPriceDialog(id); break;
    case 'close': closeDlg(); break;
    case 'rowAdd': { const f = FORM.sections.filter(Boolean).flatMap(s => s.fields).find(x => x.k === k); const tb = $(`[data-f="${k}"] tbody`, $('#dlg')); tb.insertAdjacentHTML('beforeend', rowHTML(f, null)); const inp = tb.lastElementChild.querySelector('input,select'); if (inp) inp.focus(); applyShow(); break; }
    case 'rowDel': b.closest('tr').remove(); applyShow(); break;
    case 'sort': { const cur = S.ui.sort[p]; S.ui.sort[p] = { k, d: cur && cur.k === k && cur.d === 'asc' ? 'desc' : 'asc' }; render(true); break; }
    case 'more': S.ui.limit[p] = (S.ui.limit[p] || 50) + 50; render(true); break;
    case 'lineAdd': addLine(); break;
    case 'exportQuotes': exportQuotes(); break;
    case 'transferExport': exportTransfer(); break;
    case 'authOpen': authOpen(); break;
    case 'authLast': authLast(); break;
    case 'authNew': showAuth('create'); break;
    case 'authStart': showAuth('start'); break;
    case 'authToLogin': showAuth('login'); break;
    case 'authRecover': showAuth('recover'); break;
    case 'authSaveNew': authSaveNew(); break;
    case 'logout': logout(); break;
    case 'saveNow': manualSave(); break;
    case 'backup': backupNow(); break;
    case 'userAdd': openUser(null); break;
    case 'userEdit': openUser(id); break;
    case 'userPass': userPassword(id); break;
    case 'userDel': userDelete(id); break;
    case 'myPass': myPassword(); break;
    case 'lineEdit': editLine(id); break;
    case 'lineDel': delLine(id); break;
    case 'lineEditCancel': S.calc = { productId: S.calc.productId, inputs: {} }; render(true); break;
    case 'draftSave': saveDraftQuote(); break;
    case 'draftClear': clearDraft(); break;
    case 'draftJump': { const d = $('#draftOut'); if (d && d.scrollIntoView) d.scrollIntoView({ block: 'start', behavior: 'smooth' }); const c = $('#d-customer'); if (c) c.focus({ preventScroll: true }); break; }
    case 'qPdf': quotePDF(id); break;
    case 'qHtml': quoteHTML(id); break;
    case 'qEdit': editQuoteInfo(id); break;
    case 'catPick': catPick(Number(b.dataset.i)); break;
    case 'calcReset': S.calc = { productId: S.calc.productId, inputs: {}, editLineId: S.calc.editLineId }; render(true); break;
    case 'openQuote': openQuote(id); break;
    case 'qVerify': verifyQuote(id); break;
    case 'qApprove': approveQuote(id); break;
    case 'qDel': deleteQuote(id); break;
    case 'qDup': duplicateQuote(id); break;
    case 'exportAll': exportAll(); break;
    case 'tpl': downloadTemplate(k); break;
    case 'impApply': applyImport(); break;
    case 'impReport': errorReport(); break;
    case 'impClear': S.ui.imp = { type: S.ui.imp.type, tableId: S.ui.imp.tableId }; render(true); break;
    case 'sampleAdd': sampleAdd(); break;
    case 'sampleDel': sampleDel(); break;
  }
}
async function onSubmit(e) {
  const f = e.target;
  if (f.dataset.auth) { e.preventDefault(); const a = f.dataset.auth; if (a === 'login') doLogin(f); else if (a === 'create') doCreate(f); else if (a === 'recover') doRecover(f); return; }
  if (f.id === 'calcForm') { e.preventDefault(); return; }
  if (f.id === 'prefsForm') { e.preventDefault(); if (canW()) savePrefs(f); return; }
  if (f.dataset.form === 'dlg' && FORM) {
    e.preventDefault();
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    try { const v = readForm($('#dlg'), FORM.sections); const errs = await FORM.onSave(v); if (errs && errs.length) showFormErrors(errs); else closeDlg(); }
    catch (err) { showFormErrors([dbErrMsg(err)]); }
    finally { if (btn.isConnected) btn.disabled = false; }
  }
}
let calcTimer = 0;
function onInput(e) {
  const t = e.target;
  if (t.dataset.search) { S.ui.q[t.dataset.search] = t.value; S.ui.limit[t.dataset.search] = 50; render(true); return; }
  if (t.id === 'catQ') { const l = $('#catList'); if (l) l.innerHTML = catListHTML(t.value); return; }
  if (t.closest('#dlg') && FORM) { applyShow(); return; }
  if (t.id === 'rtest') { applyShow(); return; }
  if (t.dataset.dmeta) { S.draft[t.dataset.dmeta] = t.value; saveDraft(); return; }
  if (t.closest('#calcForm') && !t.dataset.rerender) { clearTimeout(calcTimer); calcTimer = setTimeout(() => { readCalc(); renderCalcOut(); }, 120); }
}
async function onChange(e) {
  const t = e.target;
  if (t.dataset.filter) { S.ui.filter[t.dataset.filter] = t.value; render(true); return; }
  if (t.dataset.transfer && t.files && t.files[0]) { await importTransfer(t.files[0]); t.value = ''; return; }
  if (t.closest('#dlg') && FORM) { applyShow(); return; }
  if (t.dataset.imp) {
    const st = S.ui.imp;
    if (t.dataset.imp === 'type') { S.ui.imp = { type: t.value, tableId: st.tableId }; render(true); }
    else if (t.dataset.imp === 'tableId') { st.tableId = t.value; render(true); }
    else if (t.dataset.imp === 'file' && t.files[0]) { await readImport(t.files[0]); render(true); }
    return;
  }
  if (t.closest('#calcForm')) {
    if (t.dataset.product) { S.calc = { productId: t.value, inputs: {}, editLineId: S.calc.editLineId }; render(true); return; }
    if (!t.dataset.rerender) return; // حقول النص تُعالج من حدث الكتابة
    readCalc(); render(true); const el = t.id ? document.getElementById(t.id) : null; if (el) el.focus();
  }
}
document.addEventListener('DOMContentLoaded', init);


/* ====== النسخة المحمولة: قاعدة بيانات في ملف + حسابات ====== */
const PDB = { handle: null, fileName: '', file: null, dkRaw: null, dk: null, accounts: {}, dirty: false, saving: false, again: false, lastSaved: null, saveErr: '', fsa: typeof window.showOpenFilePicker === 'function' && typeof window.showSaveFilePicker === 'function', fails: 0, lockUntil: 0 };
const PA = { screen: 'start', err: '', msg: '', recovery: '', lastName: '' };
const ITER = 310000;
const TEnc = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null, TDec = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
function toB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function fromB64(s) { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
async function deriveKek(secret, salt, iter) {
  const base = await crypto.subtle.importKey('raw', TEnc.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function wrapDK(secret) {
  const salt = rnd(16), iv = rnd(12); const kek = await deriveKek(secret, salt, ITER);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, kek, PDB.dkRaw);
  return { salt: toB64(salt), iter: ITER, iv: toB64(iv), ct: toB64(new Uint8Array(ct)) };
}
async function unwrapDK(w, secret) {
  const kek = await deriveKek(secret, fromB64(w.salt), w.iter);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(w.iv) }, kek, fromB64(w.ct)));
}
const importDK = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function gz(u8) { if (typeof CompressionStream === 'undefined') return null; return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); }
async function gunz(u8) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }
async function encPayload(obj) {
  let data = TEnc.encode(JSON.stringify(obj)), z = false;
  const c = await gz(data); if (c) { data = c; z = true; }
  const iv = rnd(12); const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, PDB.dk, data);
  return { iv: toB64(iv), gz: z, ct: toB64(new Uint8Array(ct)) };
}
async function decPayload(p) {
  let data = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(p.iv) }, PDB.dk, fromB64(p.ct)));
  if (p.gz) data = await gunz(data);
  return JSON.parse(TDec.decode(data));
}
function makeRecoveryKey() { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; const r = rnd(25); let s = ''; r.forEach((b, i) => { s += A[b % A.length]; if (i % 5 === 4 && i < 24) s += '-'; }); return s; }
const normUser = u => String(u || '').trim().toLowerCase();
const normRec = k => String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(.{5})(?=.)/g, '$1-');

/* تخزين مؤشر آخر ملف ونسخة أمان داخل المتصفح */
function idb() { return new Promise((res, rej) => { const r = indexedDB.open('matba3ty-local', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function idbSet(k, v) { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }
async function idbGet(k) { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction('kv', 'readonly'); const q = t.objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }

function innerSnapshot() { return { accounts: PDB.accounts, drafts: PDB.drafts || {}, meta: PDB.meta || {}, data: { settings: S.settings, products: S.products, papers: S.papers, machines: S.machines, finishing: S.finishing, tables: S.tables, rounding: S.rounding, quotes: S.quotes, audit: S.audit } }; }
function loadInner(inner) {
  PDB.accounts = inner.accounts || {}; PDB.drafts = inner.drafts || {}; PDB.meta = inner.meta || {};
  const d = inner.data || {};
  S.settings = d.settings || {};
  ['products', 'papers', 'machines', 'finishing', 'tables', 'rounding', 'quotes', 'audit'].forEach(k => { S[k] = d[k] || {}; });
}
let persistTimer = 0, persistQueued = null, persistTail = Promise.resolve();
function schedulePersist() { if (!PDB.dk) return; PDB.dirty = true; PDB.seq = (PDB.seq || 0) + 1; updateSaveStatus(); clearTimeout(persistTimer); persistTimer = setTimeout(() => { persistNow(); }, 450); }
// Single serialized write queue. A request made while a write is running waits for it, then writes the latest state; the promise resolves only after that write ends (true = written, false = failed).
function persistNow() {
  clearTimeout(persistTimer);
  if (!PDB.dk || !PDB.file) return Promise.resolve(false);
  if (persistQueued) return persistQueued;
  const run = persistTail.then(() => { persistQueued = null; return doPersist(); });
  persistQueued = run; persistTail = run.catch(() => { });
  return run;
}
async function doPersist() {
  if (!PDB.dk || !PDB.file) return false;
  const mySeq = PDB.seq || 0; PDB.saving = true; updateSaveStatus();
  try {
    PDB.file.payload = await encPayload(innerSnapshot()); PDB.file.savedAt = nowISO();
    const text = JSON.stringify(PDB.file);
    try { await idbSet('backup:' + PDB.file.dbId, text); PDB.localBackupErr = false; } catch (e) { PDB.localBackupErr = true; }
    if (PDB.handle) { const w = await PDB.handle.createWritable(); await w.write(text); await w.close(); PDB.lastSaved = new Date(); if ((PDB.seq || 0) === mySeq) PDB.dirty = false; }
    else PDB.pending = text;
    PDB.saveErr = ''; return true;
  } catch (e) { PDB.dirty = true; PDB.saveErr = 'تعذر الكتابة في ملف قاعدة البيانات. تأكد أن الفلاشة أو المجلد ما زال متصلاً، ثم اضغط «حفظ الآن».'; toast(PDB.saveErr, 'err'); return false; }
  finally { PDB.saving = false; updateSaveStatus(); }
}
function downloadText(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }
async function manualSave() {
  if (!(await persistNow())) { updateSaveStatus(); return false; }
  if (!PDB.handle && PDB.pending) { downloadText(PDB.fileName || 'PrintCalc.printcalc', PDB.pending); PDB.dirty = false; PDB.lastSaved = new Date(); updateSaveStatus(); toast('تم تنزيل الملف المحدّث. استبدل به الملف القديم في الفلاشة.'); }
  else if (PDB.handle) toast('تم الحفظ');
  return true;
}
function saveStatusHTML() {
  if (S.mode !== 'portable' || !PDB.dk) return '';
  const st = PDB.saveErr ? `<span class="dot local"></span>لم يُحفظ` : PDB.saving ? `<span class="dot local"></span>جارِ الحفظ…` : PDB.dirty ? `<span class="dot local"></span>${PDB.handle ? 'تغييرات لم تُحفظ بعد' : 'يحتاج حفظ يدوي'}` : `<span class="dot"></span>محفوظ${PDB.lastSaved ? ' ' + pad(PDB.lastSaved.getHours()) + ':' + pad(PDB.lastSaved.getMinutes()) : ''}`;
  return `<div id="saveStatus">${st}<div class="small" style="opacity:.8;margin-top:2px;word-break:break-all"><bdi>${esc(PDB.fileName || '')}</bdi></div>${(PDB.dirty && !PDB.handle) || PDB.saveErr ? '<button class="btn sm" data-act="saveNow" style="margin-top:6px">حفظ الآن</button>' : ''}</div>`;
}
function updateSaveStatus() { const el = $('#saveStatus'); if (el) el.outerHTML = saveStatusHTML() || '<div id="saveStatus"></div>'; }
window.addEventListener('beforeunload', e => { if (S.mode === 'portable' && PDB.dk && (PDB.dirty || PDB.saving)) { e.preventDefault(); e.returnValue = ''; } });

/* ====== شاشات الدخول ====== */
function showAuth(screen, extra) { Object.assign(PA, { screen, err: '', msg: '' }, extra || {}); $('.app').hidden = true; $('#auth').hidden = false; renderAuth(); }
function LOGO(n = 34) { return `<svg class="logomark" width="${Math.round(n * 8 / 7)}" height="${n}" viewBox="0 0 64 56" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M32 47C26 43.4 15.5 42.2 6.5 46V12.5C15 9 25.5 9.8 32 15.5"/><path d="M2.2 15V43.5"/><path d="M32 15.5V10Q32 7 35 7H56Q59 7 59 10V44Q59 47 56 47H35Q32 47 32 44Z"/><rect x="36.4" y="11.2" width="19.2" height="6.6" rx="1.4" stroke-width="2" fill="currentColor" fill-opacity=".15"/><rect x="36.4" y="23" width="3.6" height="3.6" rx="1" fill="currentColor" stroke="none"/><rect x="41.6" y="23" width="3.6" height="3.6" rx="1" fill="currentColor" stroke="none"/><rect x="46.8" y="23" width="3.6" height="3.6" rx="1" fill="currentColor" stroke="none"/><rect x="36.4" y="28.4" width="3.6" height="3.6" rx="1" fill="currentColor" stroke="none"/><rect x="41.6" y="28.4" width="3.6" height="3.6" rx="1" fill="currentColor" stroke="none"/><rect x="46.8" y="28.4" width="3.6" height="3.6" rx="1" fill="currentColor" stroke="none"/><rect x="36.4" y="33.8" width="3.6" height="3.6" rx="1" fill="currentColor" stroke="none"/><rect x="41.6" y="33.8" width="3.6" height="3.6" rx="1" fill="currentColor" stroke="none"/><rect x="46.8" y="33.8" width="3.6" height="3.6" rx="1" fill="currentColor" stroke="none"/><rect x="36.4" y="39.2" width="3.6" height="3.6" rx="1" fill="currentColor" stroke="none"/><rect x="41.6" y="39.2" width="3.6" height="3.6" rx="1" fill="currentColor" stroke="none"/><rect x="46.8" y="39.2" width="3.6" height="3.6" rx="1" fill="currentColor" stroke="none"/><rect x="52" y="23" width="3.6" height="3.6" rx="1" fill="currentColor" stroke="none"/><rect x="52" y="28.4" width="3.6" height="14.4" rx="1.2" fill="#F2A33A" stroke="none"/></svg>`; }
function authCard(inner) { return `<div class="auth-card"><div class="auth-brand"><span style="color:var(--accent)">${LOGO(46)}</span><div><b>Print Calc</b><small>نظام تسعير الطباعة — النسخة المحمولة</small></div></div>${inner}</div>`; }
const afld = (id, label, type = 'text', o = {}) => `<div class="fld"><label for="${id}">${label}</label><input type="${type}" id="${id}" name="${id}" ${o.ac ? `autocomplete="${o.ac}"` : ''} ${o.val ? `value="${esc(o.val)}"` : ''} ${o.ltr ? 'dir="ltr"' : ''}></div>`;
function renderAuth() {
  const box = $('#auth'); const err = PA.err ? `<div class="banner err" role="alert">${esc(PA.err)}</div>` : ''; const msg = PA.msg ? `<div class="banner info">${PA.msg}</div>` : '';
  const fsaNote = PDB.fsa ? '' : `<div class="banner warn small">هذا المتصفح لا يدعم الحفظ التلقائي في الملف. البرنامج سيعمل، لكن بعد كل جلسة اضغط «حفظ الآن» واستبدل الملف القديم. للحفظ التلقائي افتح البرنامج من Google Chrome أو Microsoft Edge.</div>`;
  let h = '';
  if (PA.screen === 'start') {
    h = `<h1>أهلاً بك</h1><p>البرنامج وقاعدة بياناته في ملفين تنقلهما معاً على فلاشة أو أي مجلد. لا يحتاج إنترنت ولا تثبيت.</p>${fsaNote}${err}
      <div class="stack">${PA.lastName ? `<button class="btn primary" data-act="authLast">متابعة: «${esc(PA.lastName)}»</button>` : ''}
      <button class="btn ${PA.lastName ? '' : 'primary'}" data-act="authOpen">فتح ملف قاعدة البيانات</button>
      <button class="btn" data-act="authNew">إنشاء قاعدة بيانات جديدة</button></div>`;
  } else if (PA.screen === 'login') {
    h = `<h1>تسجيل الدخول</h1><p class="small">الملف: <b>${esc(PDB.fileName)}</b></p>${fsaNote}${err}
      <form data-auth="login" class="stack" novalidate>${afld('a-user', 'اسم المستخدم', 'text', { ac: 'username' })}${afld('a-pass', 'كلمة المرور', 'password', { ac: 'current-password' })}
      <button class="btn primary" type="submit">دخول</button></form>
      <div class="auth-links"><button class="linkbtn" data-act="authStart">فتح ملف آخر</button><button class="linkbtn" data-act="authRecover">نسيت كلمة مرور المدير؟</button></div>`;
  } else if (PA.screen === 'create') {
    h = `<h1>قاعدة بيانات جديدة</h1><p>أنشئ حساب المدير. المدير له كل الصلاحيات ويقدر يضيف حسابات محدودة.</p>${err}
      <form data-auth="create" class="stack" novalidate>${afld('c-org', 'اسم المطبعة (اختياري)')}${afld('c-user', 'اسم المستخدم للدخول', 'text', { ac: 'username' })}${afld('c-pass', 'كلمة المرور (6 أحرف على الأقل)', 'password', { ac: 'new-password' })}${afld('c-pass2', 'تأكيد كلمة المرور', 'password', { ac: 'new-password' })}
      <button class="btn primary" type="submit">متابعة</button></form><div class="auth-links"><button class="linkbtn" data-act="authStart">رجوع</button></div>`;
  } else if (PA.screen === 'recovery') {
    h = `<h1>مفتاح الاسترداد</h1><p>البيانات محفوظة مشفّرة. لو نسيت كلمة مرور المدير، هذا المفتاح هو الطريقة الوحيدة لفتح الملف. <b>اكتبه واحتفظ به في مكان آمن</b>؛ لن يظهر مرة أخرى.</p>
      <div class="reckey" tabindex="0">${esc(PA.recovery)}</div>
      <label class="small" style="display:flex;gap:8px;align-items:center;margin:14px 0"><input type="checkbox" id="recOk"> كتبت المفتاح واحتفظت به</label>${err}
      <button class="btn primary" data-act="authSaveNew">${PDB.fsa ? 'اختيار مكان حفظ ملف قاعدة البيانات' : 'تنزيل ملف قاعدة البيانات'}</button>
      <p class="small muted" style="margin-bottom:0">${PDB.fsa ? 'احفظه في نفس الفلاشة أو المجلد الذي فيه البرنامج.' : 'سيُنزّل الملف إلى مجلد التنزيلات؛ انقله بجوار البرنامج.'}</p>`;
  } else if (PA.screen === 'recover') {
    h = `<h1>استرداد حساب المدير</h1><p>أدخل مفتاح الاسترداد وكلمة مرور جديدة للمدير.</p>${err}
      <form data-auth="recover" class="stack" novalidate>${afld('r-user', 'اسم مستخدم المدير')}${afld('r-key', 'مفتاح الاسترداد', 'text', { ltr: 1 })}${afld('r-pass', 'كلمة المرور الجديدة', 'password', { ac: 'new-password' })}${afld('r-pass2', 'تأكيد كلمة المرور', 'password', { ac: 'new-password' })}
      <button class="btn primary" type="submit">استرداد ودخول</button></form><div class="auth-links"><button class="linkbtn" data-act="authToLogin">رجوع</button></div>`;
  } else if (PA.screen === 'busy') h = `<h1>${esc(PA.msg || 'لحظة…')}</h1><p class="muted">جارِ فك التشفير والتحميل.</p>`;
  box.innerHTML = `<div class="auth">${authCard(h + (PA.screen !== 'busy' ? msg : ''))}</div>`;
  const f = box.querySelector('input:not([type=checkbox])'); if (f) f.focus();
}
async function portableBoot() {
  S.mode = 'portable';
  ['products', 'papers', 'machines', 'finishing', 'tables', 'rounding', 'quotes', 'audit', 'settings'].forEach(k => S.loaded[k] = true);
  downloads = { save: async ({ filename, data }) => { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); return { status: 'saved' }; } };
  if (!window.crypto || !crypto.subtle) { showAuth('start'); PA.err = 'هذا المتصفح لا يدعم التشفير المطلوب. استخدم Google Chrome أو Microsoft Edge.'; renderAuth(); return; }
  try { const h = PDB.fsa ? await idbGet('lastHandle') : null; if (h) { PDB.lastHandle = h; PA.lastName = h.name; } } catch (e) { }
  showAuth('start');
}
async function loadFileText(text, name, handle) {
  let obj; try { obj = JSON.parse(text); } catch (e) { obj = null; }
  if (!obj || obj.format !== 'matba3ty-db' || !obj.keys || !obj.payload) { showAuth('start', { err: 'هذا الملف ليس قاعدة بيانات Print Calc.' }); return; }
  if (Number(obj.version || 1) > 1) { showAuth('start', { err: 'هذا الملف من إصدار أحدث من البرنامج، لذلك لم يُفتح حتى لا يتضرر. استخدم نسخة أحدث من Print Calc.' }); return; }
  PDB.file = obj; PDB.fileName = name; PDB.handle = handle || null;
  if (handle) { try { await idbSet('lastHandle', handle); } catch (e) { } }
  showAuth('login');
}
async function authOpen() {
  if (PDB.fsa) {
    try { const [h] = await window.showOpenFilePicker({ multiple: false, types: [{ description: 'قاعدة بيانات Print Calc', accept: { 'application/json': ['.printcalc', '.matba3ty', '.json'] } }] }); const f = await h.getFile(); await loadFileText(await f.text(), f.name, h); }
    catch (e) { if (e && e.name !== 'AbortError') showAuth('start', { err: 'تعذر فتح الملف.' }); }
  } else {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.printcalc,.matba3ty,.json';
    inp.onchange = async () => { const f = inp.files[0]; if (f) await loadFileText(await f.text(), f.name, null); };
    inp.click();
  }
}
async function authLast() {
  const h = PDB.lastHandle; if (!h) return authOpen();
  try {
    let p = await h.queryPermission({ mode: 'readwrite' }); if (p !== 'granted') p = await h.requestPermission({ mode: 'readwrite' });
    if (p !== 'granted') { showAuth('start', { err: 'لم يُسمح بالوصول للملف.' }); return; }
    const f = await h.getFile(); await loadFileText(await f.text(), f.name, h);
  } catch (e) { showAuth('start', { err: 'لم يُعثر على الملف في مكانه السابق (ربما الفلاشة غير متصلة). افتحه يدوياً.', lastName: '' }); }
}
function authFail(msg) { PDB.fails++; if (PDB.fails >= 5) { PDB.lockUntil = Date.now() + 30000; PDB.fails = 0; } showAuth(PA.screen === 'busy' ? PA.back || 'login' : PA.screen, { err: msg }); }
async function doLogin(form) {
  if (Date.now() < PDB.lockUntil) { PA.err = 'محاولات كثيرة خاطئة. انتظر 30 ثانية.'; renderAuth(); return; }
  const u = normUser(form.querySelector('#a-user').value), pw = form.querySelector('#a-pass').value;
  const entry = Object.entries(PDB.file.keys).find(([id, k]) => id !== 'recovery' && k.username === u);
  showAuth('busy', { msg: 'جارِ الدخول…', back: 'login' });
  let raw = null; if (entry) { try { raw = await unwrapDK(entry[1].wrap, pw); } catch (e) { raw = null; } }
  if (!raw) { authFail('اسم المستخدم أو كلمة المرور غير صحيحة.'); return; }
  await openSession(raw, entry[0]);
}
async function openSession(raw, accId) {
  PDB.dkRaw = raw; PDB.dk = await importDK(raw);
  let inner; try { inner = await decPayload(PDB.file.payload); } catch (e) { PDB.dk = null; PDB.dkRaw = null; showAuth('login', { err: 'تعذر فك تشفير البيانات. قد يكون الملف تالفاً.' }); return false; }
  const acc = (inner.accounts || {})[accId];
  if (!acc || acc.active === false) { PDB.dk = null; PDB.dkRaw = null; showAuth('login', { err: 'هذا الحساب موقوف. تواصل مع المدير.' }); return false; }
  loadInner(inner); PDB.fails = 0;
  S.me = accId; S.role = acc.role; S.perms = acc.perms || {};
  enterApp(); return true;
}
function enterApp() {
  S.names = Object.fromEntries(Object.values(PDB.accounts).map(a => [a.id, a.name || a.username]));
  S.draft = loadDraft(); S.calc = { productId: '', inputs: {} };
  S.ui = { page: allowed(S.ui.page) ? S.ui.page : defaultPage(), q: {}, filter: {}, sort: {}, limit: {}, imp: { type: 'papers' } };
  PDB.dirty = false; PDB.lastSaved = PDB.lastSaved || null;
  $('#auth').hidden = true; $('.app').hidden = false; renderShell(); render(true);
}
async function doCreate(form) {
  const g = id => form.querySelector('#' + id).value.trim();
  const u = normUser(g('c-user')), name = u, p1 = form.querySelector('#c-pass').value, p2 = form.querySelector('#c-pass2').value;
  const errs = [];
  if (!u) errs.push('اسم المستخدم مطلوب');
  if (p1.length < 6) errs.push('كلمة المرور 6 أحرف على الأقل'); if (p1 !== p2) errs.push('كلمتا المرور غير متطابقتين');
  if (errs.length) { PA.err = errs.join(' — '); renderAuth(); return; }
  showAuth('busy', { msg: 'جارِ إنشاء قاعدة البيانات…', back: 'create' });
  PDB.dkRaw = rnd(32); PDB.dk = await importDK(PDB.dkRaw);
  const id = uid(), rec = makeRecoveryKey();
  PDB.drafts = {}; PDB.meta = {}; PDB.accounts = { [id]: { id, name, username: u, role: 'admin', perms: {}, active: true, createdAt: nowISO() } };
  PDB.file = { format: 'matba3ty-db', version: 1, dbId: uid(), createdAt: nowISO(), keys: { [id]: { username: u, wrap: await wrapDK(p1) }, recovery: { wrap: await wrapDK(rec.replace(/-/g, '')) } }, payload: null };
  PDB.handle = null; PDB.fileName = '';
  S.settings = { orgName: g('c-org'), currency: '' }; ['products', 'papers', 'machines', 'finishing', 'tables', 'rounding', 'quotes', 'audit'].forEach(k => { S[k] = {}; });
  S.me = id; S.role = 'admin'; S.perms = {};
  showAuth('recovery', { recovery: rec });
}
async function authSaveNew() {
  if (!$('#recOk').checked) { PA.err = 'أكّد أنك كتبت مفتاح الاسترداد أولاً.'; renderAuth(); return; }
  const suggested = `${(S.settings.orgName || 'PrintCalc').replace(/[\\/:*?"<>|]/g, '').trim() || 'PrintCalc'}.printcalc`;
  if (PDB.fsa) {
    try { const h = await window.showSaveFilePicker({ suggestedName: suggested, types: [{ description: 'قاعدة بيانات Print Calc', accept: { 'application/json': ['.printcalc'] } }] }); PDB.handle = h; PDB.fileName = h.name; try { await idbSet('lastHandle', h); } catch (e) { } }
    catch (e) { if (e && e.name === 'AbortError') return; PA.err = 'تعذر إنشاء الملف.'; renderAuth(); return; }
    await persistNow();
  } else { PDB.fileName = suggested; await persistNow(); downloadText(suggested, PDB.pending); }
  await audit('create', 'users', S.me, 'إنشاء قاعدة البيانات وحساب المدير', null, null);
  enterApp(); toast('تم إنشاء قاعدة البيانات');
}
async function doRecover(form) {
  const u = normUser(form.querySelector('#r-user').value), key = normRec(form.querySelector('#r-key').value).replace(/-/g, ''), p1 = form.querySelector('#r-pass').value, p2 = form.querySelector('#r-pass2').value;
  if (p1.length < 6 || p1 !== p2) { PA.err = 'كلمة المرور 6 أحرف على الأقل ويجب أن تتطابق.'; renderAuth(); return; }
  showAuth('busy', { msg: 'جارِ الاسترداد…', back: 'recover' });
  let raw = null; try { raw = await unwrapDK(PDB.file.keys.recovery.wrap, key); } catch (e) { raw = null; }
  if (!raw) { authFail('مفتاح الاسترداد غير صحيح.'); return; }
  PDB.dkRaw = raw; PDB.dk = await importDK(raw);
  let inner; try { inner = await decPayload(PDB.file.payload); } catch (e) { showAuth('recover', { err: 'تعذر فك تشفير البيانات.' }); return; }
  const acc = Object.values(inner.accounts || {}).find(a => a.username === u && a.role === 'admin');
  if (!acc) { PDB.dk = null; showAuth('recover', { err: 'لا يوجد مدير بهذا الاسم.' }); return; }
  acc.active = true;
  PDB.file.keys[acc.id] = { username: acc.username, wrap: await wrapDK(p1) };
  if (await openSession(raw, acc.id)) { PDB.accounts[acc.id].active = true; await audit('update', 'users', acc.id, `${acc.name}: استرداد كلمة المرور`, null, null); await persistNow(); toast('تم تعيين كلمة مرور جديدة'); }
}
async function logout() {
  if (PDB.dirty || PDB.saving) { if (!(await persistNow()) && !await confirmBox('تعذر حفظ آخر التغييرات (ومنها المسودة). الخروج الآن سيفقدها. هل تريد الخروج بدون حفظ؟', 'خروج بدون حفظ')) return; }
  if (PDB.dirty && !PDB.handle) { if (!await confirmBox('توجد تغييرات لم تُنزّل في ملف. الخروج بدون حفظ؟', 'خروج بدون حفظ')) return; }
  if ($('#dlg').open) closeDlg();
  PDB.dk = null; PDB.dkRaw = null; PDB.accounts = {}; PDB.drafts = {}; PDB.meta = {}; S.me = null; S.role = null; S.perms = {}; S.draft = emptyDraft(); S.calc = { productId: '', inputs: {} }; S.names = {}; FORM = null;
  ['products', 'papers', 'machines', 'finishing', 'tables', 'rounding', 'quotes', 'audit'].forEach(k => { S[k] = {}; }); S.settings = {};
  showAuth('login');
}

/* ====== الحسابات ====== */
const PERM_LABELS = { export: 'تصدير العروض (PDF وExcel)', seeCost: 'يرى التكلفة والربح', manualPrice: 'يعدّل الأسعار يدوياً في الطلب' };
const roleChip = a => a.role === 'admin' ? chip('مدير', 'acc') : chip('محدود');
PAGES.users = {
  render() {
    const rows = Object.values(PDB.accounts).sort((a, b) => (a.role === b.role ? String(a.name).localeCompare(String(b.name), 'ar') : a.role === 'admin' ? -1 : 1));
    return head('الحسابات', 'المدير له كل الصلاحيات. الحساب المحدود يرى الحاسبة وعروض الأسعار فقط، ويمكنك تحديد ما يُسمح له به.', `<button class="btn primary" data-act="userAdd">إضافة حساب</button>`) +
      listTable({ page: 'users', rows, empty: '',
        cols: [
          { k: 'name', l: 'الاسم', v: r => r.name + ' ' + r.username, h: r => `<span class="t-name">${esc(r.name)}</span>${r.id === S.me ? ' ' + chip('أنت', 'ok') : ''}<span class="t-sub" dir="ltr" style="text-align:right">${esc(r.username)}</span>` },
          { k: 'role', l: 'النوع', v: r => r.role, h: roleChip },
          { k: 'perms', l: 'الصلاحيات', h: r => r.role === 'admin' ? '<span class="muted small">كل الصلاحيات</span>' : ['الحاسبة وتسجيل العروض', ...Object.keys(PERM_LABELS).filter(k => (r.perms || {})[k]).map(k => PERM_LABELS[k])].map(t => chip(t)).join(' ') },
          { k: 'st', l: 'الحالة', v: r => r.active === false ? 1 : 0, h: r => r.active === false ? chip('موقوف') : chip('نشط', 'ok') },
          { k: 'a', l: '', h: r => `<div class="row-act"><button class="btn sm" data-act="userEdit" data-id="${r.id}">تعديل</button><button class="btn sm ghost" data-act="userPass" data-id="${r.id}">كلمة المرور</button>${r.id !== S.me ? `<button class="btn sm ghost danger" data-act="userDel" data-id="${r.id}">حذف</button>` : ''}</div>` }] });
  },
};
const activeAdmins = except => Object.values(PDB.accounts).filter(a => a.role === 'admin' && a.active !== false && a.id !== except);
function userForm(isNew, a) {
  const lim = v => v.role === 'limited';
  return [{ fields: [
    { k: 'name', l: 'الاسم', req: 1 }, { k: 'username', l: 'اسم المستخدم للدخول', req: 1 },
    ...(isNew ? [{ k: 'pass', l: 'كلمة المرور', t: 'password', req: 1, hint: '6 أحرف على الأقل' }, { k: 'pass2', l: 'تأكيد كلمة المرور', t: 'password', req: 1 }] : []),
    { k: 'role', l: 'نوع الحساب', t: 'select', opts: [['limited', 'محدود: الحاسبة وعروض الأسعار'], ['admin', 'مدير: كل الصلاحيات']], wide: 1 },
    { k: 'n_lim', t: 'note', html: 'الحساب المحدود يستخدم الحاسبة ويسجّل عروض الأسعار ويعدّل بيانات العميل في المسودات. لا يرى إعدادات الأسعار ولا يعدّلها، ولا يعتمد العروض ولا يحذفها.', show: lim },
    { k: 'perms.export', l: PERM_LABELS.export, t: 'check', show: lim }, { k: 'perms.seeCost', l: PERM_LABELS.seeCost, t: 'check', show: lim },
    { k: 'perms.manualPrice', l: PERM_LABELS.manualPrice, t: 'check', show: lim },
    ...(!isNew && a.id !== S.me ? [{ k: 'active', l: 'الحساب نشط', t: 'check' }] : [])] }];
}
function openUser(id) {
  const isNew = !id; const a = isNew ? { role: 'limited', perms: { export: true }, active: true } : clone(PDB.accounts[id]);
  editDialog({ title: isNew ? 'إضافة حساب' : `تعديل: ${a.name}`, sections: userForm(isNew, a), vals: a,
    onSave: async v => {
      const errs = []; const u = normUser(v.username);
      if (!String(v.name || '').trim()) errs.push('الاسم مطلوب'); if (!u) errs.push('اسم المستخدم مطلوب');
      if (Object.values(PDB.accounts).some(x => x.id !== id && x.username === u)) errs.push('اسم المستخدم مستخدم لحساب آخر');
      if (isNew) { if ((v.pass || '').length < 6) errs.push('كلمة المرور 6 أحرف على الأقل'); if (v.pass !== v.pass2) errs.push('كلمتا المرور غير متطابقتين'); }
      const active = isNew ? true : (id === S.me ? true : v.active !== false);
      if (!isNew && (v.role !== 'admin' || !active) && PDB.accounts[id].role === 'admin' && !activeAdmins(id).length) errs.push('لا بد من بقاء مدير نشط واحد على الأقل');
      if (!isNew && id === S.me && v.role !== 'admin') errs.push('لا يمكنك تحويل حسابك إلى محدود');
      if (errs.length) return errs;
      const nid = id || uid();
      const before = id ? clone(PDB.accounts[id]) : null;
      const acc = { ...(before || { createdAt: nowISO() }), id: nid, name: v.name.trim(), username: u, role: v.role, perms: v.role === 'admin' ? {} : { quotes: true, export: !!getP(v, 'perms.export'), seeCost: !!getP(v, 'perms.seeCost'), manualPrice: !!getP(v, 'perms.manualPrice') }, active, updatedAt: nowISO() };
      if (isNew) PDB.file.keys[nid] = { username: u, wrap: await wrapDK(v.pass) };
      else PDB.file.keys[nid] = { ...PDB.file.keys[nid], username: u };
      PDB.accounts[nid] = acc; S.names[nid] = acc.name;
      await audit(isNew ? 'create' : 'update', 'users', nid, acc.name, before && { ...before, createdAt: undefined }, { name: acc.name, username: u, role: acc.role, perms: acc.perms, active });
      schedulePersist(); render(true); toast(isNew ? 'تمت إضافة الحساب' : 'تم الحفظ'); return [];
    } });
}
function userPassword(id) {
  const a = PDB.accounts[id];
  editDialog({ title: `كلمة مرور جديدة: ${a.name}`, sections: [{ fields: [{ k: 'pass', l: 'كلمة المرور الجديدة', t: 'password', req: 1 }, { k: 'pass2', l: 'تأكيد كلمة المرور', t: 'password', req: 1 }] }], vals: {},
    onSave: async v => {
      if ((v.pass || '').length < 6) return ['كلمة المرور 6 أحرف على الأقل']; if (v.pass !== v.pass2) return ['كلمتا المرور غير متطابقتين'];
      PDB.file.keys[id] = { username: a.username, wrap: await wrapDK(v.pass) };
      await audit('update', 'users', id, `${a.name}: تغيير كلمة المرور`, null, null); schedulePersist(); toast('تم تغيير كلمة المرور'); return [];
    } });
}
async function userDelete(id) {
  const a = PDB.accounts[id]; if (!a || id === S.me) return;
  if (a.role === 'admin' && !activeAdmins(id).length) { toast('لا بد من بقاء مدير نشط واحد على الأقل', 'err'); return; }
  if (!await confirmBox(`حذف حساب «${esc(a.name)}»؟ العروض التي سجّلها تبقى كما هي.`, 'حذف')) return;
  delete PDB.accounts[id]; delete PDB.file.keys[id];
  await audit('delete', 'users', id, a.name, { name: a.name, username: a.username, role: a.role }, null); schedulePersist(); render(true); toast('تم حذف الحساب');
}
PAGES.account = {
  render() {
    const a = PDB.accounts[S.me] || {};
    return head('حسابي', '') + `<div class="panel"><div class="panel-b"><dl class="kv"><dt>الاسم</dt><dd>${esc(a.name)}</dd><dt>اسم المستخدم</dt><dd dir="ltr" style="text-align:right">${esc(a.username)}</dd><dt>النوع</dt><dd>${roleChip(a)}</dd>${a.role !== 'admin' ? `<dt>الصلاحيات</dt><dd>${['الحاسبة وتسجيل العروض', ...Object.keys(PERM_LABELS).filter(k => (a.perms || {})[k]).map(k => PERM_LABELS[k])].map(esc).join('، ')}</dd>` : ''}</dl>
      <div class="actions" style="margin-top:14px"><button class="btn primary" data-act="myPass">تغيير كلمة المرور</button><button class="btn ghost" data-act="logout">تسجيل الخروج</button></div></div></div>`;
  },
};
function myPassword() {
  editDialog({ title: 'تغيير كلمة المرور', sections: [{ fields: [{ k: 'cur', l: 'كلمة المرور الحالية', t: 'password', req: 1, wide: 1 }, { k: 'pass', l: 'الجديدة', t: 'password', req: 1 }, { k: 'pass2', l: 'تأكيد الجديدة', t: 'password', req: 1 }] }], vals: {},
    onSave: async v => {
      try { await unwrapDK(PDB.file.keys[S.me].wrap, v.cur); } catch (e) { return ['كلمة المرور الحالية غير صحيحة']; }
      if ((v.pass || '').length < 6) return ['كلمة المرور 6 أحرف على الأقل']; if (v.pass !== v.pass2) return ['كلمتا المرور غير متطابقتين'];
      PDB.file.keys[S.me] = { username: PDB.accounts[S.me].username, wrap: await wrapDK(v.pass) };
      await audit('update', 'users', S.me, 'تغيير كلمة المرور الخاصة', null, null); schedulePersist(); toast('تم تغيير كلمة المرور'); return [];
    } });
}

/* ====== ملف النقل بين النسختين (مشفّر بكلمة مرور؛ الملفات القديمة غير المشفّرة ما زالت مدعومة عند الاستيراد) ====== */
const TRANSFER_COLLS = ['products', 'papers', 'machines', 'finishing', 'tables', 'rounding', 'quotes'];
const TRANSFER_LBL = { products: 'المنتجات', papers: 'الورق', machines: 'الماكينات', finishing: 'التشطيبات', tables: 'جداول الأسعار', rounding: 'سياسات التقريب', quotes: 'عروض الأسعار' };
const TR_ITER = 600000;
function askDialog(title, bodyHTML, buttons, validate) {
  return new Promise(res => {
    const d = document.createElement('dialog'); d.setAttribute('dir', 'rtl'); d.style.cssText = 'max-width:460px;width:92vw;border:1px solid #8884;border-radius:12px;padding:20px;background:Canvas;color:CanvasText';
    d.innerHTML = `<h3 style="margin:0 0 10px">${esc(title)}</h3>${bodyHTML}<p data-err class="small" style="color:#B3261E;margin:8px 0 0"></p><div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap">${buttons.map(b => `<button type="button" class="btn ${b.cls || ''}" data-x="${b.id}">${esc(b.label)}</button>`).join('')}</div>`;
    const done = v => { d.close(); d.remove(); res(v); };
    d.addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (!b) return; const v = { id: b.dataset.x }; d.querySelectorAll('input').forEach(i => { v[i.name] = i.value; }); const er = validate ? validate(v) : ''; if (er) { d.querySelector('[data-err]').textContent = er; return; } done(v); });
    d.addEventListener('cancel', e => { e.preventDefault(); done(null); });
    document.body.appendChild(d); d.showModal(); const f = d.querySelector('input'); if (f) f.focus();
  });
}
async function encryptTransfer(data, pw) {
  const salt = rnd(16), iv = rnd(12);
  const hdr = { format: 'printcalc-transfer-enc', version: 1, kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: TR_ITER, salt: toB64(salt) }, cipher: { name: 'AES-GCM', iv: toB64(iv) } };
  const key = await deriveKek(pw, salt, TR_ITER);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: TEnc.encode(JSON.stringify(hdr)) }, key, TEnc.encode(JSON.stringify(data)));
  return JSON.stringify({ ...hdr, data: toB64(new Uint8Array(ct)) });
}
function checkEncHeader(o) {
  try {
    if (o.version !== 1) return 'إصدار الملف المشفّر غير مدعوم.';
    if (!o.kdf || o.kdf.name !== 'PBKDF2' || o.kdf.hash !== 'SHA-256' || !Number.isInteger(o.kdf.iterations) || o.kdf.iterations < 100000 || o.kdf.iterations > 5000000) return 'إعدادات التشفير في الملف غير مقبولة.';
    if (!o.cipher || o.cipher.name !== 'AES-GCM' || fromB64(o.cipher.iv).length !== 12 || fromB64(o.kdf.salt).length !== 16 || typeof o.data !== 'string' || o.data.length < 24) return 'الملف المشفّر غير مكتمل أو تالف.';
  } catch (e) { return 'الملف المشفّر تالف.'; }
  return '';
}
async function decryptTransfer(o, pw) {
  const { data, ...hdr } = o; const key = await deriveKek(pw, fromB64(hdr.kdf.salt), hdr.kdf.iterations);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(hdr.cipher.iv), additionalData: TEnc.encode(JSON.stringify(hdr)) }, key, fromB64(data));
  return JSON.parse(TDec.decode(pt));
}
async function exportTransfer() {
  const r = await askDialog('تصدير ملف نقل', `<p class="small" style="margin-top:0">الملف يحتوي أسعارك وعروض الأسعار وبيانات العملاء. يُنصح بحمايته بكلمة مرور (تشفير AES-256-GCM). لا يتضمن حسابات المستخدمين ولا كلمات المرور.</p><label class="small" style="display:block">كلمة مرور الملف (8 أحرف على الأقل)<input name="p1" type="password" autocomplete="new-password" style="width:100%"></label><label class="small" style="display:block;margin-top:8px">تأكيد كلمة المرور<input name="p2" type="password" autocomplete="new-password" style="width:100%"></label>`,
    [{ id: 'enc', label: 'تصدير مشفّر', cls: 'primary' }, { id: 'plain', label: 'تصدير بدون تشفير' }, { id: 'no', label: 'إلغاء' }],
    v => v.id !== 'enc' ? '' : (v.p1.length < 8 ? 'كلمة المرور 8 أحرف على الأقل' : v.p1 !== v.p2 ? 'كلمتا المرور غير متطابقتين' : ''));
  if (!r || r.id === 'no') return;
  if (r.id === 'plain' && !await confirmBox('الملف غير المشفّر يستطيع أي شخص يحصل عليه قراءة أسعارك وعروض الأسعار وبيانات العملاء. هل تريد المتابعة؟', 'تصدير بدون تشفير')) return;
  const data = { format: 'matba3ty-transfer', version: 1, exportedAt: nowISO(), engineVersion: E.ENGINE_VERSION, settings: S.settings, products: S.products, papers: S.papers, machines: S.machines, finishing: S.finishing, tables: S.tables, rounding: S.rounding, quotes: S.quotes, audit: S.audit };
  let text; try { text = r.id === 'enc' ? await encryptTransfer(data, r.p1) : JSON.stringify(data); } catch (e) { toast('تعذر تشفير الملف.', 'err'); return; }
  if (await saveBlob(`ملف-نقل-PrintCalc-${r.id === 'enc' ? 'مشفر-' : 'غير-مشفر-'}${today()}.json`, new Blob([text], { type: 'application/json' }))) { try { await audit('export', 'excel', '', r.id === 'enc' ? 'تصدير ملف نقل مشفّر' : 'تصدير ملف نقل غير مشفّر', null, null); } catch (e) { toast('تم التصدير لكن تعذر تسجيله في سجل التدقيق', 'err'); } }
}
function validateTransfer(d) {
  const errors = [], present = {}, isObj = o => o && typeof o === 'object' && !Array.isArray(o), badKey = k => k === '__proto__' || k === 'constructor' || k === 'prototype' || k.length > 200;
  if (!isObj(d)) return { errors: ['محتوى الملف غير صالح.'], present };
  if (d.version !== 1) errors.push('إصدار ملف النقل غير مدعوم.');
  if (d.settings !== undefined) { if (isObj(d.settings)) present.settings = true; else errors.push('الإعدادات بصيغة غير صالحة.'); }
  TRANSFER_COLLS.forEach(k => {
    if (d[k] === undefined) return; if (!isObj(d[k])) { errors.push(`قسم «${TRANSFER_LBL[k]}» بصيغة غير صالحة.`); return; } present[k] = true;
    for (const [id, r] of Object.entries(d[k])) {
      if (badKey(id)) { errors.push(`معرّف غير مقبول في «${TRANSFER_LBL[k]}».`); continue; }
      if (!isObj(r)) { errors.push(`سجل غير صالح في «${TRANSFER_LBL[k]}» (${id}).`); continue; }
      if (r.id !== undefined && String(r.id) !== id) errors.push(`معرّف السجل لا يطابق مفتاحه في «${TRANSFER_LBL[k]}» (${id}).`);
      if (k === 'papers') {
        if (typeof r.name !== 'string' || !r.name.trim()) errors.push(`اسم الورق مفقود (${id}).`);
        if (r.prices !== undefined && !Array.isArray(r.prices)) errors.push(`أسعار الورق بصيغة غير صالحة (${r.name || id}).`);
        (Array.isArray(r.prices) ? r.prices : []).forEach(x => { const p = isObj(x) ? E.parse(x.price) : { state: 'bad' }; if (p.state !== 'ok' || p.d.isNegative() || !/^\d{4}-\d{2}-\d{2}$/.test(String(x && x.effectiveFrom))) errors.push(`سعر أو تاريخ غير صالح في الورق «${r.name || id}».`); });
      }
    }
  });
  const ids = k => Object.keys(present[k] ? d[k] : (S[k] || {}));
  if (present.products) Object.entries(d.products).forEach(([id, p]) => { if (!isObj(p)) return;
    [['allowedMachines', 'machines'], ['allowedFinishing', 'finishing']].forEach(([f, c]) => { if (p[f] !== undefined && !Array.isArray(p[f])) errors.push(`حقل ${f} غير صالح في المنتج ${p.name || id}.`); else (p[f] || []).forEach(x => { if (!ids(c).includes(x)) errors.push(`المنتج «${p.name || id}» يشير إلى ${TRANSFER_LBL[c]} غير موجودة (${x}).`); }); }); });
  if (present.products) Object.entries(d.products).forEach(([id, p]) => { if (!isObj(p)) return;
    if (p.tableId && !ids('tables').includes(p.tableId)) errors.push(`المنتج «${p.name || id}» يشير إلى جدول أسعار غير موجود.`);
    if (p.roundingPolicyId && !ids('rounding').includes(p.roundingPolicyId)) errors.push(`المنتج «${p.name || id}» يشير إلى سياسة تقريب غير موجودة.`); });
  return { errors, present };
}
async function importTransfer(file) {
  if (!isPortable() || !canW()) { toast('استيراد ملف النقل متاح لمدير النسخة المحمولة فقط.', 'err'); return; }
  let o; try { o = JSON.parse(await file.text()); } catch (e) { toast('تعذرت قراءة الملف؛ هو تالف أو ليس ملف نقل.', 'err'); return; }
  let d, legacy = false;
  if (o && o.format === 'printcalc-transfer-enc') {
    const bad = checkEncHeader(o); if (bad) { toast(bad, 'err'); return; }
    const r = await askDialog('ملف نقل مشفّر', '<label class="small" style="display:block">كلمة مرور الملف<input name="p" type="password" autocomplete="off" style="width:100%"></label>', [{ id: 'ok', label: 'فتح', cls: 'primary' }, { id: 'no', label: 'إلغاء' }]);
    if (!r || r.id !== 'ok') return;
    try { d = await decryptTransfer(o, r.p); } catch (e) { toast('كلمة المرور غير صحيحة أو الملف تالف. لم يتغيّر شيء.', 'err'); return; }
  } else if (o && o.format === 'matba3ty-transfer') { d = o; legacy = true; }
  else { toast('هذا ليس ملف نقل من نظام Print Calc', 'err'); return; }
  const v = validateTransfer(d);
  if (v.errors.length) { await askDialog('الملف غير صالح للاستيراد', `<ul class="small">${v.errors.slice(0, 8).map(e => `<li>${esc(e)}</li>`).join('')}</ul>${v.errors.length > 8 ? `<p class="small">و${v.errors.length - 8} أخطاء أخرى.</p>` : ''}<p class="small">لم يتغيّر شيء في بياناتك.</p>`, [{ id: 'ok', label: 'حسناً', cls: 'primary' }]); return; }
  const lines = TRANSFER_COLLS.map(k => { if (!v.present[k]) return `<li>${TRANSFER_LBL[k]}: غير موجودة في الملف، تبقى كما هي</li>`; const cur = S[k] || {}, nw = d[k], ids = Object.keys(nw), add = ids.filter(i => !(i in cur)).length; return `<li>${TRANSFER_LBL[k]}: ${add} جديد، ${ids.length - add} يُستبدل، ${Object.keys(cur).filter(i => !(i in nw)).length} يُحذف</li>`; });
  if (!await confirmBox(`<b>معاينة الاستيراد</b>${legacy ? ' (ملف قديم غير مشفّر)' : ''}<ul>${lines.join('')}</ul>سيتم أولاً تنزيل نسخة احتياطية مشفّرة من قاعدتك الحالية. الحسابات وسجل التدقيق لن يتغيّرا.`, 'استبدال البيانات', false)) return;
  if (!(await backupNow())) return;
  const snap = { settings: clone(S.settings) }; TRANSFER_COLLS.forEach(k => { snap[k] = clone(S[k]); });
  if (v.present.settings) S.settings = { ...d.settings }; TRANSFER_COLLS.forEach(k => { if (v.present[k]) S[k] = clone(d[k]); });
  schedulePersist();
  if (!(await persistNow())) {
    S.settings = snap.settings; TRANSFER_COLLS.forEach(k => { S[k] = snap[k]; }); schedulePersist(); renderShell(); render(true);
    toast('فشل حفظ البيانات المستوردة، وتمت استعادة بياناتك السابقة كما كانت.', 'err'); try { await audit('import', 'excel', '', `فشل استيراد ملف نقل: ${file.name}`, null, null); } catch (e) { } return;
  }
  try { await audit('import', 'excel', '', `استيراد ملف نقل: ${file.name}${legacy ? ' (غير مشفّر)' : ' (مشفّر)'}`, null, { products: Object.keys(S.products).length, papers: Object.keys(S.papers).length, quotes: Object.keys(S.quotes).length }); } catch (e) { toast('تم الاستيراد لكن تعذر تسجيله في سجل التدقيق', 'err'); }
  renderShell(); render(true); toast('تم نقل البيانات');
}
async function backupNow() {
  if (!(await persistNow())) { toast('لم تُنزَّل النسخة الاحتياطية لأن آخر حفظ فشل. أصلح مشكلة الحفظ ثم أعد المحاولة.', 'err'); return false; }
  downloadText(`نسخة-احتياطية-${today()}-${PDB.fileName || 'PrintCalc.printcalc'}`, JSON.stringify(PDB.file));
  PDB.meta = PDB.meta || {}; PDB.meta.lastBackupAt = nowISO(); schedulePersist(); try { await audit('backup', 'database', '', 'نسخة احتياطية مشفّرة'); } catch (e) { }
  toast('تم تنزيل نسخة احتياطية مشفّرة'); return true;
}

/* ====== تصدير العروض (متاح للحساب المحدود إذا سُمح له) ====== */
async function exportQuotes() {
  if (!needX()) return;
  const cost = canCost(); const wb = newWb();
  const num = v => { const p = E.parse(v); return p.state === 'ok' ? Number(p.d.toDecimalPlaces(2).toString()) : ''; };
  const H = ['رقم العرض', 'التاريخ', 'العميل', 'هاتف العميل', 'الحالة', 'سجّله', 'البند', 'المنتج', 'المواصفات', 'الكمية', 'الوحدة', ...(cost ? ['تكلفة الإنتاج', 'الربح', 'الهامش ٪'] : []), 'سعر البند', 'إجمالي العرض'];
  const rows = Object.values(S.quotes).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).flatMap(q => qLines(q).map((l, i) => [
    q.number, dt(q.createdAt), q.customer || '', q.customerPhone || '', (STATUS[q.status] || [q.status])[0], S.names[q.createdBy] || '', i + 1, l.productName, lineSpec(l), num(l.quantity), l.unitLabel || '',
    ...(cost ? [num(l.result.productionCost), num(l.result.profit), l.result.marginPct ? Number(Number(l.result.marginPct).toFixed(2)) : ''] : []), num(l.result.actualPrice), num(qTotals(q).price)]));
  XLSX.utils.book_append_sheet(wb, sheet([H, ...rows]), 'عروض الأسعار');
  if (await saveFile(`عروض-الأسعار-${today()}.xlsx`, wb)) await audit('export', 'quotes', '', 'تصدير العروض Excel', null, null);
}

