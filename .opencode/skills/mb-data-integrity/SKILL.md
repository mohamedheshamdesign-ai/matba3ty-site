---
name: mb-data-integrity
description: Check defensive data handling, privacy, server authority, payment and order consistency, and backup recovery in Matba3ty.
---
Trace the requested lifecycle through docs/API.md, src/app/api/v1, src/lib and the relevant Supabase migration. Work with fictional fixtures only. For each operation record actor, allowed data, server validation, authoritative record, persistence boundary, public response, retained data and recovery action.

1. Keep price, product availability, payment state and staff authorization server-owned. Verify customer output omits costs and private staff fields. Use the documented role policy and minimize identifying data in logs, storage and browser captures.
2. Check the order snapshot, confirmation lookup and idempotent handling of an exact retry. Different reviewed details require explicit reconciliation. Verify a lost response never automatically creates a second order. Reconcile payment against the saved order and amount using the existing sandbox policy. Keep pending, confirmed and reversed states distinct.
3. For uploads follow ownership through parts, assembly, private object, quote or order attachment, expiration and recovery. Validate the approved file policy at the server boundary. Keep temporary links out of reports and caches. Record unknown retention and scanning decisions in NEEDS.md.
4. For recovery distinguish shop state, authentication records and private object bytes. Use the existing fictional local backup test. Check counts, associations and checksums. Follow DEPLOY.md for hosted authorization. A local export check alone cannot establish hosted recovery.

Return control, source, observed evidence, remaining gap and proposed correction. Do not open environment files or make live service changes.

Use `supabase/migrations/202612140001_shop.sql` and the affected `tests/{backup-restore,orders,payments}.test.ts` and `tests/e2e/operations.spec.ts` for concrete invariants. Activate for permission, persistence, payment, upload and recovery changes. A passing state checksum does not verify Auth or object recovery. Require independent review and actual permission-denial evidence before completion.
