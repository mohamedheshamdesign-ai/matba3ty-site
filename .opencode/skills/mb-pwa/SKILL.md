---
name: mb-pwa
description: Verify Matba3ty PWA installation, mobile input, offline recovery, worker updates and real device gaps.
---
Read docs/architecture/architecture-decisions.md, src/app/manifest.webmanifest, public/sw.js, public/offline.html and tests/e2e/recovery.spec.ts. Keep browser emulation results separate from physical Android Chrome and iPhone Safari observations.

1. Check manifest scope, start URL, icons, deep links, installation guidance and standalone launch. Verify navigation back to product, quote and tracker. Check safe areas, landscape orientation, virtual keyboard, sticky summaries and one-handed file selection.
2. In an isolated fictional demo profile test first visit, controlled reload, interrupted transfer, offline navigation, recovery and an update while a cart is open. Confirm only the intended public assets are cached. Verify prior owned cache retirement and unrelated cache preservation. Confirm there is no background order, payment or artwork replay.
3. Reconnect, recover the exact saved action, revalidate stale selections and verify any private reference handoff across browser and installed sessions. Do not assume shared storage. Record OS, browser, installation mode, worker version, evidence and gaps. Use NEEDS.md for pending approved HTTPS and device checks.
