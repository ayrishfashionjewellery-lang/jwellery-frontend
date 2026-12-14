# AYRA ADM-03 full-stack acceptance

## Local integration scope

Frontend branch `feat/ayra-adm03-frontend-integration` is based on production `adb697c` and prepared checkpoint `8199d30`. Backend branch `feat/ayra-adm03-backend` is based on production `931b49f` and the verified sanitizer checkpoint `19a82d0`. The API implementation stayed at that backend checkpoint. No production connection, mutation, deployment, push or merge was performed.

| Workspace      | Actual isolated API integration                                                                                                                                                                                   | Gated or unavailable                                                                                                                                    |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Customers      | Directory, server summaries, literal search, account/date filters, sorting and paging, profile, bounded sandbox order history, append-only notes and account status changes with a reason and status precondition | Saved addresses, live spending, live order metrics, returning-customer definition and suspension changes                                                |
| Discounts      | Directory, real catalogue and customer selectors, percentage and fixed coupons, money and usage limits, UTC schedule, revisioned edit, enable, disable and archive, duplicate-code and conflict errors            | Checkout application and redemption, first-order eligibility, stacking, commercial approval                                                             |
| Staff & Access | Directory, server-provided proposed roles and permission matrix, paged audit history, capability discovery on authenticated administrator requests                                                                | Active staff RBAC, invitations, assignments, account changes and staff-session revocation. Staff writes return 503, protecting the active legacy owner. |

The real frontend adapter uses the same-origin admin API client and honors backend capability responses. Production navigation and API wiring remain off. Explicit local fixture mode is available separately. The ADM-02 Media Library source and its existing regression remain unchanged.

## Authenticated local preview

From this frontend checkout with Node 24, installed dependencies and a local `mongod`:

```sh
node scripts/preview-adm03.mjs \
  /Users/venkatesh/.codex/worktrees/ayra-adm03-backend/backend \
  /Users/venkatesh/.cache/mongodb-binaries/mongod-arm64-darwin-8.2.6
```

Open the loopback URL printed at startup and use the temporary login JSON. The default starts real API mode and seeds 27 synthetic customers, catalogue selectors and a sandbox order in a fresh disposable replica set. Append `--fixtures` for the earlier fixture-only business preview. The launcher removes its temporary data and credentials on shutdown. Use a fresh instance before the acceptance command:

```sh
node scripts/accept-adm03.mjs /path/to/preview-login.json /path/to/evidence
```

## Production release plan

1. Obtain owner approval for the latest local checkpoints, index migration, customer-note retention and access, and the enabled management scope. Leave saved addresses gated until the owner defines privacy policy and audited access. Define which live financial events count toward spend, including refunds. Approve pricing bases, caps, rounding, limits, expiry, stacking and first-order rules before any future checkout work.
2. Review exact existing index names, key order and options for the `ayra_production` database and take document counts. Inspect duplicate canonical coupon codes and public IDs if ADM-03 collections already exist. Stage the additive changes, confirm the plan is idempotent, and obtain explicit production migration approval. There is no required record backfill or replacement index. Abort on a namespace, definition, name or duplicate conflict.
3. Use the existing backend environment and production database settings. ADM-03 adds no provider credentials or production environment variables. Retain `MONGODB_URI` and the resolved database name `ayra_production`, existing exact `CLIENT_ORIGIN` and `ADMIN_ORIGIN`, and existing Firebase configuration. Keep purchasing, checkout discounts, COD and Cloudinary uploads disabled. `VITE_ADM03_DATA_MODE` only selects local development behavior.
4. After migration approval and verification, deploy backend first and verify exact commit, health, readiness, administrator and customer session isolation, new authenticated read routes, capability flags, and existing ADM-02 operations. Use read-only smoke against production records.
5. Keep ADM-03 navigation off in frontend production. Activation needs a separate reviewed capability gate and approval after backend and owner checks. For any approved rollout, deploy the unified frontend after the backend gate passes. Verify the commit, authorised navigation, real metrics and unavailable states, fixture exclusion, catalogue and Media Library regressions, and console and network health. Unapproved features must never be enabled by client flags.
6. If the frontend fails, restore unified frontend `adb697c`. If backend rollback is also required, restore `931b49f` after the frontend. Preserve all additive indexes and audit or notes records. Disabled customers stay disabled with sessions revoked. Any reinstatement is a separate approved operator action.

### Additive migration inventory

The local `scripts/prepare-adm03-test-storage.mjs` is restricted to loopback test databases. The following inventory is for a separately reviewed production migration. Apply only missing compatible definitions, then recheck definitions and exact document counts.

| Collection          | Ordered key                                                 | Name or options                                           |
| ------------------- | ----------------------------------------------------------- | --------------------------------------------------------- |
| users               | `{role:1,createdAt:-1,publicId:-1}`                         | `adm03_customer_registration`                             |
| users               | `{role:1,status:1,createdAt:-1,publicId:-1}`                | `adm03_customer_status_registration`                      |
| users               | `{role:1,fullName:1,publicId:1}`                            | `adm03_customer_name`                                     |
| promotions          | `{publicId:1}`                                              | unique, `publicId_1`                                      |
| promotions          | `{code:1}`                                                  | unique, `adm03_coupon_code`                               |
| promotions          | `{createdAt:-1,publicId:-1}`                                | `createdAt_-1_publicId_-1`                                |
| promotions          | `{startsAt:1,publicId:1}`                                   | `startsAt_1_publicId_1`                                   |
| adminbusinessevents | `{publicId:1}`                                              | unique, `publicId_1`                                      |
| adminbusinessevents | `{domain:1,resourceId:1,action:1,createdAt:-1,publicId:-1}` | `domain_1_resourceId_1_action_1_createdAt_-1_publicId_-1` |
| adminbusinessevents | `{createdAt:-1,publicId:-1}`                                | `createdAt_-1_publicId_-1`                                |

The backend contract contains the proposed capability matrix and commercial preview semantics. Approve the staff identity source, invites, MFA, scope, and audit retention before any staff activation. A separate backend release must implement shared transactional owner protection and staff revocation before allowing staff security-sensitive changes.

## Verified integration acceptance

### Root causes resolved

1. **Backend Promotion schema validator (`src/models/AdminBusiness.js`)**: `integer` rejected `null` for `maxDiscountPaise`, `usageLimits.totalLimit`, and `usageLimits.perCustomerLimit` during fixed-amount or unlimited promotion saves (`HTTP 500 ValidationError`), and did not set `cast: false` or `min: 1` to match `positiveMoney`/`integerLimit` in `src/validation/adminBusiness.js`. Replaced with strict `nullableInteger(1)` (`cast: false`, `min: 1`, `default: null`, allowing `null`/`undefined`/safe integers while rejecting `0`, negatives, decimals, `NaN`, unsafe integers, and coercible strings/booleans/objects). Added unit tests in `src/tests/adminBusinessSchema.test.js` and live tests in `src/tests/live/adminBusiness.live.test.js`.
2. **Discount editor post-create navigation race (`admin/src/features/discounts/DiscountEditorPage.jsx`)**: Switching from `new` to the newly created promotion URL left stale `loadedKey` unguarded while `getDiscount` loaded in-flight, allowing immediate edits (such as clearing caps or usage limits) to be overwritten when the fetch completed. Added a `loadedKey !== targetKey` loading guard so form state always settles against the persisted server record before edits.
3. **Acceptance locator & preview burst ceiling (`scripts/accept-adm03.mjs`, `scripts/preview-adm03.mjs`)**: Updated the audit tab locator to `/Access History/`, expanded `accept-adm03.mjs` to test uncapped percentage edits, clearing caps/limits, and live ADM-01/ADM-02 routes, and set `RATE_LIMIT_MAX=2000` in the isolated dev preview harness (production rate limits unchanged).

### Final post-edit test & acceptance counts

- **Backend unit & contract suite (`npm test`, `npm run lint`)**: `16` files (`203` tests) passed, `0` failures, `0` skipped; `0` ESLint errors (`2` pre-existing warnings in `scripts/update-product-media.mjs`).
- **Backend live disposable MongoDB suite (`npm run test:db`)**: `12` files (`115` tests) passed against ephemeral loopback replica set `ayra_adm03_live_verify_test`, including indexed directory checks (`2,502` customers, `20` keys / `20` docs examined, `3 ms`).
- **Full-stack Playwright + API acceptance (`scripts/accept-adm03.mjs`)**: Passed end-to-end against fresh isolated `preview-adm03.mjs` (`0` browser console/page errors, `0` unexpected HTTP failures, `0` Axe violations across `wcag2a`/`wcag2aa`/`wcag21aa`, `0` horizontal overflow across `320px`, `390px`, `768px`, `1440px`, `1920px`, and live `Overview`, `Products`, `Categories`, `Collections`, `Inventory`, `Media Library`, `Orders`, and `Settings` regression routes verified).
- **Frontend workspace tests, lint, Prettier & unified production build**:
  - `@jewellery/shared`: `2` passed, `1` skipped file (`apiContractParity.test.js`); `14` passed, `1` skipped (`15` tests).
  - `@jewellery/client`: `36` files (`402` tests) passed.
  - `@jewellery/admin`: `15` files (`80` tests) passed.
  - `npm run lint`, Prettier `--check`, `npm run build:admin`, and `npm run build:unified` passed with zero ADM-03 fixtures in `client/dist/` or `admin/dist/`.

- **API contract parity & production rate limit check**: `shared/tests/apiContractParity.test.js` (`BACKEND_API_CONSTANTS_PATH` pointing at backend `src/constants/api.js`) passed (`3` files, `15/15` tests, `0` skipped). Normal SPA navigation + customer/discount/staff/ADM-02 workflows under production default `RATE_LIMIT_MAX=300` generated `57 / 300` API requests (`19.0%`) with `0` HTTP `429` responses; `RATE_LIMIT_MAX=2000` remains isolated strictly to `scripts/preview-adm03.mjs`.
- **Additive storage migration**: Added `scripts/prepare-adm03-storage.mjs` (`--plan` dry-run and explicit `--apply <database>` with `--confirm-approved-migration` guard on `ayra_production`), verified in `src/tests/live/adm03Migration.live.test.js` and read-only `--plan` against `ayra_production`.

### Verdict

**PASS (Isolated Full-Stack ADM-03 Integration)** — See `ADM03_PRODUCTION_READINESS_REPORT.md` for read-only production DB inspection, additive migration table, deployment order, rollback plan, and release gates.
