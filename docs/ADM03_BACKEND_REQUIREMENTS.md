# AYRA — ADM-03 Business Management Backend Requirements

> **Status**: Proposed backend handover specification for Codex (`feat/adm-03-business-management` frontend baseline).
> **Important**: Nothing in this document represents implemented ADM-03 backend endpoints. The ADM-03 frontend ships fail-closed (`adm03ApiAdapter.js` returns `capabilities.* = false`) until Codex implements, verifies, and enables each backend contract.

---

## 1. Existing Backend Capabilities vs Proposed ADM-03 Scope

### 1.1 Verified Existing Capabilities (`feat/ayra-adm02-backend`)

Observed in the active ADM-02 backend (`User.js`, `AuthSession.js`, `CustomerCommerce.js`, `CommerceOrder.js`, `routes/v1/index.js`, `routes/v1/auth.routes.js`, `routes/v1/adminCatalogue.routes.js`):

- **Identity & Auth**:
  - `User` schema (`USER_ROLES = ['customer', 'admin']`, `USER_STATUSES = ['active', 'disabled', 'suspended']`) with `publicId`, `email`, `fullName`, `mobile`, `passwordHash`, `googleUid`, `role`, `status`, `emailVerifiedAt`, `authVersion`, `recovery`, `verification`, `adminMfaSecret`.
  - `AuthSession` model tied to `userId` and `authVersion` for session invalidation on security events.
  - Admin session cookie authentication (`X-Ayra-Admin-Session: admin`), CSRF origin checks (`requireTrustedOrigin`), and coarse role guard (`requireRole('admin')`).
- **Customer Commerce & Orders**:
  - `CustomerCommerce` model keyed by immutable `customerId` (`addresses` up to 20 entries, `defaultAddressId`, `wishlist`, cart `lines`).
  - `CommerceOrder` model storing immutable order snapshots (`publicId`, `customerId`, `contact`, `deliveryAddress`, `totals` with paise integer fields, `placedAt`, `orderState`, `fulfilmentState`, `paymentState`, `refundState`, `audit` up to 32 entries).
- **Admin Catalogue & Store Settings**:
  - `/api/v1/admin/*` router mounted for dashboard summary, products, variants, categories, collections, inventory adjustments, media library, and store general settings (revision-checked updates).

### 1.2 Proposed ADM-03 Backend Scope (Not Yet Implemented)

1. **Customers Workspace APIs**: Paginated customer directory, metrics summary (only where computable cleanly), customer detail projection, PII scrubbing, account status transitions (`active` ↔ `disabled`), and internal staff notes.
2. **Discounts & Coupons APIs**: Promotion CRUD, applicability & eligibility validation, status lifecycle (`scheduled` / `active` / `disabled` / `expired` / `archived`), usage counters, and server-side checkout/quote integration (explicitly gated off until commercial checkout approval).
3. **Staff & Access Control (RBAC)**: Multi-role admin identities (`Store Owner`, `Store Manager`, `Catalogue Manager`, `Order Manager`, `Customer Support`), fine-grained capability enforcement, invitation tokens, account activation/deactivation, session revocation, last-owner protection, and access audit log.

---

## 2. Customers Workspace Contract

All endpoints live under `/api/v1/admin/customers`, guarded by `requireAuthentication`, `requireTrustedOrigin`, and the proposed `customers:read` / `customers:write` capability checks. Every admin response MUST pass through an explicit projection allowlist.

### 2.1 Customer Privacy & Field Allowlist (Mandatory)

**Never return or log**: `passwordHash`, `googleUid`, `authVersion`, `recovery`, `verification`, `adminMfaSecret`, `sessions`, raw OAuth tokens, Firebase tokens, reset codes, or raw IP/session identifiers.

Allowed Customer summary DTO:

```json
{
  "id": "cust_01J...",
  "fullName": "Ananya Deshmukh",
  "email": "ananya.deshmukh@example.test",
  "phone": "+91 98201 44120",
  "status": "active",
  "registeredAt": "2026-09-14T10:20:00.000Z",
  "ordersCount": 4,
  "totalSpentPaise": 18450000,
  "lastOrderAt": "2026-11-28T14:10:00.000Z"
}
```

### 2.2 `GET /api/v1/admin/customers`

- **Query parameters**:
  - `q` (`string`, max 80 chars, trimmed): case-insensitive substring/prefix search on `email`, `fullName`, or normalised phone (`mobile`). Reject ReDoS patterns; escape regex metacharacters.
  - `status` (`all | active | disabled | suspended`, default `all`).
  - `registeredWindow` (`all | 7d | 30d | 90d`, default `all`) or explicit `registeredFrom` / `registeredTo` ISO-8601 bounds.
  - `sortBy` (`registeredAt | fullName | ordersCount | totalSpentPaise`, default `registeredAt`).
  - `sortDir` (`asc | desc`, default `desc`).
  - `page` (`integer >= 1`, default `1`), `pageSize` (`integer 1..100`, default `20`).
- **Response (`200 OK`)**:

```json
{
  "data": {
    "items": [/* Customer summary DTO[] */],
    "summary": {
      "totalCustomers": 148,
      "newCustomers30d": 19,
      "activeCustomers": 140,
      "returningCustomers": 54
    },
    "capabilities": {
      "lifecycleSupported": true,
      "notesSupported": true,
      "addressesSupported": true
    }
  },
  "meta": {
    "page": 1,
    "pageSize": 20,
    "total": 148,
    "totalPages": 8
  }
}
```

> **Note on `summary` & Orders Aggregation**: Do not fabricate `ordersCount`, `totalSpentPaise`, or `returningCustomers`. Compute via a bounded MongoDB aggregation over `User` (`role: 'customer'`) joined with `CommerceOrder` where `paymentState: 'paid'` and `orderState: 'confirmed'` (or omit unavailable fields as `null` so the frontend renders explicit unavailable indicators).

### 2.3 `GET /api/v1/admin/customers/:customerId`

- **Path**: `customerId` mapped to `User.publicId` (avoid exposing raw Mongo `_id` if publicIds are standard).
- **Response (`200 OK`)**:
  - Customer summary fields plus:
    - `orders`: bounded recent orders list (default limit 20: `publicId`, `orderNumber`, `placedAt`, `orderState`, `fulfilmentState`, `paymentState`, `totalPaise`).
    - `addresses`: sanitized saved addresses from `CustomerCommerce.addresses` (`id`, `label`, `fullName`, `phone`, `line1`, `line2`, `city`, `state`, `postalCode`, `country`, `isDefault`) — gated behind `customers:addresses` permission if PII scoping is required.
    - `notes`: bounded internal staff notes (`id`, `body`, `authorName`, `createdAt`), newest first.

### 2.4 Customer Account Management & Notes (Proposed Lifecycle)

- **`PATCH /api/v1/admin/customers/:customerId/status`**
  - Body: `{ "status": "active" | "disabled", "reason": "string (5..240 chars)" }`
  - Behaviour:
    - Updates `User.status`.
    - When transitioning to `disabled`, MUST increment `User.authVersion` and revoke all customer `AuthSession` documents immediately so compromised/disabled accounts cannot continue using existing cookies.
    - Writes an immutable admin audit log entry (actor, customer `publicId`, previous status, next status, reason, timestamp).
    - **Rejection**: Returns `404` if customer missing or `role !== 'customer'` (admin accounts cannot be modified via customer endpoint), `400` on invalid reason/status transition.
- **`POST /api/v1/admin/customers/:customerId/notes`**
  - Body: `{ "body": "string (1..1000 chars)" }`
  - Appends an internal note stored in a dedicated bounded collection/subdocument (e.g., `CustomerNote` or capped `notes` array on customer metadata), stamped server-side with `authorId`, `authorName`, and `createdAt`. Never expose notes on storefront `/api/v1/me` routes.

---

## 3. Discounts & Coupons Contract

All endpoints live under `/api/v1/admin/discounts`, guarded by `requireAuthentication`, `requireTrustedOrigin`, and `discounts:read` / `discounts:write`.

> **Commercial Gate Requirement**: Discounts created here MUST remain non-applicable in production storefront quotes/checkout until backend pricing integration is explicitly enabled by environment flag (`COMMERCE_DISCOUNTS_ENABLED=false` by default). Never trust client-supplied discount amounts at checkout.

### 3.1 Proposed `Discount` Mongoose Schema

- `publicId`: unique opaque string (`disc_...`), immutable.
- `name`: string, required, 2..120 chars.
- `code`: uppercase trimmed string (`^[A-Z0-9][A-Z0-9-]{2,39}$`), required, unique index (case-insensitive via normalised uppercase storage).
- `description`: optional string, max 500 chars.
- `discountType`: enum `['percentage', 'fixed']`, required.
- `discountValue`: number (for `percentage`: integer/2-decimal `1..100`; for `fixed`: integer paise `>= 100`, i.e., `>= ₹1`).
- `maxDiscountPaise`: nullable non-negative integer; allowed only when `discountType === 'percentage'`.
- `minPurchasePaise`: non-negative integer, default `0`.
- `applicability`:
  - `scope`: enum `['all', 'products', 'categories', 'collections']`, default `'all'`.
  - `targetIds`: bounded array (max 100) of validated catalogue `publicId`s. Required non-empty when `scope !== 'all'`.
- `eligibility`:
  - `mode`: enum `['all', 'selected_customers', 'first_order']`, default `'all'`.
  - `customerIds`: bounded array (max 200) of validated customer `publicId`s. Required non-empty when `mode === 'selected_customers'`.
- `usageLimits`:
  - `totalLimit`: nullable positive integer (`null` = unlimited).
  - `perCustomerLimit`: nullable positive integer (`null` = unlimited).
- `redemptionCount`: non-negative integer, server-maintained only, default `0`.
- `startsAt`: `Date`, required.
- `endsAt`: nullable `Date` (must satisfy `endsAt > startsAt` when set).
- `isActive`: boolean, default `true`.
- `archivedAt`: nullable `Date` (soft-archive keeps historical order attribution intact).
- `revision`: non-negative integer, incremented on every mutation for optimistic concurrency control (`If-Match` or body `revision`).

### 3.2 Derived Status Semantics

Compute authoritative display status server-side:

- `archived`: `archivedAt !== null`
- `expired`: `!archivedAt && endsAt && endsAt <= now`
- `disabled`: `!archivedAt && !isActive`
- `scheduled`: `!archivedAt && isActive && startsAt > now`
- `active`: otherwise (`!archivedAt && isActive && startsAt <= now && (!endsAt || endsAt > now)`)

### 3.3 Endpoints

- **`GET /api/v1/admin/discounts`**: Query `{ q, status, type, sortBy, sortDir, page, pageSize }`. Returns `{ items, summary: { totalPromotions, activePromotions, scheduledPromotions, expiredPromotions } }, meta`.
- **`GET /api/v1/admin/discounts/:discountId`**: Returns full discount configuration + bounded recent redemption telemetry.
- **`POST /api/v1/admin/discounts`**: Validates schema, checks uniqueness on `code` (`409 CONFLICT`), verifies any referenced product/category/collection/customer IDs exist (`422 VALIDATION_ERROR`).
- **`PATCH /api/v1/admin/discounts/:discountId`**: Partial update with optimistic `revision` check (`409 REVISION_CONFLICT`). Note: immutable `code` after `redemptionCount > 0` is recommended to preserve invoice/accounting history.
- **`PATCH /api/v1/admin/discounts/:discountId/status`**: Toggle `{ isActive: boolean }` (`400` if already `archived`).
- **`DELETE /api/v1/admin/discounts/:discountId`** (or `POST .../archive`): Soft-archives by setting `archivedAt = new Date()`, `isActive = false`.

### 3.4 Redemption Concurrency & Server-Side Evaluation Rules

When checkout discounts are eventually enabled:

1. Quote calculation MUST happen exclusively inside the backend order/quote transaction using integer paise arithmetic.
2. Redemption enforcement MUST use an atomic conditional update or dedicated `DiscountRedemption` collection (`{ discountId, customerId, orderId, appliedAt }`) with transactional session checks:
   - Total cap: atomic `$inc` with filter `{ redemptionCount: { $lt: totalLimit } }`.
   - Per-customer cap: count redemptions for `(discountId, customerId)` within the transaction before committing.
   - `first_order`: verify zero prior `confirmed` / `awaiting_payment` orders for that customer (`customerId` or verified identity).

---

## 4. Staff & Access Control (RBAC & Invitations) Contract

All endpoints live under `/api/v1/admin/access`, protected by `requireAuthentication`, `requireTrustedOrigin`, and strict `staff:read` / `staff:manage` checks (recommended: `store_owner` and optionally `store_manager` with non-escalation guard).

> **Zero Lockout Requirement**: Existing single-owner admin credentials configured in ADM-01/ADM-02 MUST remain functional and automatically map to `store_owner` until multi-staff records are seeded/migrated.

### 4.1 Proposed Roles & Permission Capabilities

| Role Key            | Display Name      | Scope Summary                                                                        |
| ------------------- | ----------------- | ------------------------------------------------------------------------------------ |
| `store_owner`       | Store Owner       | Full system control including `staff:manage`, `settings:write`, security & lifecycle |
| `store_manager`     | Store Manager     | Operational management across catalogue, inventory, orders, customers, discounts     |
| `catalogue_manager` | Catalogue Manager | Products, categories, collections, media library, inventory                          |
| `order_manager`     | Order Manager     | Dashboard, orders, inventory views, customer lookup                                  |
| `customer_support`  | Customer Support  | Dashboard, limited order/customer read access for support                            |

**Capabilities**: `dashboard:view`, `products:manage`, `categories:manage`, `collections:manage`, `media:manage`, `inventory:manage`, `orders:manage`, `customers:manage`, `discounts:manage`, `settings:manage`, `staff:manage`.

> **Policy Requirement**: Permissions are enforced strictly on every backend Express route handler via middleware (`requireCapability('discounts:manage')`). Frontend menu hiding or disabled buttons are purely UX hints and never a security boundary.

### 4.2 Staff Identity & Invitation Schemas

- Extend `User` (for `role === 'admin'`) or introduce `StaffProfile`:
  - `adminRole`: enum of the 5 role keys (default `'store_owner'` for legacy bootstrapped owner).
  - `invitedBy`, `lastActiveAt`, `status` (`active | disabled | suspended`).
  - Optional optional granular `capabilityOverrides` (recommend keeping strict role mapping initially unless owner explicitly requests per-user overrides).
- `StaffInvitation` model:
  - `publicId`, `email` (lowercased, unique active invite check), `fullName`, `assignedRole`, `tokenHash` (SHA-256 of high-entropy 32-byte random token — never store plaintext token), `status` (`pending | accepted | revoked | expired`), `invitedById`, `expiresAt` (e.g., 72 hours), `revokedAt`, `acceptedAt`.
- `AdminAccessAudit` model (append-only, capped or TTL/indexed):
  - `publicId`, `action` (`role_updated | status_changed | invite_sent | invite_resent | invite_revoked | sessions_revoked`), `actorId`, `actorEmail`, `targetId`, `targetLabel`, `detail`, `createdAt`, `requestIpHash`.

### 4.3 Endpoints

- **`GET /api/v1/admin/access`**: Returns `{ roles, capabilities, roleMatrix, staff, invitations, audit }` (bounded audit page/limit).
- **`POST /api/v1/admin/access/invitations`**: Body `{ fullName, email, role }`. Validates role exists, rejects `store_owner` assignment unless actor is `store_owner` (prevent privilege escalation), generates single-use signed invite token, emails link, writes audit event.
- **`POST /api/v1/admin/access/invitations/:invitationId/resend`**: Regenerates fresh token + expiry (only if `pending`), invalidates prior token hash.
- **`DELETE /api/v1/admin/access/invitations/:invitationId`** (or `POST .../revoke`): Marks `revoked`, writes audit event.
- **`POST /api/v1/admin/access/invitations/accept`** (unauthenticated invitation onboarding): Validates token hash, checks expiry/status, requires password meeting admin strength rules + MFA enrollment if required, creates active admin account atomically, marks invitation `accepted`.
- **`PATCH /api/v1/admin/access/staff/:staffId/role`**: Body `{ role }`. Validates target, checks non-escalation and last-owner protection, updates role, **increments target `authVersion` + revokes sessions** (or updates session permissions immediately), writes audit event.
- **`PATCH /api/v1/admin/access/staff/:staffId/status`**: Body `{ status: 'active' | 'disabled', reason }`. Increments `authVersion` + deletes active `AuthSession` rows on `disabled`, writes audit event.

### 4.4 Mandatory Security & Anti-Lockout Invariants

1. **Self-Lockout Prevention (`409 SELF_LOCKOUT_FORBIDDEN`)**: An authenticated admin MUST NOT deactivate their own account (`actor.publicId === staffId && status === 'disabled'`) or demote themselves if they are the sole `store_owner`.
2. **Last-Owner Protection (`409 LAST_OWNER_PROTECTED`)**: Within an atomic check/transaction, count active admins with `adminRole === 'store_owner'`. Reject any status deactivation or role downgrade targeting the last remaining active `store_owner`.
3. **No Privilege Escalation (`403 FORBIDDEN`)**: Only an active `store_owner` may invite or promote someone to `store_owner`, or modify an existing `store_owner`.
4. **Session Revocation on Access Change**: Any role downgrade, permission removal, or account deactivation MUST increment `User.authVersion` and delete matching `AuthSession` records before returning `200 OK`, ensuring active browser tabs lose privileged access on their very next API request (`401` / `403`).
5. **Sensitive Data Suppression**: Never expose `passwordHash`, `adminMfaSecret`, invite plaintext tokens, session secrets, or OTPs in any `/admin/access` payload.

---

## 5. Recommended Database Indexes & Error Envelope

### 5.1 Indexes

- `User`: `{ role: 1, status: 1, createdAt: -1 }`, `{ role: 1, adminRole: 1, status: 1 }`.
- `Discount`: `{ code: 1 }` (unique), `{ archivedAt: 1, isActive: 1, startsAt: 1, endsAt: 1 }`.
- `DiscountRedemption`: `{ discountId: 1, customerId: 1 }` and `{ discountId: 1, appliedAt: -1 }`.
- `StaffInvitation`: `{ email: 1, status: 1 }`, `{ tokenHash: 1 }` (unique), `{ expiresAt: 1 }`.
- `AdminAccessAudit`: `{ createdAt: -1, publicId: 1 }`.

### 5.2 Standard Error Envelope

Follow existing AYRA `ApiError` structure (`{ error: { code, message, details? } }`):

- `401 UNAUTHORIZED` — Missing or revoked admin session.
- `403 FORBIDDEN` — Authenticated admin lacks required capability (`customers:write`, `staff:manage`, etc.).
- `404 NOT_FOUND` — Unknown `customerId`, `discountId`, `staffId`, or `invitationId`.
- `409 CONFLICT` — Duplicate coupon `code`, optimistic `REVISION_CONFLICT`, `LAST_OWNER_PROTECTED`, or `SELF_LOCKOUT_FORBIDDEN`.
- `422 VALIDATION_ERROR` — Field-level `details` array matching `mapValidationDetails` format expected by ADM-02/ADM-03 forms.
- `503 SERVICE_UNAVAILABLE` — Feature disabled by deployment configuration or database unavailable.
