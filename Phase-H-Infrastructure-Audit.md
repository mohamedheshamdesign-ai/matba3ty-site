# Phase H — Production Infrastructure Readiness

## H2 — Production Infrastructure Readiness Audit

### Existing Documentation Review

**`docs/DEPLOYMENT.md`** (updated with Phase G):
- Runtime: one Node.js process (`next start`), Node 24+
- Database: one SQLite file in WAL mode; do not run multiple app processes against it for high write traffic
- Files: customer design uploads on a persistent volume outside `public/`
- **Serverless/ephemeral hosting does NOT work** — database would be lost on every deploy
- Environment variables validated at server start via `instrumentation.ts` → `lib/env-check.ts`

**`docs/DEPLOYMENT-AR.md`**: Arabic version with same content.

**`deploy/nginx.conf.example`**:
- Copy to `/etc/nginx/sites-available/matba3ty`, replace placeholders, then `nginx -t && systemctl reload nginx`
- Environment variables required:
  - `NEXT_PUBLIC_SITE_URL=https://<public-host>` (must match server_name)
  - `TRUSTED_ORIGINS=https://<public-host>,https://<apex-host>` (if both serve)
  - `DATABASE_PATH=/var/lib/matba3ty/matba3ty.db` (persistent volume)
  - `UPLOAD_DIR=/var/lib/matba3ty/uploads` (persistent volume)
- Proxy settings: `Host $host` + `X-Forwarded-Host $host` + `X-Forwarded-Proto $scheme` are SET (not appended)
- `X-Forwarded-For $remote_addr` (not `$proxy_add_x_forwarded_for`) replaces client-supplied header

### Infrastructure Requirements Checklist

| Category | Requirement | Status | Notes |
|---|---|---|---|
| **VPS OS** | Linux (Ubuntu 22.04/24.04 recommended) | **NOT CONFIGURED** | Owner/VPS provider must select |
| **Node.js version** | Node 24+ (built-in `node:sqlite`) | **READY** | CI uses Node 24; app supports Node 24+ |
| **Application startup** | `next start` (production mode) | **READY** | Script: `scripts/browser-server.ts` shows `next start -H 127.0.0.1 -p 3212` |
| **Domain and DNS** | Public hostname matching `NEXT_PUBLIC_SITE_URL` | **NOT CONFIGURED** | Owner must provide domain; DNS records must point to VPS IP |
| **HTTPS and SSL** | TLS certificate (Let's Encrypt or purchased) | **NOT CONFIGURED** | NGINX termination recommended; certs must be in persistent storage |
| **NGINX reverse proxy** | Required — must set `Host $host`, `X-Forwarded-Host $host`, `X-Forwarded-Proto $scheme`, `X-Forwarded-For $remote_addr` | **NOT CONFIGURED** | `deploy/nginx.conf.example` provides template |
| **Trusted forwarded headers** | `TRUSTED_ORIGINS` env var must cover all hostnames serving the site | **NOT CONFIGURED** | App reads `TRUSTED_ORIGINS` at startup via `env-check.ts` |
| **SQLite persistent storage** | Absolute path on persistent volume (e.g. `/var/lib/matba3ty/matba3ty.db`); must survive reboot | **NOT CONFIGURED** | Owner must provision volume; DB in temp dir lost on restart |
| **Uploaded artwork storage** | Absolute path on persistent volume (e.g. `/var/lib/matba3ty/uploads`); must be outside `public/` | **NOT CONFIGURED** | Owner must provision volume; currently defaults to `./var/uploads` (relative) |
| **File permissions** | SQLite: `600`/`644` on file; uploads: `600`/user-owned on files; NGINX must read without execute | **NOT CONFIGURED** | Owner/VPS admin must set |
| **Environment variables** | `.env` file with: `DATABASE_PATH`, `UPLOAD_DIR`, `SESSION_SECRET`, `NEXT_PUBLIC_SITE_URL`, `TRUSTED_ORIGINS` | **PARTIAL** | `.env.example` exists; `.env` not yet created |
| **Admin account setup** | One admin account with secure password; change default on first launch | **PARTIAL** | 1 admin user exists in DB; default password must be changed |
| **Backup destination** | Remote or separate-volume path (e.g. `/srv/backups`); not inside app volume | **NOT CONFIGURED** | `scripts/backup-db.ts` supports `--dest` flag; cron or scheduler needed |
| **Backup schedule** | Automated (e.g. daily via cron); retention policy (e.g. 7 daily + 4 weekly + 1 monthly) | **NOT CONFIGURED** | Owner must schedule; no scheduler in current code |
| **Restore procedures** | documented steps; tested in isolated environment; never restore against `var/matba3ty.db` directly | **PARTIAL** | `tests/backup.test.ts` has 8 test cases; automated drills done in isolation |
| **Log rotation** | Not currently implemented; operational logs via `lib/logger.ts` (JSON lines) | **NOT CONFIGURED** | `logger.ts` emits to `console.log`; external log rotation needed |
| **Health checks** | `GET /api/health` returns 200/503; monitored by uptime system | **READY** | Endpoint verified and tested |
| **Monitoring** | Not currently implemented; would integrate with Prometheus/Datadog etc. | **NOT CONFIGURED** | No monitoring agents or endpoints beyond `/api/health` |
| **Restart behavior** | `next start` resets on crash; no process manager specified | **NOT CONFIGURED** | Owner must use PM2, systemd, or similar |
| **CSP configuration** | `next.config.ts` CSP: `default-src 'self'`; `script-src 'self' 'unsafe-inline'`; `style-src 'self' 'unsafe-inline'`; `img-src 'self' data: blob:` | **READY** (deferred change) | `'unsafe-inline'` pending nonce architecture |

### Key Infrastructure Findings

1. **Persistent storage is mandatory** — The app uses `DATABASE_PATH` and `UPLOAD_DIR` env vars pointing to absolute paths on persistent volumes. Ephemeral/containers without volumes will lose data on redeploy.

2. **NGINX reverse proxy is required** — The app's `TRUSTED_ORIGINS` and rate-limit architecture depend on the NGINX proxy overwriting `X-Forwarded-Host`, `X-Forwarded-Proto`, and `X-Forwarded-For`. Without it, clients can spoof these values and cause:
   - Origin validation failures (403 errors)
   - Rate-limit bypass (client IP spoofing)
   - Session/CSRF issues

3. **Domain + SSL + HTTPS are required for production** — `NEXT_PUBLIC_SITE_URL` must match the public hostname, and SSL must be provisioned for that hostname.

4. **Environment variables must be set before first startup** — `instrumentation.ts` → `lib/env-check.ts` validates at startup; production errors abort startup fast.

5. **Backup and restore** — Already hardened in Phase G with automated tests. Production deployment must include:
   - Backup destination directory (persistent, separate from app volume)
   - Scheduled cron/scheduled backups
   - Restore drill verified in isolated environment

6. **Process manager needed** — `next start` alone won't survive crashes or restarts. Use systemd, PM2, or similar.

### H2 Summary

**Infrastructure not yet ready for production.** The following must be provisioned before launch:

- VPS (Linux, with persistent storage volumes)
- Domain name (DNS A/AAAA records → VPS IP)
- SSL/TLS certificate (for `NEXT_PUBLIC_SITE_URL` hostname)
- NGINX reverse proxy config (with trusted headers)
- Environment `.env` file with all required vars
- Backup destination and schedule
- Process manager (systemd/PM2)
- Log rotation setup

All of the above requires owner/VPS provider action. No fictional data or assumptions.