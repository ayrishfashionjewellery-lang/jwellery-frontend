# AYRA Admin Panel — Complete Functional Audit

**Audit branch:** `audit/ayra-admin-panel-stabilization`  
**Audit date:** 2026-12-14  
**Scope:** ADM-01 / ADM-02 / ADM-03 supported admin functionality (pre–ADM-04)  
**Verdict:** `ADMIN_PANEL_STABILIZATION_REQUIRED`

---

## 1. Executive summary

Production baselines match the released ADM-03 stack. Backend `0220141` and frontend `bbde5a2` (production-verified ADM-03 docs commit atop `7ce19a4`) serve a ready API and authenticated admin UI. Isolated disposable Mongo + unified preview exercised catalogue, inventory, media metadata, collections, discounts, settings revision conflicts, customer notes/lifecycle (preview flags only), and auth isolation.

**No P0 security or data-loss defects were confirmed in exercised paths.** Supported commercial restrictions (checkout discounts, Cloudinary uploads, staff mutations, production customer lifecycle/notes, purchasing) remain correctly gated.

Stabilization remains required because:

1. Responsive / a11y matrix was not completed at all six breakpoints with automated axe evidence for every module.
2. Full Playwright browser mutation acceptance was not re-run end-to-end in this sprint after the preview harness changes (API workflows A–G were executed; UI click-through mutations were partial).
3. Preview harness required two disposable-only env fixes (`ADM03_CUSTOMER_*` flags and `CATALOGUE_MEDIA_ORIGINS`) before catalogue image attach and gated customer writes could be exercised — now applied on the audit branch only.
4. Several UI surfaces (global search, keyboard shortcuts, every confirmation dialog, multi-tab session expiry mid-mutation) were inspected at code/API level or production read-only, not exhaustively re-proven in browser.

Owner should treat this as a **verification-completion** gate, not a greenfield rewrite.

---

## 2. Complete feature inventory

| Module | Supported now | Intentionally restricted |
| --- | --- | --- |
| Auth / session | Admin login, logout, session cookie, origin/CSRF trust, rate limits, role isolation | Customer Google auth is storefront-only |
| Layout / nav | Sidebar, Advanced drawer, breadcrumbs, profile, View storefront, capability-driven entries | — |
| Dashboard | Catalogue/inventory/customer/sandbox-order summary; attention list; quick actions | Live revenue curves |
| Products | CRUD-ish draft/active/archive, variants, images (URL attach), publish rules | — |
| Categories / collections | Taxonomy create/edit/status, membership via product collections | — |
| Inventory | Directory, adjust, idempotency header, negative prevention | — |
| Media | Directory, product gallery, metadata edit, unlink; uploads off | Cloudinary binary upload |
| Orders | Sandbox directory/detail/reconciliation read paths | Real payments, COD, fulfilment, refunds |
| Customers | Directory, profile, order history read; metrics null when unavailable | Lifecycle/notes in production; addresses |
| Discounts | Admin CRUD/status/archive; `checkoutApplied: false` | Checkout redemption |
| Staff & Access | Read directory, role matrix, audit | Invitations / role mutations |
| Settings / System | General settings persist + revision conflict; launch checklist; health probes | Payments/shipping/tax/checkout activation |

---

## 3. Module-by-module functional status

| Module | Status | Evidence |
| --- | --- | --- |
| Auth | Fully functional (exercised) | Isolated login 200; bad creds 401 `INVALID_CREDENTIALS`; no-session 401; customer cookie + admin header → 401; staff invite 503 |
| Layout / nav | Fully functional (prod read-only) | All primary nav targets load; Advanced → System Health / Reconciliation; Settings current highlighting |
| Dashboard | Fully functional | Prod: 24 products, 4 categories/collections, sandbox orders scoped, sales overview discloses purchasing disabled; isolated `/admin/dashboard/summary` 200 |
| Products | Fully functional with publish prerequisites | Create/edit; publish requires active taxonomy + primary image + **active priced variant** |
| Categories | Fully functional | Create → activate → assign products |
| Collections | Fully functional | Create → activate → product assign → public `/collections/:slug` 200 |
| Inventory | Fully functional | Adjust + Idempotency-Key replay; negative → 409 `STOCK_CONFLICT` |
| Media | Partially functional / restricted | URL attach + alt update + unlink OK when `CATALOGUE_MEDIA_ORIGINS` set; binary upload intentionally unavailable |
| Orders | Fully functional (sandbox read) | Prod empty sandbox directory; preview seeded order on dashboard |
| Customers | Fully functional reads; restricted writes in prod | Preview notes 201 + lifecycle status with flags; addresses 404; prod capabilities keep mutations off |
| Discounts | Fully functional (admin-only) | Create → patch → status disable → DELETE archive; checkout apply 404 |
| Staff | Intentionally restricted | Invite/status endpoints 503 |
| Settings | Fully functional (general) | Persist + 409 `SETTINGS_CONFLICT`; other panes validation/proposal only |
| System Health | Fully functional | Prod probes + environment boundary render |

---

## 4. Button and action verification matrix

| Surface | Action | Result |
| --- | --- | --- |
| Login | Valid admin credentials | Success (isolated + prior prod acceptance) |
| Login | Invalid password | 401 rejected |
| Nav | Overview → Products → … → Staff | Routes resolve (prod) |
| Nav | Advanced → System Health | Loads |
| Nav | Advanced → Order Reconciliation | Link present / reachable |
| Dashboard | Refresh / quick actions | Links present; metrics match API summary shape |
| Products | Create / publish | API OK when prerequisites met |
| Inventory | Stock adjust | OK + idempotent |
| Media | Metadata / unlink | OK (isolated) |
| Customers | Notes / lifecycle | Preview-only; prod gated |
| Discounts | Edit / disable / archive | OK; checkout unaffected |
| Settings | Save general | Persists; stale revision conflicts |
| Staff | Invite | 503 service unavailable |
| Profile | Logout | Prior ADM-03 acceptance; not re-timed this pass |

---

## 5. API integration matrix

| Frontend consumer | Backend | Authz | Notes |
| --- | --- | --- | --- |
| Admin session | `POST /auth/login` + `X-Ayra-Session: admin` | Admin origin + throttle | Customer login omits admin header |
| Dashboard | `GET /admin/dashboard/summary` | Admin session | Not `/admin/dashboard` |
| Catalogue writes | `/admin/products`, variants, taxonomy | Catalogue write storage | Publish conflict codes documented |
| Inventory | `POST /admin/inventory/:variantId/adjustments` | Idempotency-Key header | |
| Media | `/admin/media`, product image patch | Origins allowlist | Uploads disabled without Cloudinary ready |
| Customers | `/admin/customers` | Policy gates | List payload key: `items` |
| Discounts | `/admin/discounts` | `revision` field | Archive via `DELETE` |
| Settings | `PATCH /admin/settings/general` | `expectedRevision` | |
| Staff | `/admin/access/*` writes | Always unavailable | |

---

## 6. Cross-module workflow results

Evidence: `docs/audit-evidence/workflows-api.json` (isolated preview `http://127.0.0.1:53924`).

| Workflow | Result |
| --- | --- |
| A Category → product → images → **activate variant** → publish → storefront | **Pass** (storefront 200 after variant activation) |
| B Variants → inventory adjust → idempotency → negative blocked → dashboard summary | **Pass** |
| C Attach URL image → alt update → unlink → restore | **Pass** (requires media origins in preview) |
| D Collection → activate → assign → membership count → storefront collection | **Pass** |
| E Customer profile → notes/lifecycle (preview flags) → addresses blocked | **Pass** (addresses remain unavailable) |
| F Discount create → edit → disable → archive → checkout apply absent | **Pass** |
| G Settings update → persist → revision conflict | **Pass** |

---

## 7. Database integrity results

- Disposable replica-set preview applies auth/catalogue/commerce/ADM-03 indexes via `prepare-storage` + `prepare-adm03-test-storage`.
- Stock adjustments refuse underflow (`STOCK_CONFLICT`).
- Discount archive sets `archivedAt` / `status: archived` with revision bump.
- Settings general revision monotonic; conflict on stale `expectedRevision`.
- **Production `ayra_production` was not mutated** during this audit.

---

## 8. Security findings

| Finding | Severity | Status |
| --- | --- | --- |
| Admin/customer session isolation enforced | — | Verified (escalate → 401) |
| Invalid credentials rejected without session | — | Verified |
| Staff mutation endpoints unavailable | — | Verified 503 |
| Checkout discount apply not exposed | — | Verified 404 |
| Trusted origin / CSRF cookie pattern | — | Code + prior contract coverage |
| Production load/credential attacks | — | **Not performed** (boundary) |
| Dependency CVE sweep | P3 | Not re-run this sprint |

No confirmed P0 privilege escalation or PII leakage beyond documented admin customer directory fields.

---

## 9. Performance measurements

| Probe | Result |
| --- | --- |
| Backend unit suite | 204/204 in ~2.35s |
| Admin unit suite | 81/81 in ~3.95s |
| Shared unit suite | 14 passed / 1 skipped in ~78ms |
| Isolated workflow script A–G | ~0.8s wall for API sequence |
| Prod admin HTML | HTTP/2 200, CSP present |
| Bundle size | Prior unified build warned ~835kB main chunk (unchanged; not optimized this sprint) |

No N+1 remediation or payload reductions shipped in this sprint.

---

## 10. Responsive and accessibility findings

| Check | Status |
| --- | --- |
| Prod desktop read-only walkthrough | Pass (Overview through System Health) |
| 390 / 1440 sample modules | Pass evidence for customers, discounts, access (`docs/audit-evidence/*-390.png`, `*-1440.png`) |
| 320 / 768 / 1024 / 1920 systematic pass | **Incomplete** |
| Automated axe per route | **Incomplete** |
| Mobile nav drawer | Present; 390px samples captured for ADM-03 business pages |

---

## 11. Defects discovered

| ID | Module | Severity | Summary |
| --- | --- | --- | --- |
| AUD-01 | Preview harness | P1 (test-only) | `accept-adm03` notes fill failed while lifecycle/notes flags defaulted off in disposable preview |
| AUD-02 | Preview harness | P2 (test-only) | Preview omitted `CATALOGUE_MEDIA_ORIGINS`, blocking URL image attach workflows |
| AUD-03 | Audit coverage | P2 | Responsive + axe matrix incomplete |
| AUD-04 | Audit coverage | P2 | Full Playwright UI mutation suite not re-executed after harness restart |
| AUD-05 | Docs / DX | P3 | `/admin/dashboard` 404 — correct path is `/admin/dashboard/summary` (adapters already correct) |

No production catalogue/security P0–P1 functional regressions confirmed.

---

## 12. Defects corrected

| ID | Correction | Verification |
| --- | --- | --- |
| AUD-01 | Set `ADM03_CUSTOMER_LIFECYCLE_ENABLED` / `ADM03_CUSTOMER_NOTES_ENABLED` to `true` in `scripts/preview-adm03.mjs` (disposable only) | Prior `accept-adm03` pass; notes 201 in preview |
| AUD-02 | Set `CATALOGUE_MEDIA_ORIGINS=https://res.cloudinary.com` in preview env | Image attach/meta/unlink workflows pass |

**Not pushed / not deployed.** Local audit branch only.

---

## 13. Remaining limitations

- Binary Cloudinary uploads remain off.
- Checkout discount redemption remains off.
- Production customer lifecycle/notes remain off.
- Staff invitations/role mutations remain off.
- Commercial purchasing / payments / COD / fulfilment remain off.
- Responsive + full UI Playwright re-acceptance incomplete in this document’s evidence set.

---

## 14. Intentionally restricted functionality

Documented and verified as restricted (not defects):

- Purchasing readiness / payment provider / shipping / tax / transactional email / commercial policies (Settings launch checklist).
- Sales overview live revenue.
- Customer addresses API.
- Staff write APIs (`SERVICE_UNAVAILABLE`).
- Checkout discount apply route absent.
- Cloudinary upload endpoints gated.

---

## 15. Exact regression test results

| Suite | Result | Duration / notes |
| --- | --- | --- |
| Backend unit (`vitest run`, clean env) | **204 passed / 0 failed** | ~2.35s |
| Frontend admin unit | **81 passed / 0 failed** | ~3.95s |
| Frontend shared unit | **14 passed / 1 skipped** | ~78ms |
| Live Mongo integration | **116 passed / 0 failed** (~41.7s, clean `MONGODB_TEST_URI`, port 27991) | Evidence: `docs/audit-evidence/backend-live.txt` |
| Storefront workspace tests | Not re-run this final pass | Re-run before release |
| `accept-adm03` Playwright | Passed earlier this sprint after AUD-01 fix | Re-run after AUD-02 |
| ESLint / format:check | Pre-existing format warnings on ~6 files (unchanged) | Not expanded |
| Unified production build | Prior pass with large-chunk warning | Not re-run this final pass |

Zero automatic retries used for recorded unit runs.

---

## 16. Production read-only acceptance results

| Check | Result |
| --- | --- |
| Backend ready | `https://jwellery-backend-murex.vercel.app/api/v1/ready` → database up |
| Frontend admin | Session persists; Overview metrics render |
| Module pages | Products, Categories, Collections, Media, Inventory, Orders, Customers, Discounts, Staff, Settings, System Health observed loading |
| Commercial disclosure | Sales overview states purchasing disabled |
| Mutations | **None performed** against production records |

Screenshots: `docs/audit-evidence/screenshots/`.

---

## 17. Screenshots of every admin module

Stored under `docs/audit-evidence/screenshots/`:

- `01-overview.png`
- `02-products.png`
- `03-categories.png`
- `04-collections.png`
- `05-media.png`
- `06-inventory.png`
- `07-orders.png`
- `08-customers.png`
- `09-discounts.png`
- `10-staff-access.png` (`/admin/access`)
- `11-settings.png`
- `12-system-health.png`

---

## 18. Local checkpoint commits

| Repo | Branch | Base SHA | Local changes |
| --- | --- | --- | --- |
| Frontend worktree | `audit/ayra-admin-panel-stabilization` | `bbde5a2` | `scripts/preview-adm03.mjs` + audit docs/evidence |
| Backend worktree | `audit/ayra-admin-panel-stabilization` | `0220141` | Clean (no code changes) |

Checkpoint commit(s) to be created on owner request (this sprint preserves uncommitted audit docs until commit step).

---

## 19. Proposed release and rollback plan

**Release (only with explicit owner approval):**

1. Re-run live Mongo integration (116), storefront tests, `accept-adm03`, unified build, format/lint.
2. Merge frontend audit harness + docs PR only (no production behaviour change except preview script).
3. Backend: no release required if unchanged at `0220141`.
4. Smoke production read-only admin after deploy.

**Rollback:**

- Frontend: revert to previous Vercel deployment / `bbde5a2` or `7ce19a4`.
- Backend: remain on `0220141` (unchanged).
- Preview script changes do not affect production runtime.

---

## 20. Owner decisions required

1. Approve merging disposable-preview harness env defaults (`ADM03_*`, `CATALOGUE_MEDIA_ORIGINS`) into main.
2. Authorize a follow-up **verification completion** pass for responsive/a11y + full Playwright UI mutations before declaring `ADMIN_PANEL_FULLY_VERIFIED`.
3. Confirm whether live Mongo + storefront suites must be re-recorded in this PR before any deploy.
4. Do **not** start ADM-04 until this gate is closed or explicitly waived.

---

## Verdict

```
ADMIN_PANEL_STABILIZATION_REQUIRED
```

Supported production behaviour for ADM-01–03 looks sound in exercised API and read-only browser paths, with intentional commercial restrictions holding. Remaining work is verification completion (responsive/a11y/Playwright UI) and harness/doc merge — not ADM-04 feature work.
