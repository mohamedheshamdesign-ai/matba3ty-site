---
name: mb-storefront-publishing
description: Maintain Matba3ty guided product creation and persistent homepage CMS drafts, previews, publishing, duplication, restoration and catalog media.
---
Activate for product/home editing, banners, featured order, bilingual content and publishing. Resolve references from the repository root.

## Method
1. Read ADMIN-GUIDE.md, docs/API.md, src/components/product-manager.tsx and home-editor.tsx. Identify draft, publication, revision and permission.
2. Trace src/lib/home-content.ts, store-media.ts and admin.ts. Preserve original IDs/configurations and historical orders. Public cover media and private artwork have different permissions.
3. Reuse the wizard and preview. Explain pricing mode. Duplication starts private; archive differs from deletion. Preserve restoration of the previous home.
4. Require persistent, version-checked publication. Verify the actual storefront and editor after reload in separate sessions.

## Quality and common mistakes
Never overwrite another editor's revision, publish fixtures, replace server prices or use private artwork as a cover. Preserve unsaved edits, bilingual text and mixed-direction references after refresh.

## Verification
Run tests/publishing.test.ts and tests/e2e/merchandising.spec.ts as affected. Verify create/edit/duplicate/archive, failed save, reload, preview/publish/restore and historical snapshots. Compare catalog/home after reversible fixtures. Apply mb-art-direction and mb-browser; request independent review.
