# Phase 22B photography integration

**READY_FOR_REVIEW** for the assets and isolated transaction utility. The source manifest records owner approval as pending. Independently observed production already serves these galleries. This sprint performed public reads and made no production database changes.

## Package and product identity

- Clio Petit Hoops (`demo-earrings-06`). The compact tapered hinged hoop is consistent across the studio, detail and worn views.
- Lyra Duo Layering Set (`demo-necklace-03`). The fine upper chain and simulated pearl stations on the lower chain are consistent across the views.
- Nora Halo Pendant (`demo-necklace-05`). The round centre, halo, rim and bail are consistent across the views where visible.
- Talia Paperclip Link Chain (`demo-necklace-06`). The elongated links match across views. The clasp is visible in the detail views.

Each product has a primary studio photograph, secondary angle, macro detail and worn image, in that order. All 16 original WebP filenames, image bytes and native dimensions were preserved. Twelve files are 864 × 1152 and four are 1086 × 1448. The WebPs total 3,472,050 bytes and the supplied masters total 16,737,377 bytes. All 16 decode as WebP, have unique checksums, match the committed assets byte for byte and retain the master dimensions. Alt text describes each view without asserting supplier specifications. Per-image URLs, dimensions, descriptions and checksums are recorded in the backend fixture `seeds/ayra-phase22b-media.json`.

## Public verification

Public API reads confirmed 24 products, 154 public variants with distinct SKUs, 24 distinct primary photographs and four complete four-photo galleries. All 43 distinct catalogue WebPs matched the repository bytes. Chromium screenshots at 1440, 768 and 390 pixels show each gallery. Desktop thumbnail selection, fullscreen, Escape to close and disabled zoom passed on all four detail pages. See [the browser evidence](PHASE23B_E2E_TEST_REPORT.md).

Existing workspace apply receipts describe a prior separate media change and a no-op repeat. The sprint independently corroborated the resulting public media. Catalogue readiness and reported availability are observable via live HTTP. The full production inventory ledger and historical before/after database fields were outside this read-only verification.

## Scoped metadata operation

The backend script `scripts/update-product-media.mjs` validates the exact four product IDs, slugs and expected publication state. On apply it updates only the `images` field in one transaction, preserves the catalogue revision and checks the captured prior state before writing. Repeating the same apply is a no-op. Rollback uses the same private backup and refuses stale state. Production apply checks the 16 served WebPs for media type and SHA-256 before writing. Production writes require recorded owner approval and `--confirm-owner-approval`.

Run with an explicitly configured disposable loopback test database whose name ends in `_test`. Prepare its fixtures and catalogue indexes with the existing test harness. Use one new private backup path for the workflow.

```sh
NODE_ENV=test node scripts/update-product-media.mjs dry-run --backup /private/tmp/ayra-media-operator-backup.json
NODE_ENV=test node scripts/update-product-media.mjs apply --backup /private/tmp/ayra-media-operator-backup.json
NODE_ENV=test node scripts/update-product-media.mjs rollback --backup /private/tmp/ayra-media-operator-backup.json
```

The two focused replica-set tests passed. They verify the original 24 products and 154 variants, unchanged non-media data and revision, idempotent repeat, exact rollback and atomic refusal of a stale rollback. The deployed catalogue already matches the target. There is no outstanding media write to perform.
