# Mission
Build Matba3ty (مطبعتي): a production-quality online print shop for Egypt, replacing an
Easy Orders store at www.matba3ty.store. The owner is a brand designer, not a developer.
Talk to him in simple Egyptian Arabic. Code, comments and commits are in English.

# How to work
- Read AGENTS.md, then everything in reference/. Write PLAN.md (phases + acceptance criteria)
  and PROGRESS.md, then build all phases without waiting for approval.
- After each phase: run lint, type check, tests and build; fix failures; commit; update PROGRESS.md.
- On restart, continue from PROGRESS.md. Never rewrite finished work without a reason.
- Stop and ask only for: missing keys, destructive actions, spending money, deployment,
  or a pricing rule you cannot find. Keep building whatever is not blocked.
- No fake features, no placeholder buttons. List honestly what is unfinished or untested.

# Stack
Next.js (App Router) + TypeScript strict, Tailwind CSS, Supabase (Postgres, Auth, Storage,
Row Level Security, SQL migrations), Zod, decimal.js for money, Vitest, Playwright.
Business logic lives in src/lib, exposed through versioned API routes so a React Native
app can reuse it later.

# Storefront
Arabic RTL, mobile first, fast, accessible. Simple sales flow like Vistaprint:
category > product > options (size, paper, sides, finishing, quantity) > live price >
upload design (PDF/AI/PSD/PNG/JPG with type and size checks) > cart > checkout.
Guest checkout, governorate shipping, order tracking, WhatsApp contact.
Payments: cash on delivery and manual transfer with receipt upload. Add Paymob behind
environment keys; keep it hidden until configured and tested.
SEO: server rendering, clean URLs, metadata, sitemap, robots, structured data, and a
301 redirect map file for the old store URLs.

# Admin dashboard (the heart of the project)
The owner controls everything without touching code, as in Print Calc:
- Papers, sizes, machines, finishing, print costs, waste, quantity tiers, markup or
  target margin, shipping fees, discounts, minimum order.
- Products and categories built from those parts, so changing one paper price updates
  every product that uses it.
- Price simulator showing cost, price and profit; bulk edit; price change history;
  Excel import/export with validation.
- Orders (new, design review, approved, production, ready, shipped, delivered,
  cancelled), customers, invoices, sales reports.
- Staff roles (owner, accountant, sales), per-person permissions, activity log, backup export.
- Banners, home page content, contact details.

# Pricing rules
- If reference/Print-Calc.html exists, port its imposition and pricing logic faithfully and
  write tests comparing results. If it is missing, ask before inventing formulas.
- Prices are calculated and verified on the server only. Cost and margin never reach
  the customer's browser.
- Each order stores a price snapshot, so later changes never alter old orders.

# Security
RLS on every table, server-side role checks, private design files with signed URLs,
rate limiting, validated input, secrets only in .env.local.

# Done means
Tests and build pass; a customer can order end to end; the owner can change a paper price
and see it on the storefront; DEPLOY.md and an Arabic ADMIN-GUIDE.md exist.
