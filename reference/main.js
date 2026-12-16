'use strict';
/**
 * Print Calc Pro 3.1 - Electron shell.
 *
 * One program, one window. The tested server (server/server.js) runs as a
 * child process of this app using Electron's own bundled Node, so there is
 * no separate node.exe, no launcher and no browser window. Everything the
 * owner needs (data, logs, backups) lives in %APPDATA%\PrintCalcPro\data.
 *
 * Rules:
 *  - app.log is written from the very first line, so a failed start is
 *    never a mystery;
 *  - the window only opens after /api/health answers;
 *  - if the server dies we restart it (3 tries), then tell the owner in
 *    plain Arabic what happened and how to send us the log.
 */
const { app, BrowserWindow, Menu, dialog, shell, session, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');
const http = require('http');
const { spawn } = require('child_process');

const APP_NAME = 'Print Calc Pro';
const SERVER_JS = path.join(__dirname, 'server', 'server.js');
const ICON = path.join(__dirname, 'branding', process.platform === 'win32' ? 'PrintCalcPro.ico' : 'mark-256.png');

// ---------------------------------------------------------------- data + log
const DATA_DIR = process.env.PRINT_CALC_PRO_DATA_DIR
  || path.join(app.getPath('appData'), 'PrintCalcPro', 'data');
const LOG_DIR = path.join(DATA_DIR, 'logs');
const APP_LOG = path.join(LOG_DIR, 'app.log');
try { fs.mkdirSync(LOG_DIR, { recursive: true }); } catch (e) { /* reported below */ }

function log(msg) {
  const line = new Date().toISOString() + ' ' + msg + '\n';
  try {
    try { if (fs.statSync(APP_LOG).size > 1024 * 1024) fs.renameSync(APP_LOG, APP_LOG + '.1'); } catch (e) { /* none yet */ }
    fs.appendFileSync(APP_LOG, line);
  } catch (e) { /* never crash because of logging */ }
}
log('--- start Print Calc Pro ' + app.getVersion() + ' (electron ' + process.versions.electron + ', node ' + process.versions.node + ', ' + process.platform + ' ' + process.arch + ')');
log('data dir: ' + DATA_DIR);

process.on('uncaughtException', function (e) { log('uncaughtException: ' + (e && e.stack || e)); });
process.on('unhandledRejection', function (e) { log('unhandledRejection: ' + (e && e.stack || e)); });

// ------------------------------------------------------------ single instance
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  log('another instance is already running - exiting');
  app.quit();
}

// --------------------------------------------------------------------- state
let win = null;
let child = null;
let port = 0;
let quitting = false;
let restartCount = 0;
let serverTail = [];          // last server output lines, shown on failure

function pushTail(buf) {
  String(buf).split(/\r?\n/).forEach(function (l) {
    if (!l.trim()) return;
    serverTail.push(l);
    if (serverTail.length > 40) serverTail.shift();
  });
}

// ------------------------------------------------------------------- helpers
function tryPort(p) {
  return new Promise(function (resolve) {
    const s = net.createServer();
    s.once('error', function () { resolve(false); });
    s.once('listening', function () { s.close(function () { resolve(true); }); });
    s.listen(p, '127.0.0.1');
  });
}
async function pickPort() {
  for (let p = 8080; p <= 8090; p++) { if (await tryPort(p)) return p; }
  return await new Promise(function (resolve, reject) {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', function () { const p = s.address().port; s.close(function () { resolve(p); }); });
  });
}
function healthOnce(p) {
  return new Promise(function (resolve) {
    const req = http.get({ host: '127.0.0.1', port: p, path: '/api/health', timeout: 1500 }, function (res) {
      let body = '';
      res.on('data', function (c) { body += c; });
      res.on('end', function () {
        try { const j = JSON.parse(body); resolve(!!j && (j.ok === true || j.app === 'Print Calc Pro' || res.statusCode === 200)); }
        catch (e) { resolve(res.statusCode === 200); }
      });
    });
    req.on('error', function () { resolve(false); });
    req.on('timeout', function () { req.destroy(); resolve(false); });
  });
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

// -------------------------------------------------------------------- server
function startServer() {
  return new Promise(async function (resolve, reject) {
    try { port = await pickPort(); } catch (e) { return reject(new Error('no free port: ' + e.message)); }
    log('starting server on port ' + port);
    serverTail = [];
    const env = Object.assign({}, process.env, {
      ELECTRON_RUN_AS_NODE: '1',
      PRINT_CALC_PRO_DATA_DIR: DATA_DIR,
    });
    delete env.ELECTRON_NO_ATTACH_CONSOLE;
    let c;
    try {
      c = spawn(process.execPath, [SERVER_JS, '--port', String(port)], { env: env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { return reject(new Error('spawn failed: ' + e.message)); }
    child = c;
    let exited = false;
    c.stdout.on('data', function (d) { pushTail(d); });
    c.stderr.on('data', function (d) { pushTail(d); log('[server stderr] ' + String(d).trim().slice(0, 400)); });
    c.on('error', function (e) { log('server process error: ' + e.message); exited = true; reject(new Error('could not start the server process: ' + e.message)); });
    c.on('exit', function (code, sig) {
      exited = true;
      log('server exited (code ' + code + ', signal ' + sig + ')');
      if (child === c) child = null;
      if (!quitting) onServerExit(code);
    });
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline) {
      if (exited) return reject(new Error('the server stopped right after starting'));
      if (await healthOnce(port)) { log('server is answering'); return resolve(port); }
      await sleep(400);
    }
    reject(new Error('the server did not answer within 45 seconds'));
  });
}

function stopServer() {
  return new Promise(function (resolve) {
    const c = child;
    if (!c) return resolve();
    let done = false;
    const finish = function () { if (!done) { done = true; resolve(); } };
    c.once('exit', finish);
    try { c.kill(); } catch (e) { finish(); }   // SIGTERM -> server shuts down cleanly
    setTimeout(function () { try { c.kill('SIGKILL'); } catch (e) { /* gone */ } finish(); }, 8000);
  });
}

async function onServerExit(code) {
  if (restartCount >= 3) {
    return failDialog('البرنامج وقف فجأة أكتر من مرة (' + code + ').');
  }
  restartCount++;
  log('restarting the server (attempt ' + restartCount + ')');
  try {
    await sleep(1000 * restartCount);
    await startServer();
    if (win && !win.isDestroyed()) win.loadURL('http://127.0.0.1:' + port + '/');
  } catch (e) {
    failDialog(e.message);
  }
}

// -------------------------------------------------------------------- dialogs
function openLogs() { shell.openPath(LOG_DIR); }

async function failDialog(reason) {
  log('FAIL: ' + reason);
  const tail = serverTail.slice(-8).join('\n');
  const detail = 'السبب: ' + reason + (tail ? '\n\nآخر رسائل البرنامج:\n' + tail : '') +
    '\n\nملفات السجل محفوظة هنا:\n' + LOG_DIR +
    '\n\nلو المشكلة اتكررت، ابعت ملف app.log لفريق الدعم.';
  const r = await dialog.showMessageBox({
    type: 'error',
    title: APP_NAME,
    message: 'البرنامج مقدرش يشتغل',
    detail: detail,
    buttons: ['افتح مجلد السجلات', 'حاول تاني', 'إغلاق'],
    defaultId: 1,
    cancelId: 2,
    noLink: true,
  });
  if (r.response === 0) { openLogs(); return app.quit(); }
  if (r.response === 1) { restartCount = 0; return boot(); }
  app.quit();
}

// --------------------------------------------------------------------- window
const SPLASH = 'data:text/html;charset=utf-8,' + encodeURIComponent(
  '<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;' +
  'background:#0b1f3a;color:#fff;font-family:Segoe UI,Tahoma,sans-serif;direction:rtl;text-align:center">' +
  '<div><div style="font-size:34px;font-weight:700;margin-bottom:12px">Print Calc Pro</div>' +
  '<div style="font-size:18px;opacity:.85">جارٍ تشغيل البرنامج…</div></div>');

function isInternal(url) {
  try { const u = new URL(url); return (u.hostname === '127.0.0.1' || u.hostname === 'localhost') && String(u.port) === String(port); }
  catch (e) { return false; }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1366, height: 850, minWidth: 380, minHeight: 600,
    show: false, title: APP_NAME, icon: ICON, backgroundColor: '#0b1f3a',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'preload.js') },
  });
  win.once('ready-to-show', function () { win.show(); });
  win.on('closed', function () { win = null; });
  win.webContents.setWindowOpenHandler(function (d) {
    if (isInternal(d.url) || d.url === 'about:blank' || d.url.indexOf('blob:') === 0) {
      return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: ICON } };
    }
    if (/^(https?:|mailto:)/i.test(d.url)) shell.openExternal(d.url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', function (e, url) {
    if (url.indexOf('data:') === 0 || isInternal(url)) return;
    e.preventDefault();
    if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url);
  });
  win.webContents.on('did-fail-load', function (e, code, desc, url, isMain) {
    if (isMain) log('window failed to load ' + url + ': ' + desc + ' (' + code + ')');
  });
  win.webContents.on('render-process-gone', function (e, d) { log('renderer gone: ' + d.reason); });
  win.loadURL(SPLASH);
  return win;
}

function buildMenu() {
  const t = [
    { label: 'ملف', submenu: [
      { label: 'فتح مجلد البيانات', click: function () { shell.openPath(DATA_DIR); } },
      { label: 'فتح مجلد السجلات (للدعم)', click: openLogs },
      { type: 'separator' },
      { label: 'خروج', accelerator: 'Alt+F4', click: function () { app.quit(); } },
    ] },
    { label: 'عرض', submenu: [
      { label: 'تحديث الصفحة', accelerator: 'F5', click: function () { if (win) win.webContents.reload(); } },
      { label: 'تكبير', accelerator: 'CmdOrCtrl+Plus', click: function () { if (win) win.webContents.setZoomLevel(win.webContents.getZoomLevel() + 0.5); } },
      { label: 'تصغير', accelerator: 'CmdOrCtrl+-', click: function () { if (win) win.webContents.setZoomLevel(win.webContents.getZoomLevel() - 0.5); } },
      { label: 'الحجم الطبيعي', accelerator: 'CmdOrCtrl+0', click: function () { if (win) win.webContents.setZoomLevel(0); } },
      { label: 'ملء الشاشة', accelerator: 'F11', click: function () { if (win) win.setFullScreen(!win.isFullScreen()); } },
    ] },
    { label: 'مساعدة', submenu: [
      { label: 'عن البرنامج', click: function () {
        dialog.showMessageBox({ type: 'info', title: APP_NAME, message: APP_NAME + ' ' + app.getVersion(),
          detail: 'برنامج تسعير وإدارة المطابع — بيشتغل بدون إنترنت.\nالبيانات محفوظة على هذا الجهاز:\n' + DATA_DIR });
      } },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(t));
}

// ----------------------------------------------------------------------- boot
async function boot() {
  try {
    if (!win) createWindow();
    await startServer();
    restartCount = 0;
    if (win && !win.isDestroyed()) await win.loadURL('http://127.0.0.1:' + port + '/');
  } catch (e) {
    failDialog(e && e.message ? e.message : String(e));
  }
}

if (gotLock) {
  app.on('second-instance', function () {
    if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  });
  ipcMain.handle('pcp:pickFolder', async function () {
    const r = await dialog.showOpenDialog(win, { title: 'اختار مجلد النسخ الاحتياطي', properties: ['openDirectory', 'createDirectory'] });
    return r.canceled || !r.filePaths.length ? '' : r.filePaths[0];
  });
  ipcMain.handle('pcp:defaultBackupDir', function () {
    try { return path.join(app.getPath('documents'), 'PrintCalcPro-Backup'); } catch (e) { return ''; }
  });
  app.whenReady().then(function () {
    session.defaultSession.setPermissionRequestHandler(function (wc, perm, cb) { cb(perm === 'clipboard-sanitized-write'); });
    buildMenu();
    boot();
  });
  app.on('window-all-closed', function () { app.quit(); });
  app.on('before-quit', function (e) {
    if (quitting) return;
    quitting = true;
    if (child) {
      e.preventDefault();
      log('stopping the server');
      stopServer().then(function () { log('bye'); app.quit(); });
    }
  });
}
