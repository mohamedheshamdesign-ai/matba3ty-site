#!/usr/bin/env node
'use strict';
/**
 * Print Calc Pro — server/remote.js (v2.0.3)
 * ===========================================
 * Built-in remote access: the shop PC exposes the app on a public
 * HTTPS link so the owner can open the full app from his phone
 * anywhere, with no account, no router change and no setup from him.
 *
 * How it works (see vendor-docs/TUNNEL-RESEARCH.md for the full research):
 *  - The Cloudflare `cloudflared` binary (server/runtime/), installed
 *    by the separate remote-access add-on since v3.0.0 (it used to
 *    ship in the main installer), is spawned as a child process of
 *    the Node server with:
 *        cloudflared tunnel --url http://127.0.0.1:<port> --no-autoupdate
 *    It opens an OUTBOUND-only connection to Cloudflare and prints a
 *    free public URL like https://<random-words>.trycloudflare.com.
 *  - The URL ROTATES on every restart (new random URL, old one dies).
 *    The manager re-reads the URL from the tunnel output on every
 *    start, so the in-app screen + QR always show the live link.
 *  - The tunnel serves ONLY this app (it forwards to 127.0.0.1:port
 *    only). The QR/link never carries any login or token — the phone
 *    still has to log in with the owner's Print Calc Pro account.
 *  - One-tap off kills the child process (and its tree on Windows);
 *    the public URL dies immediately.
 *  - The enabled flag survives restarts (stored in SQLite meta), so
 *    remote access auto-starts when the server boots.
 *  - No account, token, config file or credential is ever passed to
 *    cloudflared for a Quick Tunnel. A stray ~/.cloudflared/config.yml
 *    is kept out of the way by running the child with a clean,
 *    empty home directory under the data dir.
 *
 * Named tunnels (permanent URL) — prepared, NOT set up:
 *  A stable URL needs a vendor-side Cloudflare account + domain and a
 *  per-shop credentials file (vendor-docs/TUNNEL-RESEARCH.md §3). When the
 *  vendor has done that one-time step, pass { namedTunnel, credentialsFile,
 *  publicHostname } and the manager runs `cloudflared tunnel run <name>`
 *  instead of a Quick Tunnel. Until then every shop uses Quick Tunnel.
 *
 * This module never touches license keys or the vendor tool.
 */

const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// Matches the public URL cloudflared prints, e.g.
//   "Your quick Tunnel has been created! Visit it at:"
//   "https://violet-bear-running-shoes.trycloudflare.com"
// Also matches the boxed-table format cloudflared prints.
const TUNNEL_URL_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;

function parseTunnelUrl(text) {
  if (typeof text !== 'string' || !text) return null;
  // cloudflared also prints https://api.trycloudflare.com/... in its ERROR
  // lines when it cannot reach Cloudflare. That is not the shop's link.
  const re = new RegExp(TUNNEL_URL_RE.source, 'ig');
  let m;
  while ((m = re.exec(text)) !== null) {
    const u = m[0].toLowerCase();
    if (u !== 'https://api.trycloudflare.com') return u;
  }
  return null;
}

// Back-off between auto-restarts after an unexpected tunnel exit:
// 5s, 10s, 20s, then 30s (capped). Each restart gets a NEW public URL.
const RESTART_BACKOFF_MS = [5000, 10000, 20000, 30000];

class RemoteManager {
  /**
   * opts:
   *  - db: openDatabase handle (meta read/write for the enabled flag).
   *  - getPort: () => the port the local server listens on.
   *  - binaryPath: full path to cloudflared.exe (or the test fake).
   *  - dataDir: app data dir (clean child home lives under it).
   *  - spawnFn / execFileFn: injectable for tests (default child_process).
   *  - isWindows: injectable (default process.platform === 'win32').
   *  - logger: fn(msg) (default console.log).
   *  - namedTunnel / credentialsFile / publicHostname: named-tunnel
   *    config (vendor-side one-time setup; all null = Quick Tunnel).
   */
  constructor(opts) {
    opts = opts || {};
    if (!opts.db) throw new Error('RemoteManager needs db');
    if (typeof opts.getPort !== 'function') throw new Error('RemoteManager needs getPort');
    if (!opts.binaryPath) throw new Error('RemoteManager needs binaryPath');
    this.db = opts.db;
    this.getPort = opts.getPort;
    this.binaryPath = opts.binaryPath;
    this.dataDir = opts.dataDir || null;
    this.spawnFn = opts.spawnFn || spawn;
    this.execFileFn = opts.execFileFn || execFile;
    this.isWindows = opts.isWindows !== undefined ? opts.isWindows : process.platform === 'win32';
    this.log = opts.logger || ((msg) => console.log('[remote] ' + msg));
    this.namedTunnel = opts.namedTunnel || null;
    this.credentialsFile = opts.credentialsFile || null;
    this.publicHostname = opts.publicHostname || null;

    this.child = null;        // live cloudflared child process (or null)
    this.url = null;          // current public URL (or null)
    this.error = null;        // last plain-English start error, if any
    this.startedAt = null;    // ISO time the current tunnel came up
    this._intentionalStop = false;
    this._restartTimer = null;
    this._restartCount = 0;
    this._childHome = null;   // clean empty home dir for the child
    this._stopping = null;    // in-flight stop() promise
  }

  // ---- persisted state (SQLite meta) ----
  isEnabled() {
    try { return this.db.getMeta('remote_enabled') === '1'; } catch { return false; }
  }
  _setEnabled(on) {
    try { this.db.setMeta('remote_enabled', on ? '1' : '0'); } catch (e) { this.log('could not persist remote flag: ' + e.message); }
  }
  // The last public URL the tunnel had (persists across restarts).
  _lastUrl() {
    try { return this.db.getMeta('remote_last_url') || null; } catch { return null; }
  }
  _setLastUrl(url) {
    try { this.db.setMeta('remote_last_url', url || ''); } catch { /* best effort */ }
  }
  // The last URL the owner has seen on the remote screen (acknowledged).
  _ackUrl() {
    try { return this.db.getMeta('remote_ack_url') || null; } catch { return null; }
  }
  acknowledgeUrl() {
    if (this.url) {
      try { this.db.setMeta('remote_ack_url', this.url); } catch { /* best effort */ }
    }
    return this.status();
  }
  // True when the live link is different from the one the owner last
  // saw — i.e. it changed after a restart and he needs the new QR.
  urlChanged() {
    if (!this.url) return false;
    const ack = this._ackUrl();
    if (!ack) return false; // first ever link: nothing "changed"
    return this.url !== ack;
  }

  status() {
    // addonInstalled (v3.0.0): file-existence check only — the binary
    // ships in the separate remote-access add-on and is never executed
    // for detection. The existing 'missing-binary' error stays as the
    // backstop when the binary is deleted mid-run or fails to spawn.
    return {
      enabled: this.isEnabled(),
      running: !!this.child,
      url: this.url,
      urlChanged: this.urlChanged(),
      error: this.error,
      startedAt: this.startedAt,
      namedTunnel: !!this.namedTunnel,
      addonInstalled: fs.existsSync(this.binaryPath),
    };
  }

  // ---- lifecycle ----
  async enable() {
    this._setEnabled(true);
    this._intentionalStop = false;
    this._restartCount = 0;
    this._clearRestartTimer();
    if (this.child) return this.status();
    await this._startOnce();
    return this.status();
  }

  // Turn remote access OFF: persist the flag and kill the tunnel.
  // Resolves to the status; the tunnel process is verified gone
  // before it resolves (see _killChild).
  async disable() {
    this._setEnabled(false);
    await this.stopTunnel();
    return this.status();
  }

  // Stop the tunnel process WITHOUT changing the persisted flag
  // (used on server shutdown — the flag stays so it auto-starts
  // again on the next boot).
  async stopTunnel() {
    this._intentionalStop = true;
    this._clearRestartTimer();
    if (this._stopping) return this._stopping;
    this._stopping = (async () => {
      try {
        const killed = await this._killChild();
        this.child = null;
        this.url = null;
        this.startedAt = null;
        return killed;
      } finally {
        this._stopping = null;
      }
    })();
    return this._stopping;
  }

  // ---- internals ----
  _clearRestartTimer() {
    if (this._restartTimer) { clearTimeout(this._restartTimer); this._restartTimer = null; }
  }

  _childEnv() {
    // A clean, empty home for the child so a stray
    // ~/.cloudflared/config.yml on the machine can never break the
    // Quick Tunnel (Cloudflare documents that it does).
    const env = Object.assign({}, process.env);
    try {
      const home = path.join(this.dataDir || process.cwd(), 'cloudflared-home');
      fs.mkdirSync(home, { recursive: true });
      this._childHome = home;
      env.HOME = home;
      env.USERPROFILE = home;
    } catch { /* fall back to the inherited environment */ }
    return env;
  }

  _args() {
    if (this.namedTunnel) {
      // Vendor-side named tunnel (permanent URL). Credentials file is
      // baked into that shop's package by the vendor, never by the owner.
      const args = ['tunnel', 'run', this.namedTunnel, '--no-autoupdate', '--protocol', 'http2'];
      if (this.credentialsFile) args.push('--credentials-file', this.credentialsFile);
      return args;
    }
    return ['tunnel', '--url', 'http://127.0.0.1:' + this.getPort(), '--no-autoupdate', '--protocol', 'http2'];
  }

  _startOnce() {
    return new Promise((resolve) => {
      if (!fs.existsSync(this.binaryPath)) {
        this.error = 'missing-binary';
        this.log('remote binary not found: ' + this.binaryPath);
        resolve(false);
        return;
      }
      let child;
      try {
        child = this.spawnFn(this.binaryPath, this._args(), {
          env: this._childEnv(),
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch (e) {
        this.error = 'spawn-failed';
        this.log('could not start remote access: ' + e.message);
        resolve(false);
        return;
      }
      this.child = child;
      this.error = null;
      this.startedAt = null;
      let settled = false;
      const settle = (ok) => { if (!settled) { settled = true; resolve(ok); } };
      let pendingUrl = null;
      let registered = false;
      let verifying = false;
      const goLive = (u) => {
        this.url = u;
        this.startedAt = new Date().toISOString();
        this.error = null;
        this._setLastUrl(u);
        this.log('remote link is live: ' + u);
        settle(true);
      };
      // The URL is printed BEFORE the tunnel is connected, and the public
      // DNS name needs a few seconds more. Showing it earlier gives the
      // owner a link (and QR) that opens a Cloudflare error page. So we
      // wait for "Registered tunnel connection" and then check that the
      // link really answers from this PC before we show it.
      const maybeLive = () => {
        if (!pendingUrl || this.url === pendingUrl || verifying) return;
        if (!registered && !this.skipRegistrationWait) return;
        verifying = true;
        const u = pendingUrl;
        this._verifyPublicUrl(u).then((ok) => {
          verifying = false;
          if (this.child !== child) return;
          if (ok) goLive(u);
          else {
            this.error = 'unreachable';
            this.log('the link was created but does not answer from this PC: ' + u);
          }
        });
      };
      const onData = (chunk) => {
        const text = chunk.toString('utf8');
        const found = parseTunnelUrl(text);
        if (found && found !== pendingUrl && found !== this.url) { pendingUrl = found; maybeLive(); }
        if (/Registered tunnel connection|Connection [0-9a-f-]+ registered/i.test(text)) { registered = true; maybeLive(); }
        if (this.namedTunnel && this.publicHostname && !this.url) {
          // Named tunnels print no trycloudflare URL; the public link
          // is the vendor-configured hostname.
          this.url = 'https://' + this.publicHostname;
          this.startedAt = new Date().toISOString();
          this._setLastUrl(this.url);
          settle(true);
        }
        if (/failed to request quick tunnel|unable to connect to cloudflare|no internet|network is unreachable/i.test(text)) {
          this.error = 'no-internet';
        }
      };
      if (child.stdout) child.stdout.on('data', onData);
      if (child.stderr) child.stderr.on('data', onData);
      child.on('error', (err) => {
        this.error = 'spawn-failed';
        this.log('remote process error: ' + err.message);
        if (this.child === child) this.child = null;
        settle(false);
        this._maybeRestart();
      });
      child.on('exit', (code, signal) => {
        if (this.child === child) { this.child = null; this.url = null; this.startedAt = null; }
        this.log('remote process exited (code=' + code + ' signal=' + signal + ')');
        settle(false);
        this._maybeRestart();
      });
      // If no URL appears within 60s, report the wait — the child may
      // still come up (slow network); the status endpoint shows the
      // error only once the child has actually failed.
      setTimeout(() => {
        if (!this.url && this.child === child && !this.error) this.error = 'starting';
        settle(!!this.url);
      }, 60000).unref();
    });
  }

  _verifyPublicUrl(url) {
    if (this.skipVerify) return Promise.resolve(true);
    const https = require('node:https');
    const probe = () => new Promise((resolve) => {
      const req = https.get(url + '/api/health', { timeout: 6000 }, (res) => {
        res.resume();
        resolve(res.statusCode >= 200 && res.statusCode < 500);
      });
      req.on('timeout', () => { req.destroy(); resolve(false); });
      req.on('error', () => resolve(false));
    });
    return new Promise(async (resolve) => {
      for (let i = 0; i < 25; i++) {
        if (await probe()) return resolve(true);
        await new Promise((r) => setTimeout(r, 3000));
      }
      resolve(false);
    });
  }

  _maybeRestart() {
    if (this._intentionalStop) return;
    if (!this.isEnabled()) return;
    if (this.child) return;
    if (this._restartTimer) return;
    const delay = RESTART_BACKOFF_MS[Math.min(this._restartCount, RESTART_BACKOFF_MS.length - 1)];
    this._restartCount += 1;
    this.log('remote tunnel stopped unexpectedly — retrying in ' + (delay / 1000) + 's (new link will be issued)');
    this._restartTimer = setTimeout(() => {
      this._restartTimer = null;
      if (!this.isEnabled() || this._intentionalStop || this.child) return;
      this._startOnce();
    }, delay);
    this._restartTimer.unref();
  }

  // Kill the child (whole tree on Windows) and wait until it is
  // actually gone. Resolves true when the process has exited.
  _killChild() {
    const child = this.child;
    if (!child) return Promise.resolve(true);
    // Already gone (exit event fired before we got here).
    if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
    return new Promise((resolve) => {
      let done = false;
      const finish = (ok) => { if (!done) { done = true; resolve(ok); } };
      const onExit = () => finish(true);
      child.once('exit', onExit);
      const killNow = () => {
        if (this.isWindows) {
          // taskkill /T kills the whole tree (cloudflared may spawn helpers).
          try {
            this.execFileFn('taskkill', ['/PID', String(child.pid), '/T', '/F'], () => {});
          } catch { /* fall through to child.kill */ }
          try { child.kill(); } catch { /* ignore */ }
        } else {
          try { child.kill('SIGTERM'); } catch { /* ignore */ }
          setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* ignore */ } }, 3000).unref();
        }
      };
      killNow();
      // Hard stop: if the exit event never comes, report failure.
      setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) {
          child.removeListener('exit', onExit);
          finish(false);
        }
      }, 8000).unref();
    });
  }
}

module.exports = { RemoteManager, parseTunnelUrl, TUNNEL_URL_RE };
