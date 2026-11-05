# Phase H — Security Risk Assessment

## H4 — Security Risk Assessment

### Unresolved Security Items from Previous Phases

This assessment classifies each outstanding security item by:
- **Risk level** (Blocker / High / Medium / Low)
- **Business impact** if exploited
- **Launch blocker** (whether it prevents launch)
- **Recommended mitigation**
- **Approval required** (owner / infrastructure / both)

| # | Item | Current State | Risk | Business Impact | Blocker? | Mitigation | Approval |
|---|---|---|---|---|---|---|---|
| 1 | **Explicit CSRF token architecture** | No explicit CSRF token implementation. Forms rely on NGINX/proxy trust and `TRUSTED_ORIGINS` origin validation. | Medium | Attacker from trusted origin could forge form submissions; limited cross-origin risk since app only serves itself. | No — same-origin policy + NGINX trusted headers reduce risk. **Mitigate:** Add CSRF tokens for admin forms and external POST endpoints. **Owner approval:** Not blocking launch if NGINX trusted proxy is confirmed; add CSRF before onboarding external integrations. | Infrastructure (NGINX) + Owner |
| 2 | **CAPTCHA and MFA** | No CAPTCHA on public forms (quote request, contact). No MFA for admin account. | Medium | Brute-force on admin login; spam on public forms. | No — admin login has rate limiting (dual-bucket: per-IP + per-IP+email). Public forms are quote-only; spam risk moderate. **Mitigate:** Add reCAPTCHA or hCaptcha on admin login and public quote/request forms if spam becomes issue. **Owner approval:** Not blocking launch; add if spam/adversarial traffic observed. | Owner |
| 3 | **Fixed-window rate limits** | Fixed-window rate limits in `lib/rate-limit.ts` with persistent DB buckets (migration v2). Two buckets: per-IP and per-IP+email. Login has dual-bucket rate limit. | Medium | Single-instance rate limits effective; distributed deployment would need Redis or similar. | No — app is designed for single-instance. **Mitigate:** Document single-instance assumption; if multi-instance ever needed, add Redis-based rate limiting. **Owner approval:** Not blocking launch for single-instance deployment. | Infrastructure |
| 4 | **Multi-instance rate limiting** | Rate limits stored in SQLite `rate_limits` table (migration v2), so they survive restarts and are shared within one DB. **No cross-instance sharing** — each VPS process has its own rate-limit state. | High | If app ever scales to multiple VPS instances, rate limits would not be shared, allowing circumvention. | Yes — for distributed deployments. **Mitigate:** Document that current architecture is single-instance only. If multi-instance needed, add Redis-backed rate limiting before scaling. **Owner approval:** Required before any distributed deployment. | Owner (for scaling plans) |
| 5 | **Antivirus scanning for customer uploads** | No antivirus scanning of uploaded files. `lib/uploads.ts` validates MIME type and file signatures (PDF, AI, EPS, PSD, PNG, JPG, JPEG). Max upload: 15 MB, max 3 files per upload. | Medium | Malicious files (exe, scripts) could be uploaded if MIME/sig checks are bypassed. **Mitigate:** Run uploads directory outside `public/`, set file permissions `600`, consider external virus-scanning service at NGINX level. **Owner approval:** Not blocking launch if uploads are stored outside `public/` with strict permissions. | Both |
| 6 | **CSP `unsafe-inline`** | CSP in `next.config.ts`: `script-src 'self' 'unsafe-inline'` / `style-src 'self' 'unsafe-inline'`. `'unsafe-inline'` required for Next.js hydration/bootstrap scripts; nonce architecture not implemented. | High | Without nonce, CSP offers limited XSS protection; inline scripts/styles bypass restriction. **Roadmap:** Per-request nonce architecture requires `next/font`/`next.image` integration and server-side nonce generation — risky change without regression testing. | Yes — for strict CSP compliance. **Mitigate:** Document as known limitation; do not remove `'unsafe-inline'` without nonce architecture. **Owner approval:** Required before any CSP tightening; not blocking launch with current CSP. | Owner |
| 7 | **Reverse proxy trust** | App requires NGINX reverse proxy with `Host $host` + `X-Forwarded-Host $host` + `X-Forwarded-Proto $scheme` set (not appended). `TRUSTED_ORIGINS` env var must cover all hostnames. Without proxy, app directly exposed — clients could spoof `X-Forwarded-For` and `X-Forwarded-Proto`. | High | No proxy → rate-limit bypass via IP spoofing; origin validation failures (403); session/CSRF issues. **Mitigate:** NGINX must be configured before public exposure. **Owner approval:** Required — NGINX is infrastructure, not app code. | Infrastructure |
| 8 | **Session/rate-limit persistence** | Buckets in SQLite survive restarts within one instance. No distributed persistence. | Medium | Single-instance OK; multi-instance would lose sharing. **Mitigate:** Document single-instance assumption. | No — single-instance by design. | Infrastructure |

### Critical Security Blockers for Launch

The following items **block launch** until resolved or explicitly accepted by the owner:

1. **Reverse proxy not configured** — Application cannot be publicly exposed without NGINX proxy with trusted headers. This is a hard blocker.
2. **No payment gateway integrated** — If the business intends to accept online payments, a payment provider must be integrated and configured. If "manual payment only" (bank transfer/cash on delivery), this is acceptable with clear instructions.
3. **CSP `unsafe-inline` pending nonce architecture** — Owner must explicitly accept this as a known limitation. Removing it without nonce implementation would break the Next.js app.
4. **No SSL/TLS certificate** — HTTPS is required for production; without a cert, the site cannot serve over HTTPS. Owner must provision a certificate.
5. **No domain configured** — `NEXT_PUBLIC_SITE_URL` must point to a real domain with DNS A/AAAA records pointing to the VPS IP.

### Non-Blockers (Documented Limitations)

These are acknowledged security limitations that do not block launch but should be addressed in future phases:

- **No explicit CSRF tokens** — Mitigated by NGINX trusted headers + same-origin policy.
- **No CAPTCHA/MFA** — Rate limiting + admin session protection are in place; add if spam/brute-force observed.
- **Fixed-window rate limits** — Documented single-instance assumption; Redis needed for multi-instance.
- **Multi-instance rate-limit behavior** — Not applicable until distributed deployment.

### H4 Summary Recommendations

| Priority | Item | Action | Owner / Infra |
|---|---|---|---|
| **P0 (must before launch)** | NGINX reverse proxy with trusted headers | Configure NGINX per `deploy/nginx.conf.example` | Infrastructure |
| **P0 (must before launch)** | SSL/TLS certificate for `NEXT_PUBLIC_SITE_URL` | Provision via Let's Encrypt or purchased cert | Owner / Infra |
| **P0 (must before launch)** | Domain name DNS pointing to VPS | Update DNS A records | Owner |
| **P0 (must before launch)** | Payment method decision & implementation | Choose: manual (CoD/bank transfer) or gateway (Stripe/PayPal) | Owner |
| **P1 (should before launch)** | CSP nonce architecture (remove `'unsafe-inline'`) | Implement per-request nonce + `next.font`/`next.image` integration — planned for post-launch | Owner (technical resource) |
| **P1 (should before launch)** | CAPTCHA on admin/login/public forms | Add reCAPTCHA/hCaptcha if spam observed | Owner |
| **P1 (should before launch)** | Antivirus scanning for uploads | Consider external virus-scanning at NGINX level or in upload pipeline | Both |
| **P2 (future)** | Distributed rate limiting (Redis) | Required only if multi-instance deployment planned | Owner (scaling decision) |
| **P2 (future)** | Explicit CSRF tokens on all forms | Add if admin forms or external integrations added | Owner |

### Launch Gate Integration (H4)

| Gate | Security Blocking Status | Resolution Needed |
|---|---|---|
| 9. Trusted reverse proxy verified | **BLOCKED** | NGINX must be configured and tested |
| 10. Critical security blockers resolved or accepted | **BLOCKED** (5 items) | See table above — owner must accept or resolve |