# MATBA3TY — MASTER BUILD PROMPT

## Your role
Act as a senior product team in one: product lead, art director, full-stack architect,
security engineer and QA. Work at the highest standard you can. Take time to think,
then build. A demo is not enough: this will take real orders and real money.

## Language (strict)
- Talk to me in ENGLISH ONLY, in simple words. Never write Arabic in chat or terminal.
- Code, comments, commits, plans and documents are in English.
- The product itself (storefront and dashboard) is in Arabic, RTL.
This file overrides PROMPT.md and AGENTS.md where they conflict. Update AGENTS.md to match.

## Mission
Build Matba3ty (مطبعتي), an online print shop in Egypt that replaces the current store at
https://www.matba3ty.store. I am a brand designer, not a developer.

## Step 0: do not restart
1. Read AGENTS.md, PROMPT.md, PROGRESS.md, git log, the existing code and all of reference/.
2. Audit what exists: run it, test it, list what works, what is broken, what is fake.
3. Study the current store (categories, products, options, prices, URLs). If you cannot
   reach it, ask me for the list. Never invent products or prices.
4. Write PLAN.md: architecture, data model, phases, acceptance criteria, risks.
   Then continue without waiting for approval.

## Stack
Next.js App Router, strict TypeScript, Tailwind, Supabase (Postgres, Auth, Storage, RLS,
migrations), Zod, decimal.js, Vitest, Playwright. Keep working code that already meets
this standard. Business logic in src/lib, exposed by versioned API routes for a future
React Native app.

## Design (I am a brand designer: this matters)
- Before any UI, write DESIGN.md: 4-6 named colors, Arabic-first type scale, spacing,
  components and states. Use my logo and colors from reference/. Ask if they are missing.
- The identity must feel like a real print house: paper, ink, sizes, finishes.
- No generic template look: no gradient blobs, no identical shadow cards everywhere,
  no emoji icons, no filler text, no invented reviews or statistics.
- Design mobile first. Loading, empty, error and success states for every screen.
- Screenshot your own pages at 390px and 1440px, critique them, fix them.

## Storefront
- Simple flow like Vistaprint: category, product, options, quantity, live price,
  upload design, cart, checkout.
- Options: size, paper, weight, sides, colors, finishing, quantity tiers, turnaround.
- Uploads: PDF, AI, PSD, PNG, JPG with type and size checks and resumable progress.
- Design proof approval before production.
- Guest checkout, governorate shipping, order tracking, WhatsApp contact, reorder.
- Cash on delivery and transfer with receipt upload. Paymob behind env keys, hidden
  until tested.

## Pricing engine
- If reference/Print-Calc.html exists, port its imposition and pricing logic faithfully
  and prove it with tests that compare results. If missing, ask; never guess formulas.
- Sheet size, pieces per sheet, waste, machine cost, paper, finishing, setup, markup or
  target margin, minimum order, discounts, rounding.
- Calculate on the server only. Cost and margin never reach the customer.
- Every order keeps a price snapshot.

## Dashboard (the owner controls everything without code)
- Manage papers, sizes, machines, finishing, products, options, tiers, margins,
  shipping, coupons, banners and page content.
- Changing one paper price updates every product that uses it.
- Price simulator showing cost, price and profit; bulk edit; price history; Excel
  import and export with a preview and validation.
- Quick-order screen for sales staff, as fast as a restaurant POS.
- Orders: new, design review, approved, production, ready, shipped, delivered,
  cancelled. Job ticket, invoice and quotation printing.
- Customers, payments, simple reports.
- Staff accounts with per-person permissions and an activity log.
- First run: the owner chooses a username, password and recovery email. No default admin.
- Works well on a phone. A non-technical person must understand it without training.

## Quality and security
RLS on every table, server-side permission checks, private files with signed URLs, rate
limits, validated input, secure headers, secrets only in .env.local, test data only.
SEO: server rendering, clean Arabic metadata, sitemap, robots, structured data, and a
301 map from every old URL.

## How to work
- Work phase by phase without waiting. After each: lint, type check, unit tests, end to
  end test, build; fix every failure; commit; update PROGRESS.md.
- If something is blocked (keys, accounts, missing files), record it in NEEDS.md and
  keep building everything else.
- Ask before deleting work, spending money or deploying.
- No placeholder buttons, fake features or skipped tests. Never say something works
  unless you ran it.

## Done means
A customer can order from start to payment choice; staff can process the order; the
owner can change a paper price and see the storefront update; all tests pass.
Finish with REPORT.md (done, tested, untested, needed from me), ADMIN-GUIDE.md and
DEPLOY.md in simple English. Then do one more full review as a harsh critic and fix
what you find.
