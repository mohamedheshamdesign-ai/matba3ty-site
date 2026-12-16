#!/usr/bin/env node
'use strict';
/**
 * Print Calc Pro — server/stop.js
 * =================================
 * Stops ONLY this server, using the PID file in the data dir
 * (print-calc-pro.pid). Never kills other node processes.
 *
 * Usage: node stop.js [--data-dir <path>]
 * The data dir is resolved the same way as server.js:
 * PRINT_CALC_PRO_DATA_DIR env var, else the platform app-data dir.
 * Exit code 0 = server stopped (or was not running); 1 = error.
 */
const fs = require('fs');
const path = require('path');
const { resolveDataDir, pidFilePath } = require('./db');

function main() {
  const argv = process.argv.slice(2);
  let dataDir = resolveDataDir();
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--data-dir' && argv[i + 1]) { dataDir = path.resolve(argv[i + 1]); i++; }
    else if (argv[i].startsWith('--data-dir=')) { dataDir = path.resolve(argv[i].slice(11)); }
    else if (argv[i] === '--help' || argv[i] === '-h') {
      console.log('Print Calc Pro — stop the server (PID file only)');
      console.log('Usage: node stop.js [--data-dir <path>]');
      process.exit(0);
    }
  }
  const pidFile = pidFilePath(dataDir);
  if (!fs.existsSync(pidFile)) {
    console.log('Server is not running (no PID file at ' + pidFile + ').');
    process.exit(0);
  }
  const pid = parseInt(fs.readFileSync(pidFile, 'utf8').trim(), 10);
  if (!pid || Number.isNaN(pid)) {
    console.log('PID file is unreadable; removing it.');
    try { fs.unlinkSync(pidFile); } catch { /* ignore */ }
    process.exit(0);
  }
  let alive = true;
  try { process.kill(pid, 0); } catch { alive = false; }
  if (!alive) {
    console.log('Server (PID ' + pid + ') is not running; removing stale PID file.');
    try { fs.unlinkSync(pidFile); } catch { /* ignore */ }
    process.exit(0);
  }
  if (pid === process.pid) {
    console.log('Refusing to stop our own process (PID ' + pid + ').');
    process.exit(1);
  }
  try { process.kill(pid, 'SIGTERM'); } catch (e) {
    console.error('Could not stop PID ' + pid + ': ' + e.message);
    process.exit(1);
  }
  // Wait up to 10s for the process to exit (the server removes its
  // own PID file on shutdown).
  const deadline = Date.now() + 10000;
  const timer = setInterval(() => {
    let stillAlive = true;
    try { process.kill(pid, 0); } catch { stillAlive = false; }
    if (!stillAlive || Date.now() > deadline || !fs.existsSync(pidFile)) {
      clearInterval(timer);
      if (stillAlive && Date.now() > deadline) {
        console.error('Server (PID ' + pid + ') did not stop in 10s. It may need a manual stop.');
        process.exit(1);
      }
      console.log('Server stopped (PID ' + pid + ').');
      process.exit(0);
    }
  }, 250);
}

main();
