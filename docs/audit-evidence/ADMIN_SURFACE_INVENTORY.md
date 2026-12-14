# AYRA Admin Surface Inventory (Stabilization)

Captured during the ADM-01–03 audit sprint from the isolated worktrees. Complements `docs/ADMIN_PANEL_COMPLETE_AUDIT.md`.

**Completion status:** `ADMIN_PANEL_FULLY_VERIFIED` (see complete audit + `completion/` evidence).

**Session header (authoritative):** `X-Ayra-Session: admin` (not `X-Admin-Session`).

Base API prefix: `/api/v1`. Admin catalogue/business/media: `/api/v1/admin/*`. Admin orders: `/api/v1/admin/orders/*`.

---

## Intentional restrictions (not defects)

| Area                            | Restriction                                                             |
| ------------------------------- | ----------------------------------------------------------------------- |
| Purchasing / COD                | Hardcoded off in store settings                                         |
| Cloudinary uploads              | Requires credentials + `AYRA_CLOUDINARY_UPLOADS_ENABLED` + media origin |
| Cloudinary physical delete      | Unavailable                                                             |
| Customer lifecycle / notes      | `ADM03_CUSTOMER_*_ENABLED` (off in production)                          |
| Customer addresses / live spend | Unavailable / null                                                      |
| Staff invites / role / status   | Always 503                                                              |
| Checkout discount redemption    | Out of scope                                                            |
| Settings commercial panes       | Validate-only proposals (`persisted: false`)                            |
| Dashboard sales                 | `sales.available` false; orders scoped sandbox                          |

## Frontend routes (protected)

`/`, `/products`, `/products/new`, `/products/:id`, `/products/:productId/variants`, `/categories`, `/collections`, `/collections/:slug`, `/inventory`, `/media`, `/orders`, `/orders/:id`, `/reconciliation`, `/customers`, `/customers/:customerId`, `/discounts`, `/discounts/new`, `/discounts/:discountId`, `/access`, `/settings`, `/system`.

Staff UI path is **`/admin/access`** (not `/admin/staff`).

## Sidebar capability gates

Customers / Discounts / Staff & Access appear in production only when the live ADM-03 adapter discovers features for the signed-in admin (verified present on current production).

## Key mutating admin APIs

- Catalogue: products, variants, categories, collections, inventory adjustments (`Idempotency-Key`), media metadata/upload/unlink
- Settings: `PATCH /admin/settings/general`; proposals validate-only
- Business: discounts CRUD/status/archive; customers status/notes when env-gated
- Orders: reconcile / fulfilment / cancellation / refund-request (commerce storage + sandbox policy gated)
- Access writes: blocked 503

## Related automated coverage

Backend live: `adminDashboard`, `adminBusiness`, `adm03Migration`, `catalogueApi`, `commerce`, `authentication`, `productMedia`.  
Frontend: `adm01Dashboard`, `adm02FunctionalIntegration`, `adm03BusinessManagement`, plus Playwright `accept-adm03` / `admin.spec.js`.
