# AYRA Admin Panel — Feature Verification Checklist

**Companion to:** `ADMIN_PANEL_COMPLETE_AUDIT.md`  
**Verdict:** `ADMIN_PANEL_STABILIZATION_REQUIRED`  
**Baselines:** backend `0220141` · frontend `bbde5a2` (prod) / audit worktree

Legend: ✅ verified · ⚠️ partial / coverage gap · ⛔ intentionally restricted · ❌ broken · ❓ owner decision

---

## Authentication & session

| Feature | Status | Evidence |
| --- | --- | --- |
| Admin login (valid) | ✅ | Isolated `POST /auth/login` 200 |
| Invalid credentials | ✅ | 401 `INVALID_CREDENTIALS` |
| Session cookie persistence | ✅ | Prod refresh retained admin session |
| Unauthorized API | ✅ | No cookie → 401 `UNAUTHENTICATED` |
| Customer → admin escalation | ✅ | Customer session + admin header → 401 |
| Logout / back-nav / multi-tab expiry | ⚠️ | Covered in prior ADM-03 acceptance; not fully re-timed this pass |
| Login rate limiting | ⚠️ | Unit/contract covered; not load-tested in prod |

## Layout & navigation

| Feature | Status | Evidence |
| --- | --- | --- |
| Sidebar items | ✅ | Prod walkthrough all primary links |
| Active route highlight | ✅ | Settings / System Health `current` |
| Mobile drawer control | ⚠️ | Control present; 390px not fully matrixed |
| Breadcrumbs | ✅ | Observed on Categories / Settings / System |
| Global search / shortcuts | ⚠️ | Control present; deep behaviour not re-proven |
| Profile / View storefront | ✅ | Controls present on prod |
| Advanced → System / Reconciliation | ✅ | Prod |
| Capability-driven nav | ✅ | Prior ADM-03 + prod menu |

## Dashboard

| Feature | Status | Evidence |
| --- | --- | --- |
| Product / taxonomy totals | ✅ | Prod UI + isolated summary API |
| Inventory low/out counts | ✅ | Prod Inventory Health + API |
| Sandbox recent orders | ✅ | Scoped; commercial sales disclosed disabled |
| Attention / quick actions | ✅ | Prod Overview |
| Fabricated commerce metrics | ✅ | Not presented as live revenue |

## Products

| Feature | Status | Evidence |
| --- | --- | --- |
| Create / edit | ✅ | Isolated API 201/200 |
| Publish rules | ✅ | Requires active category, primary image, **active** priced variant |
| Variants create/activate | ✅ | Draft→active then publish |
| Search / filters / pagination UI | ⚠️ | Prod directory renders; filters not every combination |
| Archive / concurrent conflict | ⚠️ | Contract tests exist; not every case re-run here |
| Public visibility | ✅ | `/products/:slug` 200 after publish |

## Categories

| Feature | Status | Evidence |
| --- | --- | --- |
| Create / activate / hierarchy UI | ✅ / ⚠️ | API create+activate; UI prod read-only |
| Slug validation / duplicates | ⚠️ | Backend validation; not every negative re-hit |
| Product counts | ✅ | Prod cards show published counts |

## Collections

| Feature | Status | Evidence |
| --- | --- | --- |
| Create / activate / assign | ✅ | Workflow D |
| Membership counts | ✅ | `totalItems: 1` |
| Storefront visibility | ✅ | `/collections/:slug` 200 |
| Archive behaviour | ⚠️ | Not re-mutated this pass |

## Inventory

| Feature | Status | Evidence |
| --- | --- | --- |
| Directory / pagination | ✅ | List meta OK (`pageSize` ≤ 48) |
| Adjust + reason | ✅ | availableStock 5 |
| Idempotency | ✅ | Same Idempotency-Key replay |
| Negative prevention | ✅ | 409 `STOCK_CONFLICT` |
| Dashboard consistency | ✅ | Summary inventory block |

## Media Library

| Feature | Status | Evidence |
| --- | --- | --- |
| Directory / product media | ✅ | Prod UI + `GET /admin/media/products/:id` |
| URL attach / alt / unlink | ✅ | Isolated with media origins |
| Upload / physical delete | ⛔ | Cloudinary uploads disabled |
| Preview/zoom/scroll-lock UI | ⚠️ | Not fully re-exercised in browser this pass |

## Orders

| Feature | Status | Evidence |
| --- | --- | --- |
| Sandbox directory / detail | ✅ | Prod empty state; preview seeded order |
| Filters / pagination | ⚠️ | UI present; not every filter combo |
| Real payments / COD / refunds | ⛔ | Out of scope |

## Customers

| Feature | Status | Evidence |
| --- | --- | --- |
| Directory / profile / search UI | ✅ | Prod + isolated list `items` |
| Notes / lifecycle | ⛔ prod / ✅ preview flags | Preview notes 201; status patch; prod gates remain |
| Addresses | ⛔ | 404 |
| Live commerce metrics | ⛔ | null fields / capability flag |

## Discounts

| Feature | Status | Evidence |
| --- | --- | --- |
| Create / edit / disable / archive | ✅ | Workflow F |
| Checkout apply / redemption | ⛔ | 404 / `checkoutApplied: false` |
| Validation (dates/amounts) | ⚠️ | Schema covered in unit; not every UI case |

## Staff & Access

| Feature | Status | Evidence |
| --- | --- | --- |
| Directory / roles display | ✅ | Prod page loads (prior + nav) |
| Invitations / role mutations | ⛔ | 503 `SERVICE_UNAVAILABLE` |

## Settings & System Health

| Feature | Status | Evidence |
| --- | --- | --- |
| General save + persist + conflict | ✅ | Workflow G |
| Launch checklist accuracy | ✅ | Prod awaiting/disabled items |
| Payments/shipping/tax/checkout panes | ⛔ / ⚠️ | Proposal/validation only — not false-saved |
| System health probes | ✅ | Prod System Health |

## Cross-module workflows A–G

| Workflow | Status | Evidence file |
| --- | --- | --- |
| A–G API | ✅ | `docs/audit-evidence/workflows-api.json` |
| A–G Playwright UI | ⚠️ | Re-run `accept-adm03` after harness changes |

## Regression suites

| Suite | Status |
| --- | --- |
| Backend unit 204/204 | ✅ |
| Admin unit 81/81 | ✅ |
| Shared 14/15 (1 skip) | ✅ |
| Live Mongo 116/116 | ✅ |
| Storefront / unified build / axe matrix | ⚠️ re-run before FULLY_VERIFIED |

---

## Verdict

```
ADMIN_PANEL_STABILIZATION_REQUIRED
```

Close remaining ⚠️ coverage items and re-run live/Playwright suites before promoting to `ADMIN_PANEL_FULLY_VERIFIED`.
