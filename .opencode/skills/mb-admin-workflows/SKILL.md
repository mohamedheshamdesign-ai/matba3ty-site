---
name: mb-admin-workflows
description: Improve Matba3ty queues, CRM, quotation conversion, production checks and reports with role-checked records and clear next actions.
---
Activate for dashboard, sales desk, production, customer history or reporting changes. Resolve references from the repository root.

## Method
1. Read ADMIN-GUIDE.md, docs/research/printflow-business-workflows.md, admin-prioritized-improvements.md and src/components/admin.tsx. Name the task, allowed role, state and next action.
2. Trace work-queue.tsx, sales.tsx, quote-desk.tsx and job-editor.tsx through src/lib/admin.ts, orders.ts, quotations.ts and job-management.ts. Preserve reciprocal quote/order links, reviewed totals, exact retries, revision checks, private files and proof/QC gates.
3. Link action-required counts to records. Preserve search, filters and focus on return. Disclose machine/pricing settings progressively. Distinguish attempted contact from delivered messages.
4. Separate estimated/confirmed costs, quotes/bookings, verified collections, reversals and delivered sales. Identify fixtures and pre-launch requests. Never construct stock, supplier debts or treasury without opening inputs.

## Quality and common mistakes
Quote acceptance is not production permission; simulation is not collected payment; upload is not artwork approval. Enforce permissions on the server. Stale refreshes must not unlock uncertain writes.

## Verification
Use tests/e2e/operations.spec.ts, admin-recovery.spec.ts, counter.spec.ts and tests/operational-records.test.ts as relevant. Check unsaved, saved-response-loss, exact replay and permission failures. Capture actual phone/desktop states with mb-browser; obtain independent review. Return evidence and operator dependencies.
