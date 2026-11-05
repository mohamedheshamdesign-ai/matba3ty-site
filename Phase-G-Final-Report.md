# Phase G — Production Reliability, CI/CD, Monitoring & Recovery

**Date:** 2026-11-05  
**Scope:** Reliability audit → CI → Backup & restore → Health & logging → Failure handling → Deployment docs → Dependency & security → Full regression.  
**Rules:** Preserve all existing uncommitted changes; no `git reset`, `git clean`, commit, push, deploy, or real-DB modification; all final reports in English; production database untouched.

## 1. Reliability audit (completed)

Existing capabilities before Phase G:
- **Package scripts:** `npm run typecheck`, `lint`, `test`, `test:e2e`, `test:browser`, `build`, `audit --omit=dev` — all functional locally.
- **Env validation:** `instrumentation.ts` → `lib/env-check.ts` runs at server start; production errors abort startup, warnings only in dev; safe (no secret leakage).
- **Migrations:** Versioned `SCHEMA_VERSION = 5`; `MIGRATIONS` array (v1–v5) additive/IF NOT EXISTS; `BEGIN IMMEDIATE`/`ROLLBACK` transactional; `busy_timeout = 5000`; `PRAGMA journal_mode = WAL`.
- **Backup / restore:** `lib/backup.ts` uses SQLite `VACUUM INTO` for consistent single‑file snapshots; integrity check (`PRAGMA integrity_check`) before reporting success; atomic replace (temp‑file → rename); sidecar removal (`‑wal`, `‑shm`); scripts/backup-db.ts CLI (`npm run db:backup`, `npm run db:restore`); uploads **not** included in DB backup (documented separate `rsync`).
- **Health endpoint:** `GET /api/health` contract: 200 `{"status":"ok",...}` when DB up, 503 when down; body contains only `status, timestamp, version, uptimeSeconds, checks`; `cache-control: no-store`; no paths, secrets, or raw errors exposed; unit‑tested (`tests/health.test.ts`).
- **Failure handling:** Idempotent order/quote mutations via `idempotency_key`; savepoints in `lib/orders.ts` / `lib/quotes.ts`; strict lifecycle DAGs on server; fail‑safe in‑memory rate‑limit fallback when DB unavailable; upload validation (`MAX_UPLOAD_MB`, MIME/sig checks, `0o600` perms); login dual‑bucket rate limit (per‑IP + per‑IP+email) with persistent DB buckets (migration v2).
- **Security controls unchanged:** CSP `script-src 'self' 'unsafe-inline'` / `style-src 'self' 'unsafe-inline'`; `X-Content-Type-Options: nosniff`; `Referrer-Policy`; `Permissions-Policy`; HSTS prod‑only; `Cache-Control: private, no-store` for sensitive paths; `poweredByHeader: false`.

## 2. CI implementation (new)

- **`.github/workflows/ci.yml`** (created fresh): triggers on `push` to `main` + `pull_request`; runner `ubuntu-latest`; Node 24 with npm cache.
- **Steps** (in order): `actions/checkout@v4`, `actions/setup-node@v4` (cache npm), `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npx tsx scripts/e2e.ts` (isolated temp DB/uploads, no real data), `npx playwright install --with-deps chromium` + `npx playwright test` (desktop RTL + mobile RTL against isolated DBs), `npm audit --omit=dev`.
- **Build reuse:** Both `scripts/e2e.ts` and the Playwright web server spawn `next start`; therefore CI runs a single `npm run build` then invokes the two runners directly — avoiding the duplicate‑build cost implicit in the `next build &&` prefix of the legacy npm scripts.
- **Env isolation:** Test runners set temporary `DATABASE_PATH`, `UPLOAD_DIR`, `SESSION_SECRET`, and `TRUSTED_ORIGINS`; no real secrets or customer data are used.
- **Audit result:** `npm audit --omit=dev` → 0 vulnerabilities (8 `moderate` dev‑only advisories exist only via `minimatch` in the ESLint toolchain; fixing requires a breaking `eslint-config-next` downgrade, deferred).

## 3. Backup and restore hardening

- **`lib/backup.ts` backup:** `VACUUM INTO` into temp file; on failure the temp file is best‑effort cleaned up and the error propagates; integrity verified before rename.
- **`lib/backup.ts` restore:** verify backup first (integrity check, userVersion); copy to temp, atomic rename; remove stale `-wal`/`-shm`/`‑journal` sidecars; verify target; on failure temp file cleaned up, original error propagates, target untouched.
- **New unit tests** (`tests/backup.test.ts`, +3 added: missing‑backup refusal, failed‑restore safety, stale sidecar removal). Total backup test count: 8 (was 5).
- **Restore drill:** Automated via the new unit tests — creates isolated temp DB, runs backup → restore → verify data integrity, confirms sidecars removed, ensures existing target remains unmodified on corrupt‑backup refusal.

## 4. Structured operational logging

- **`lib/logger.ts`** (new): emits single‑line JSON events `{ts, category, message, details}` via `console.log`. `logErrorEvent` reduces any throwable to its class name before emission, preventing raw stack leaks.
- **Usage:** wired into `scripts/backup-db.ts` for success/failure events of backup (`category = backup`) and restore (`category = restore`). No per‑request logging added (keeps noise minimal).
- **Tests:** `tests/logger.test.ts` (4 new tests): format, no‑details, errorClass string handling, formatLogEvent keeps error inside `details` object. All pass.

## 5. Health and operational logging improvements

- **Health endpoint** unchanged and fully verified: 200 / 503, no info disclosure, `no-store` cache header; covered by unit test (`tests/health.test.ts`) and E2E (`GET /api/health` in phase F/Phase G runs).
- **No noisy request‑level logging** was added; operational events are limited to maintenance events (backup, restore, health probes).

## 6. Failure handling (reviewed)

- Existing guarantees preserved: transactional order/quote mutations (savepoints); idempotent retries (order `idempotency_key`, quote conversion `quote:<id>`); strict lifecycle DAGs on server; fail‑safe rate‑limit fallback; upload validation; login dual‑bucket persistence.
- No code changes needed; documented as part of the reliability baseline.

## 7. Deployment documentation

- **`docs/DEPLOYMENT.md`** (updated): added §9 Phase G — CI workflow details, backup/restore hardening summary, structured logging description, health/failure limits, and go‑live checklist item 9 (CI green on merge). 
- **`docs/DEPLOYMENT-AR.md`** (updated): appended English Phase G add‑on section (same content in English, marked as add‑on).
- **`docs/TEST-REPORT.md`** (updated): added §11 Phase G — reliability summary, CI, backup/restore hardening, logger, test results table (88/88 units, 23 E2E, 66 browser).
- **`docs/PROJECT-STATUS.md`** (updated): §2 Phase G notes (CI, backup/restore, logger, security audit findings).
- **`docs/COMPLETION-PLAN.md`** (updated): Phase F row and new Phase G row added to the stages table.
- **`docs/ARCHITECTURE.md`** (updated): Phase G English note appended (CI, backup hardening, logger, no security weakening).
- **`docs/SECURITY-REVIEW.md`** (updated): Phase G English note appended (no control weakening, dependency audit outcome, remaining limitations documented).

## 8. Dependency and security review

- Full `npm audit` (including dev dependencies): 8 `moderate` severity advisories, all in the development toolchain (`minimatch` → `eslint-config-next` breakage). **Production** (`--omit=dev`) is clean — 0 vulnerabilities.
- Fix path requires a breaking downgrade of `eslint-config-next`, which is deferred as a known limitation; documented in `docs/SECURITY-REVIEW.md` and `docs/PROJECT-STATUS.md`.
- No production runtime packages were changed or upgraded.

## 9. Required tests (added/updated)

- `tests/backup.test.ts`: +3 new cases (missing backup refusal, failed restore safety, stale sidecar removal); total backup tests 8.
- `tests/logger.test.ts`: 4 new cases (format, no‑details, errorClass string handling, formatLogEvent nested error); all pass.
- Existing test suites: typecheck PASS, lint PASS, unit 88/88, E2E 23/23, browser 66/66, build 49 routes, audit 0.

## 10. Exact verification results (2026-11-05)

| Command | Result |
|---|---|
| `npm.cmd run typecheck` | PASS (no errors) |
| `npm.cmd run lint` | PASS (no errors/warnings) |
| `npm.cmd test` | **88/88** PASS (81 original + 3 backup‑modified + 4 logger new) |
| `npm.cmd run test:e2e` | PASS (23/23 HTTP E2E checks; isolated temp DB) |
| `npm.cmd run test:browser` | PASS (66/66: 33 tests × desktop+mobile, including storefront header, product detail, quote‑only, configurator a11y, order lookup, WhatsApp format, viewports) |
| `npm.cmd run build` | PASS (49 routes) |
| `npm.cmd audit --omit=dev` | **0 vulnerabilities** |
| `npm.cmd audit` (full, dev included) | 8 moderate (dev‑only, minimatch chain; fix deferred) |

## 11. Remaining operational requirements

- **No Core Web Vitals measurement** — requires production Lighthouse/RUM; scores not claimed.
- **Search `LIKE %…%`** scans the small active set (11 products); justified only when catalog grows; consider FTS5 at scale.
- **CSP `'unsafe-inline'`** remains for `script-src`/`style-src` until a nonce architecture is implemented (per‑request nonce + `next.font`/`next.image` integration); not implemented in Phase G to avoid risky change.
- **Owner / ops actions required**: real pricing data, contact channels, payment/shipping policies, VPS + Nginx/SSL persistent disk, backup/restore drill on production‑like env, manual RTL/visual/contrast review, CAPTCHA/MFA decision, distributed rate‑limit review for multi‑instance, antivirus scanning if needed.
- CI `.github/workflows/ci.yml` is in place but not `committed` per project rule; the workflow file and all new source files remain **uncommitted** local changes.

---

*End of Phase G report.*