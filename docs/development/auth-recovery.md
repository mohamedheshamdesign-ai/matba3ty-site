# Managed administrator recovery

Initial managed accounts use provider-side salted password hashing, protected `app_metadata`, a required-password-change flag and a random credential generation. The application stores no plaintext password. A password login produces an HttpOnly proof bound to that exact verified access token and environment. The initial credential is delivered only through a current-Windows-user protected owner flow.

`State.authChanges` is a durable, revision-checked per-account reservation. It holds only operation ID, Auth UUID, expected generation, phase and start time. Provider calls are outside retryable shop mutations. A successful password update rotates the generation, clears the forced flag, revokes refresh sessions and requires a new password login. Previous access/proof pairs fail generation validation. Ordinary logout removes local cookies; a provider revocation error is reported without claiming all copied access JWTs were immediately invalidated.

## Uncertain results

Never automatically repeat an Auth password update. An `updating` reservation can outlive an interrupted process and intentionally blocks login. Time alone is not a reason to clear it. The existing separate owner account must remain active until the replacement is verified.

1. Keep the affected application deployment and workers identifiable. Stop issuing further credential operations for that Auth UUID.
2. Read the exact reservation and revision through the operator's private provider flow. Export the matching shop document and private-object inventory locally; do not put tokens, passwords or Auth metadata in a shared report.
3. For `reserved`, establish that the worker cannot proceed and release only the exact operation. The transition to `updating` is fenced by operation identity; a released reservation cannot authorize its old worker.
4. For `updating`, reconcile `password_change_id`, current generation, provider activity and the worker's completed/cancelled state. Establish that no earlier provider write remains capable of completing. A single unchanged read or timeout is insufficient.
5. Reconcile global revocation, set a new managed generation/password only under this same serialized protocol if needed, and perform a fresh password login. Preserve unrelated Auth metadata and existing staff identity.
6. Release only the owned reservation using an expected-revision save. Cleanup is idempotent and cannot recreate an obsolete lock or remove another operation. Verify auth status, denied old cookie pairs and permitted new access afterward.

These are operator reconciliation instructions, not a claim of a hosted recovery rehearsal. No automatic expiry, broad unlock or destructive reset is provided. Full recovery also needs provider Auth and private-object backups; the application export alone does not contain password hashes or object bytes.
