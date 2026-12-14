# AYRA — ADM-03 Production Readiness, Migration & Release Report

## 1. Release Scope & Git Audit

| Component            | Branch                                 | Baseline (`origin/main`) | Verified Scope                                                                                                                                                                           | Working Tree |
| -------------------- | -------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Backend              | `feat/ayra-adm03-backend`              | `931b49f`                | ADM-03 Customers, Discounts & Staff/Audit APIs, `nullableInteger(1)` Promotion schema hardening, additive index migration (`prepare-adm03-storage.mjs`)                                  | Clean        |
| Frontend Integration | `feat/ayra-adm03-frontend-integration` | `adb697c`                | Live `adm03ApiAdapter` wiring (`VITE_ADM03_DATA_MODE=integration` dev-only), gated production nav, contract parity env hook, `accept-adm03.mjs` / `preview-adm03.mjs` acceptance harness | Clean        |

- Verified zero merge conflicts against `origin/main` in both repositories, zero committed secrets/`.env` files, and zero temporary runtime artefacts (`ayra-adm03*` temp dirs removed after runs).
- Verified existing ADM-01 and ADM-02 functionality (`Overview`, `Products`, `Categories`, `Collections`, `Inventory`, `Media Library`, `Orders`, `Settings`) remains intact with `autoIndex: false` and `autoCreate: false` preserved on all backend Mongoose models and `createDatabase()`.
- Verified storefront checkout purchasing, COD, checkout discount application, Cloudinary direct uploads, and staff mutation APIs (`503`) remain disabled.

---

## 2. API Contract Parity & Rate-Limit Verification

- **Shared API Contract Parity (`frontend/shared/tests/apiContractParity.test.js`)**:
  - Executed with `BACKEND_API_CONSTANTS_PATH` pointing to `backend/src/constants/api.js`.
  - Confirmed identical `API_VERSION` (`'v1'`), `API_BASE_PATH` (`'/api/v1'`), `REQUEST_ID_HEADER` (`'X-Request-Id'`), and all `10` `ERROR_CODES` entries (`3` files, `15/15` tests passed, `0` skipped).
- **Rate-Limit Isolation (`RATE_LIMIT_MAX`)**:
  - Backend default (`RATE_LIMIT_MAX = 300` per `900_000 ms` window in `backend/src/config/env.js`) and `src/middlewares/rateLimiter.js` are completely unchanged.
  - The elevated `RATE_LIMIT_MAX` (`2000`, overridable via `PREVIEW_RATE_LIMIT_MAX`) is strictly isolated to `frontend/scripts/preview-adm03.mjs` for 25-viewport React StrictMode reload bursts during automated acceptance.
  - Measured a normal authenticated SPA session (`Overview` → `Customers` search/profile/note save → `Discounts` create → `Staff & Access` directory/roles/audit → ADM-02 `Products`/`Categories`/`Collections`/`Inventory`/`Media`/`Orders`/`Settings`) against `PREVIEW_RATE_LIMIT_MAX=300`: observed **`57 / 300` API requests (`19.0%`)** and **`0` HTTP `429` responses**.

---

## 3. Read-Only Production Database Inspection (`ayra_production`)

Connected read-only (`autoIndex: false`, `autoCreate: false`, `readPreference: 'secondaryPreferred'`) to `ayra_production` without mutating collections, indexes, or documents:

- **Existing Collections Observed (`14`)**: `authsessions`, `catalogue_write_control`, `categories`, `checkoutquotes`, `collections`, `commerceorders`, `commercereceipts`, `customercommerces`, `inventories`, `paymentevents`, `products`, `productvariants`, `stockadjustments`, `users`.
- **Target Collection Counts & Schema Compatibility**:
  - `users`: **`2` documents**, `6` existing indexes (`_id_`, `publicId_1` unique, `email_1` unique, `recovery.digest_1` unique partial, `verification.digest_1` unique partial, `unique_google_customer_uid` unique partial). **Schema validation**: `2 / 2` existing documents passed `User.validate()` with `0` extra/unexpected keys or failures.
  - `promotions`: **Does not exist yet** (`0` documents, `0` indexes).
  - `adminbusinessevents`: **Does not exist yet** (`0` documents, `0` indexes).

### Proposed Additive Index Migration Table (`10` Indexes)

| Collection            | Docs | Index Name                                                | Ordered Key                                                            | Existing Match              | Conflicts / Duplicates | Unique / Partial / Sparse | Expected Query Improvement & Migration Risk                                                            |
| --------------------- | ---- | --------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------- | ---------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------ |
| `users`               | 2    | `adm03_customer_registration`                             | `{ role: 1, createdAt: -1, publicId: -1 }`                             | None                        | None (`0` conflicts)   | Non-unique                | Supports default newest-registered customer directory & pagination; additive, zero lock risk at 2 docs |
| `users`               | 2    | `adm03_customer_status_registration`                      | `{ role: 1, status: 1, createdAt: -1, publicId: -1 }`                  | None                        | None (`0` conflicts)   | Non-unique                | Supports status-filtered (`active`/`disabled`/`suspended`) customer listings                           |
| `users`               | 2    | `adm03_customer_name`                                     | `{ role: 1, fullName: 1, publicId: 1 }`                                | None                        | None (`0` conflicts)   | Non-unique                | Supports `sortBy=fullName` and literal prefix scans on customer names                                  |
| `promotions`          | 0    | `publicId_1`                                              | `{ publicId: 1 }`                                                      | None (`collection missing`) | None (`0` dupes)       | Unique                    | O(1) lookup by promotion public ID; creates `promotions` collection                                    |
| `promotions`          | 0    | `adm03_coupon_code`                                       | `{ code: 1 }`                                                          | None (`collection missing`) | None (`0` dupes)       | Unique                    | Enforces global coupon code uniqueness across active & archived promotions                             |
| `promotions`          | 0    | `createdAt_-1_publicId_-1`                                | `{ createdAt: -1, publicId: -1 }`                                      | None (`collection missing`) | None                   | Non-unique                | Supports default `createdAt` promotion directory sorting & paging                                      |
| `promotions`          | 0    | `startsAt_1_publicId_1`                                   | `{ startsAt: 1, publicId: 1 }`                                         | None (`collection missing`) | None                   | Non-unique                | Supports `startsAt` promotion schedule sorting & paging                                                |
| `adminbusinessevents` | 0    | `publicId_1`                                              | `{ publicId: 1 }`                                                      | None (`collection missing`) | None (`0` dupes)       | Unique                    | Unique event identifier index; creates `adminbusinessevents` collection                                |
| `adminbusinessevents` | 0    | `domain_1_resourceId_1_action_1_createdAt_-1_publicId_-1` | `{ domain: 1, resourceId: 1, action: 1, createdAt: -1, publicId: -1 }` | None (`collection missing`) | None                   | Non-unique                | Supports customer note/status & promotion audit lookups per resource                                   |
| `adminbusinessevents` | 0    | `createdAt_-1_publicId_-1`                                | `{ createdAt: -1, publicId: -1 }`                                      | None (`collection missing`) | None                   | Non-unique                | Supports chronological `GET /admin/access/audit` pagination                                            |

- **Rollback / Drop Considerations**: Leaving additive indexes in place during an application rollback is safe (zero conflict with prior `931b49f` schemas). No existing `users` index is modified or dropped.

---

## 4. Migration Script & Deployment Sequence

### Additive Migration Tool (`backend/scripts/prepare-adm03-storage.mjs`)

- Connects with `autoIndex: false, autoCreate: false`.
- Verifies connected `db.databaseName` equals the explicit `<databaseName>` CLI argument (`Database name mismatch` aborts immediately).
- `--plan <databaseName>`: Read-only dry-run inspecting all `10` indexes and unique duplicate constraints (`ADM-03 dry-run plan completed`). Verified against `ayra_production` (`10 pending`, `0 blocked`).
- `--apply <databaseName> [--confirm-approved-migration]`: Applies only missing indexes idempotently after requiring primary replica-set health (`isWritablePrimary`) and explicit `--confirm-approved-migration` when targeting `ayra_production`. Verified idempotent in `src/tests/live/adm03Migration.live.test.js` (`10` created on first apply, `0` on rerun).

### Safest Sequential Deployment Order

1. **Dry-Run Storage Verification (Zero Mutations)**: Run `node scripts/prepare-adm03-storage.mjs --plan ayra_production` against production environment variables and confirm `10 pending` (`0 blocked`).
2. **Owner-Approved Additive Migration**: With explicit approval, execute `node scripts/prepare-adm03-storage.mjs --apply ayra_production --confirm-approved-migration`. Verify `ADM-03 additive indexes applied and verified`.
3. **Deploy Backend (`feat/ayra-adm03-backend`)**: Keep existing production environment variables (`MONGODB_URI`, `MONGODB_DB_NAME=ayra_production`, `CLIENT_ORIGIN`, `ADMIN_ORIGIN`, `AUTH_ADMIN_TOTP_KEY`, Firebase config, purchasing/checkout-discounts/COD/Cloudinary/staff-mutations disabled).
   - _Backward compatibility_: Existing production frontend `adb697c` continues operating cleanly against the updated backend. Should the backend deploy prior to Step 2, `businessStorage()` fails closed with `503 ADM-03 storage has not been prepared` on ADM-03 endpoints while all ADM-01/ADM-02 routes remain operational.
4. **Backend Smoke Checks (Read-Only)**: Verify `/api/v1/health`, `/api/v1/ready/writes`, admin/customer session isolation, existing ADM-02 catalogue/Media Library reads, and ADM-03 `/api/v1/admin/customers|discounts|access` returning real production counts (`2` users, `0` promotions, `0` audit events).
5. **Frontend Release Gate (`feat/ayra-adm03-frontend-integration`)**: Keep ADM-03 production navigation **off** until the owner approves production activation of a reviewed live release gate; `VITE_ADM03_DATA_MODE` remains non-production/dev-only and `adm03PreviewFixtures` stay stripped from `dist/`.

### Rollback Procedure

1. **Frontend Rollback First**: Restore unified production deployment to `adb697c`.
2. **Backend Rollback Second (if needed)**: Restore backend deployment to `931b49f`.
3. **Preserve Storage State**: Do **not** drop `promotions`, `adminbusinessevents`, or additive `users` indexes during rollback; existing disabled customers remain disabled (`authVersion` incremented, sessions cleared) unless explicitly reinstated by an operator.

---

## 5. Remaining Owner Approvals & Blockers Before Production Activation

- Explicit owner approval to execute the additive index migration on `ayra_production`.
- Privacy/audit policy decision for saved customer addresses (`addressesSupported: false` today) and customer-note retention.
- Definition of live revenue/order/returning-customer criteria and refund treatment (`liveCommerceMetrics: false` today).
- Commercial approval for checkout discount evaluation, first-order rules, stacking, caps, and rounding (checkout discounts remain off).
- Identity/MFA/invitation policy and shared last-owner RBAC enforcement before enabling staff creation/role mutations (`staffMutations: false` today).

---

## 6. Final Production Readiness Verdict

**CONDITIONAL PASS** — All code, schema validation, contract parity (`15/15`), live disposable DB migration/integration (`13` files), rate-limit isolation (`57/300` normal SPA usage), frontend builds/tests, full-stack acceptance, and read-only `ayra_production` compatibility checks pass cleanly. Transitioning from staging/draft PRs to live production awaits explicit owner approval for: (1) executing the `ayra_production` additive index migration, and (2) deciding whether ADM-03 admin navigation should be enabled in production via a reviewed capability flag.
