# Phase Tracker

Statuses: `NOT_STARTED` · `IN_PROGRESS` · `BLOCKED` · `READY_FOR_REVIEW` · `APPROVED` (set only after explicit user approval).

| Phase | Name                                   | Status                                  | Notes                                                             |
| ----- | -------------------------------------- | --------------------------------------- | ----------------------------------------------------------------- |
| 00    | MERN project foundation                | **APPROVED (technical implementation)** | Approved 2026-12-10. Local commit DEFERRED; remote CI NOT RUN     |
| 01    | Complete design system                 | **READY_FOR_REVIEW**                    | 2026-12-10. Closure done; awaiting visual approval                |
| 02    | Navigation and header                  | **APPROVED to proceed**                 | Per the Phase 03 brief (2026-12-10)                               |
| 03    | Hero section                           | **APPROVED (owner video locked)**       | 2026-12-10. Trimmed campaign MP4 film approved on Slide 01        |
| 04    | Categories and product cards           | **READY_FOR_REVIEW**                    | 2026-12-10. Shop by Category below hero + ProductCard/QuickView   |
| 05    | New arrivals and bestsellers           | **READY_FOR_REVIEW**                    | 2026-12-10. New Arrivals carousel + Bestsellers split             |
| 06    | Collections, occasions and gifting     | **READY_FOR_REVIEW**                    | 2026-12-10. Featured Collections, Occasions, Gifting editorial    |
| 07    | Brand story, trust and social gallery  | **READY_FOR_REVIEW**                    | 2026-12-10. Brand Story, Customer Trust & Lifestyle Gallery       |
| 08    | Newsletter, footer and homepage audit  | **READY_FOR_REVIEW**                    | 2026-12-10. Newsletter, editorial footer, wordmark & full audit   |
| 09    | Product listing and search             | **READY_FOR_REVIEW**                    | 2026-12-10. Shared discovery routes, filters, sort, search & URLs |
| 10    | Product details page                   | **READY_FOR_REVIEW**                    | 2026-12-11. Shared PDP `/products/:slug`, bag store; not approved |
| 11    | Wishlist and shopping bag              | **READY_FOR_REVIEW**                    | 2026-12-11. Independently re-verified; not approved               |
| 12    | Checkout and customer account UI       | **READY_FOR_REVIEW**                    | 2026-12-11. Independently re-verified; not approved               |
| 13    | Supporting website pages               | **READY_FOR_REVIEW**                    | 2026-12-11. Independently re-verified; not approved               |
| 14    | Backend database and API foundation    | **READY_FOR_REVIEW** (per Codex)        | 2026-12-11. Backend-owned; handover read, contract docs below     |
| 15    | Authentication and authorization       | NOT_STARTED                             |                                                                   |
| 16    | Product, category and inventory APIs   | NOT_STARTED                             |                                                                   |
| 17    | Orders, payments and shipping          | NOT_STARTED                             |                                                                   |
| 18    | Admin dashboard                        | **READY_FOR_REVIEW**                    | 2026-12-11. Phases 18A–18C complete; unified under `/admin/*`     |
| 19    | Frontend and backend integration       | **READY_FOR_REVIEW**                    | 2026-12-11. Live catalogue, auth, commerce & unified `/api/v1`    |
| 20    | Security, SEO and performance audit    | **READY_FOR_REVIEW**                    | 2026-12-11. Phase 20B/20C & unified origin hardening verified     |
| 21    | Complete testing and production launch | **IN_PROGRESS**                         | Unified two-project architecture verified locally; deploy pending |

## Unified Frontend Architecture Migration — READY_FOR_REVIEW (2026-12-11)

Consolidated `@jewellery/client` and `@jewellery/admin` into one deployable React + Vite build serving `/` (customer storefront) and `/admin/*` (AYRA Operations Console) on `https://jwellery-frontend-azure.vercel.app`, with one Express backend (`https://jwellery-backend-theta.vercel.app`).

| Area                   | Verification Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unified routing        | `/admin/login`, `/admin`, `/admin/products`, `/admin/categories`, `/admin/collections`, `/admin/inventory`, `/admin/orders`, `/admin/reconciliation`, `/admin/media`, `/admin/customers`, `/admin/settings` (+ legacy `/admin/catalog/*` aliases)                                                                                                                                                                                                                                                                     |
| Isolation              | Opening animation (`OpeningOverlay`), storefront header/footer/hero/newsletter excluded on `/admin/*`; admin base/heading rules scoped under `[data-ayra-admin]` (`admin/src/styles/scoped.css`)                                                                                                                                                                                                                                                                                                                      |
| Session isolation      | Same-origin dual cookies (`__Host-ayra_session` 24h customer, `__Host-ayra_admin_session` 4h admin) + `X-Ayra-Session: admin` allow-listed header + TOTP/CSRF                                                                                                                                                                                                                                                                                                                                                         |
| Bundle sizes           | Storefront main JS `534.92 → 536.11 kB` (`166.09 → 166.48 kB` gzip); main CSS unchanged `147.20 kB` (`23.26 kB` gzip); `UnifiedAdminApp` lazy chunk `51.75 kB` JS / `9.21 kB` CSS                                                                                                                                                                                                                                                                                                                                     |
| Backend checks         | `npm run format:check`, `npm run lint`, `npm test`, `npm run test:db` (local `mongod 8.2.6` rs0): **13 files / 158 unit tests passed** + **8 files / 83 live replica-set tests passed** (0 failed, 0 skipped), including `provision-admin.mjs` and unified-origin `ayra_session` / `ayra_admin_session` checks                                                                                                                                                                                                        |
| Atlas production       | `ayra_production` verified via `prepare-storage.mjs --plan ayra_production`: all **37 declared indexes** `present`, `catalogue_write_control` (`revision: 0`) present, `/api/v1/ready/writes` reports all 3 dependencies `"up"`, `0` published products                                                                                                                                                                                                                                                               |
| Live Chromium          | Built unified `vite preview` + Express + `mongod 8.2.6`: confirmed customer reload persistence, `/admin/orders` fail-closed redirect, TOTP sign-in, simultaneous `HttpOnly` `ayra_session` + `ayra_admin_session`, and independent admin logout; hosted `https://jwellery-frontend-azure.vercel.app` verified HTTP `200` on `/`, `/admin`, `/admin/login` (`noindex, nofollow`, `no-store`, lazy `UnifiedAdminApp` excluded on `/`), while `/api/v1/*` awaits backend Vercel `CLIENT_ORIGIN`/`ADMIN_ORIGIN` env setup |
| Frontend unit          | `npm run format:check`, `npm run lint`, `npm test`: **436 passed, 0 failed** (shared 15, client 375, admin 46)                                                                                                                                                                                                                                                                                                                                                                                                        |
| Playwright E2E         | Full dev matrix (3 projects, isolated ports): **443 passed, 235 skipped, 0 failed (678)**; `phase09.spec.js` (`desktop-1440`): **6 passed**; live `catalogue.live.spec.js` (Express + `mongod 8.2.6`): **12 passed, 0 failed**                                                                                                                                                                                                                                                                                        |
| Catalogue error states | `catalogueMessages.js`, `liveCatalogue.collectionStatus`, `useCatalogueDiscovery`, `ProductListingPage`, `ProductNotFound`: distinguishes API unavailable (`NETWORK_ERROR`/`TIMEOUT`/`INVALID_RESPONSE`), database/service unavailable (`503 SERVICE_UNAVAILABLE`), collection not found (`404`), empty collection (`200` with `0` items), filtered empty results, and populated responses                                                                                                                            |

## Phases 11–13 execution plan (recorded 2026-12-11, before editing)

Owner authorised Phases 11, 12 and 13 in one session (implementation only; no commit, deploy or
visual approval). Brand name stays configurable in `config/brand.js` (currently "Ayra Artificial
Jewellery"; the brief's "SIGMA" is the former working name).

Audit findings: one bag store (`state/bagStore.js` + `BagContext.jsx`, sessionStorage
`ayra:bag:v1`) and one wishlist store (`state/wishlistStore.js` + `WishlistContext.jsx`,
sessionStorage `storefront:wishlist:v1`), both mounted in `StorefrontLayout`; `Drawer`/`Modal`
(`OverlayLayer`) give focus trap, inert, scroll lock and restore; `FormField` + `TextInput`/
`Select`/`Textarea`/`Checkbox`/`RadioGroup`; `Accordion`; `QuantitySelector`; `CatalogueBreadcrumbs`;
`PreviewPage` still serves `/bag`, `/wishlist`, `/account` and ten content routes. Header bag is a
link to `/bag`.

Phase 11 — wishlist and bag:

1. Bag store: versioned localStorage envelope `ayra:bag:v2` (migrates v1 once), cross-tab
   `storage` sync, stricter identity/quantity validation, no price snapshots; explicit remove
   (decrement stops at 1). Catalogue resolution in `services/bag/` (names, images, current fixture
   prices, availability, removed items, integer-paise subtotal).
2. Wishlist store: same provider, versioned localStorage `ayra:wishlist:v2` (migrates v1), a
   synchronous `saveToWishlist` result so "move to wishlist" removes the bag line only after the
   save succeeded; product-level (documented).
3. Bag drawer (lazy chunk, `Drawer` end placement) opened by the header bag control (now a
   button) and from the PDP confirmation's "View bag"; `/bag` page (lazy); `/wishlist` page (lazy)
   with Add to Bag only when a complete available default variant exists, else Select Options.
4. Tests (unit + `tests/e2e/phase11.spec.js` + capture), `BAG_WISHLIST_ARCHITECTURE.md`, artifacts.

Phase 12 — checkout and account UI: lazy `/checkout` (contact & address → delivery → payment
preview → review) on the shared bag, in-memory form state only, local validation, no order or
payment; lazy account area `/account` (+ profile, addresses, orders, preferences) and auth
screens `/account/sign-in`, `/account/register`, `/account/forgot-password`,
`/account/reset-password` with honest not-connected states; documented future API contracts.

Phase 13 — supporting pages: shared editorial and policy layouts replacing PreviewPage on the
existing canonical routes (`/story`, `/assistance` as contact, `/care`, `/shipping-info`,
`/payment-info`, `/lookbook`, `/privacy`, `/terms`, `/cookies`, `/accessibility`) plus `/faq`,
`/returns`, `/size-guide` (reusing the PDP size-guide content); link audit; no invented policies.

Each phase: format, lint, unit, targeted browser tests, build, docs checkpoint; full regression,
performance and accessibility at the end.

## Phases 11–13 final regression closure (2026-12-11)

Fresh consolidated run after the `phase10.navigation` scroll-settle fix (supersedes the
412/223/1 run below). Phases 11–13 stay **READY_FOR_REVIEW**; nothing is APPROVED.

- Prettier and ESLint clean. Unit **262 passed, 0 failed** (admin 14, client 243, shared 5).
- Builds OK: client main `index` 506.52 KB / 153.96 KB gzip; admin 320.52 KB / 101.42 KB gzip.
- Full Playwright (3 projects, incl. axe and responsive specs, own servers on isolated ports,
  isolated output, traces off): **413 passed, 223 skipped, 0 failed (636)**. A first attempt was
  cut off by a tool timeout before its summary (410 passed, 0 failed, 3 unreported) and is not
  counted.
- Hero SHA-256 unchanged: desktop `a6ae6b3e…f1997`, mobile `3b50860e…f1184`.
- Proposed integration decisions P1–P10 and remaining frontend integration tasks recorded in
  `FRONTEND_BACKEND_CONTRACT_RECONCILIATION.md` §3–§4 (for review, not implemented). Footer
  tagline and "temporary brand name" copy recorded there (§5) as pending content corrections.
- Codex notice: `docs/BACKEND_HANDOVER_NOTICE.md` (no direct channel to Codex from this session;
  the owner forwards it). No backend files modified. Nothing committed, pushed or deployed.

## Phases 11–13 independent verification + Phase 14 contract handover (2026-12-11, later pass)

Re-verified from the working tree (not from the earlier reports). **Phases 11, 12 and 13 are
complete as implemented and stay READY_FOR_REVIEW; nothing is APPROVED.** Phase 14 is recorded
READY_FOR_REVIEW per Codex's `backend/docs/PHASE14_HANDOVER.md` (backend docs read, not edited).

- Phase 11: one bag store and one wishlist store; schemas `ayra:bag:v2`
  `{version:2, lines:[{productId, variantId, options, quantity, addedAt}]}` (≤10/line, ≤50 lines,
  keyed by variant) and `ayra:wishlist:v2` `{version:2, ids:[…]}` (≤200, product-level); integer
  paise; corrupted/unknown versions → empty; removed/unavailable lines block checkout; move to
  wishlist saves first; accessible drawer (focus trap, restore, axe clean).
- Phase 12: four-step guest checkout, local validation, disabled Place Order; account preview and
  four auth screens; `accountService` is not-connected (no request, token, cookie or session);
  form values in React state only; passwords cleared after each attempt.
- Phase 13: all 12 requested pages + `/payment-info` resolve (`/assistance` is the contact page);
  ten explicit "not confirmed yet" sections, policies marked draft; no invented policies found.
- New docs: [AUTHENTICATION_FRONTEND_CONTRACT.md](AUTHENTICATION_FRONTEND_CONTRACT.md) (Phase 15
  handover) and [FRONTEND_BACKEND_CONTRACT_RECONCILIATION.md](FRONTEND_BACKEND_CONTRACT_RECONCILIATION.md).
- Results: Prettier and ESLint clean; unit **262 passed** (admin 14, client 243, shared 5);
  builds OK — client main `index` 506.52 KB / 153.96 KB gzip, admin 320.52 / 101.42; full
  Playwright **412 passed, 223 skipped, 1 failed (636)**. The failure
  (`phase10.navigation` back-restores-scroll, desktop) reproduced in isolation 1/5 and 1/10: the
  test recorded `scrollY` before its 120 px wheel step landed (expected 1448, page and restore at
  1568). Test now waits for the position to settle; the exact assertion is unchanged; 20/20 pass.
- Link audit (own BFS crawler on the production build): 85 internal pages, 0 broken, only `#` is
  the skip link, no external links. Hero SHA-256 unchanged (desktop `a6ae6b3e…f1997`, mobile
  `3b50860e…f1184`); opening animation untouched.
- Artifacts: `artifacts/verification-2026-12-11/` (18 screenshots, 2 recordings) plus the
  existing `artifacts/phase11–13/`.
- Recorded, not changed: orphaned `pages/PreviewPage` and its `preview` strings in
  `config/navigation.js` (no route uses them); footer tagline "Fine jewellery…" and copyright
  "temporary brand name" (footer protected); fixture material claims (18k, diamond, platinum)
  contradict "Artificial Jewellery"; frontend password minimum 8 vs backend guideline 10.
- Nothing committed, pushed or deployed. Phase 15 not started.

## Phases 11–13 consolidated verification (2026-12-11)

- Prettier and ESLint clean. Unit: admin 14, client 243, shared 5 = **262 passed** (baseline 216).
- Builds OK. Client main 506.37 KB / 153.90 KB gzip (baseline 499.67 / 151.64; +6.70 KB for the
  bag drawer provider, storage helpers and lazy route definitions). Lazy chunks: BagPage 2.42,
  WishlistPage 3.92, BagDrawer 1.59, useBagActions 5.82, CheckoutPage 11.09, account 10.66,
  content 21.30, ProductDetailPage 30.83 KB. Admin unchanged (320.52 / 101.42).
- Full Playwright on the final code: **407 passed, 223 skipped, 6 failed (636)**. All 6 passed
  when re-run in isolation (a11y homepage mobile ×5 repeats: 10/10; four 320–1920 width sweeps
  4/4). They are load-related: axe sampled a mid-transition colour, and long width sweeps hit
  timeouts, after which Playwright reported truncated trace files. All Phase 11, 12 and 13 specs
  passed in both full runs. An earlier full run (made while rebuilds ran alongside) had
  409 passed / 4 failed, also passing in isolation.
- Lab performance (vite preview, desktop 1440, local machine, not field data): JS transferred
  per route — home 494.7 KB (1 file), PDP 537.8, bag 514.5, wishlist 510.2, checkout 528.8,
  account 510.9, supporting pages 528.5; LCP 72–224 ms; CLS ≤ 0.001 after the lazy-route fix
  (was up to 0.875 on direct visits); no long tasks; click-to-paint ≤ 13 ms.
- Hero checksums unchanged (desktop `a6ae6b3e…f1997`, mobile `3b50860e…f1184`); intro files untouched.
- Nothing committed, pushed or deployed. Phase 14 not started.

## Phase 13 checkpoint — READY_FOR_REVIEW (2026-12-11, not approved)

Completed: thirteen supporting pages on one lazy chunk (`pages/content`, content in
`config/supportingPages.js`) replacing every "Coming soon" placeholder — editorial (`/story`
"Beauty in Every Detail.", `/lookbook`), client care (`/assistance` with contact form preview,
`/faq`, `/shipping-info`, `/returns`, `/payment-info`, `/care`, `/size-guide`) and policy
foundations marked "Draft — awaiting approval" (`/privacy`, `/terms`, `/cookies`,
`/accessibility`). Shared size-guide instructions (`data/sizeGuides.js`). Not-found page gains
recovery links. Lazy-route CLS fix: `StorefrontLayout` main has `min-block-size: 100svh` and the
lazy-page fallback reserves a viewport. Details: `SUPPORTING_PAGES_ARCHITECTURE.md`.

Verification: unit 262 (admin 14, client 243, shared 5); `phase13.spec.js` all passed (link crawl:
56 internal targets, 0 broken, no `#` links; axe clean on 13 pages × 3 projects; widths 320–1920);
build: main 506.37 KB / 153.90 KB gzip, content chunk 21.30 (6.93 gzip). Artifacts:
`artifacts/phase13/` (28 screenshots, 2 recordings). Phase 14 not started.

## Phase 12 checkpoint — READY_FOR_REVIEW (2026-12-11, not approved)

Completed: lazy `/checkout` (contact & delivery → delivery options → payment preview → review;
guards for empty and blocked bags; error summary, inline errors, focus management; 60/40 layout,
sticky summary on desktop, collapsible summary on mobile; disabled Place Order with an honest
note); lazy account area (`/account` overview, profile, addresses, orders; Wishlist links to
`/wishlist`) and auth screens (`/account/sign-in`, `register`, `forgot-password`,
`reset-password`) with local validation and not-connected results. No auth, payment, order or
transmission. Preferences section intentionally not built (nothing real to manage). Details and
API contracts: `CHECKOUT_ACCOUNT_ARCHITECTURE.md`.

Files: `services/checkout/*`, `services/account/*`, `hooks/useFormFields.js`,
`components/checkout/*`, `pages/CheckoutPage/*`, `pages/account/*`, `routes/routes.jsx`
(`ACCOUNT_ROUTES`, checkout route; `account` removed from preview paths),
`tests/routing.test.jsx`, `tests/phase12Checkout.test.jsx`, `tests/e2e/phase12.spec.js`,
`tests/e2e/phase12.capture.spec.js`.

Verification: format and lint clean; unit admin 14, client 221, shared 5 (240) passed;
`phase12.spec.js` ×3 projects 36 passed (axe clean on checkout with errors and all six account
routes); build OK — main 507.20 KB / 154.17 KB gzip (+3.36 KB route definitions), CheckoutPage
11.09 (3.47 gzip), account 10.66 (3.23), shared `useFormFields` 5.73 (2.50). Artifacts:
`artifacts/phase12/` (26 screenshots, 2 recordings).

Limitations: entered details are lost on leaving checkout; format-only validation; nothing saves.
Next: Phase 13.

## Phase 11 checkpoint — READY_FOR_REVIEW (2026-12-11, not approved)

Completed: localStorage bag `ayra:bag:v2` and wishlist `ayra:wishlist:v2` (versioned, migrated
from the Phase 10 session keys, cross-tab sync, defensive parsing, identity/quantity only);
`services/bag` catalogue resolution (integer paise, unavailable/removed lines block checkout);
lazy bag drawer opened from the header bag button and the PDP/wishlist "View bag"; lazy `/bag`
and `/wishlist` pages; move-to-wishlist (save confirmed first); explicit removal only; quantity
safeguard 10 per line / 50 lines. Details: `BAG_WISHLIST_ARCHITECTURE.md`.

Files: `state/{bagStore.js,BagContext.jsx,wishlistStore.js,WishlistContext.jsx,storage.js,
bagDrawer.js,BagDrawerProvider.jsx}`, `services/bag/*`, `components/bag/*`, `pages/BagPage/*`,
`pages/WishlistPage/*`, `routes/routes.jsx` (`COMMERCE_ROUTES`), `HeaderActions.jsx`,
`SiteHeader.jsx`, `StorefrontLayout.jsx`, `ProductPurchaseActions.jsx`, `ProductDetailPage.jsx`,
`product.module.css`, `tests/setup.js` (clears Web Storage per test), tests below.

Verification: format and lint clean; unit admin 14, client 210, shared 5 (229) passed;
`phase11.spec.js` + `phase10.spec.js` + `phase10.navigation.spec.js` ×3 projects all passed;
axe clean on `/bag`, drawer, `/wishlist`; build OK — main 503.84 KB / 153.15 KB gzip (+4.17 KB:
drawer provider, storage helpers), BagPage 2.40, WishlistPage 3.92, BagDrawer 1.59, shared `bag`
chunk 11.82 (3.76 gzip), `useBagActions` 5.83 (2.24 gzip), PDP 31.97 (shared product code moved
to the `bag` chunk). Artifacts: `artifacts/phase11/` (12 screenshots, 2 recordings).

Limitations: mock prices and availability; demonstration quantity max; no server cart.
Next: Phase 12.

## Phase 10 stabilization — READY_FOR_REVIEW (2026-12-11, not approved)

Targeted corrections after the first review: ProductCard links are router links (no document
reload; real `<a href>` kept) plus `ScrollRestoration`; material terminology inventory and
separate unverified material attributes with an "Illustrative specification" PDP label; the
`phase07` trust test waits for actual reveal completion; bag foundation reviewed and Phase 11
requirements documented; bundle measurement definitions clarified. Results: unit 216 passed;
full Playwright 291 passed / 201 skipped / 0 failed; phase07 ×10 and the trust test ×30 with no
failures; builds, lint and format clean; hero checksums unchanged. Details:
PRODUCT_DETAIL_ARCHITECTURE.md §1, §2, §6, §14, §15.

## Phase 10 verification — first review (2026-12-11)

| Check                   | Result                                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------ |
| Unit tests              | 208 passed, 0 failed (admin 14 · client 189 · shared 5; baseline 184)                                  |
| Phase 10 browser spec   | 30 passed, 12 skipped, 0 failed                                                                        |
| Full browser regression | 286 passed, 184 skipped, 1 failed (`phase07.spec.js:86`, homepage reveal timing; passes on re-run ×2)  |
| axe                     | 0 violations: ring, necklace, not-found, Size Guide — all three projects                               |
| Bundle                  | main JS 492.41 → 496.24 KB (gzip 149.27 → 150.58); PDP lazy chunk 41.18 KB (13.09 gzip) + 18.76 KB CSS |
| Hero checksums          | unchanged (desktop `a6ae6b3e…`, mobile `3b50860e…`)                                                    |
| Details                 | `docs/PRODUCT_DETAIL_ARCHITECTURE.md` §11 and §14; artifacts in `artifacts/phase10/`                   |

## Phase 10 implementation plan (recorded 2026-12-10, before editing)

Audit findings that shape the plan:

- Product links already resolve to `/products/<id>` (`product.href`; id = slug, e.g. `demo-ring-01`) from ProductCard, Quick View, the search overlay and `searchCatalogue.js`; today `products/*` renders the honest PreviewPage. Convention kept: **`/products/:slug`** (no second URL scheme).
- `ProductCard` uses a plain `<a href>` (full document load) and is rendered outside a router in unit tests, so it stays unchanged. Product pages never replay the opening (`decideOpening` only plays when the session landed on `/`).
- No bag state exists. Wishlist lives in `state/WishlistContext.jsx` + `state/wishlistStore.js` (sessionStorage `storefront:wishlist:v1`; CATALOGUE_ARCHITECTURE.md's `ayra:wishlist` localStorage note is outdated and will be corrected).
- Overlays (`Modal`, `Drawer`, `OverlayLayer`, `Accordion`), `CatalogueBreadcrumbs`, `ProductCard`/`ProductGrid`, `WishlistButton`, `formatPrice` (integer paise) are reusable as-is.
- Catalogue photography is shared between products (e.g. `category-rings.webp` is byte-identical to the Aurelia ring photograph used by Lia Contoured Band). The PDP must label such galleries as illustrative rather than present them as this exact piece.
- The storefront never shows `compareAtPrice` (every surface passes `showCompareAt={false}`); the PDP follows suit (no discounts).

Plan:

1. Data: keep `mockProducts` untouched (IDs, slugs, flags, filters). Add `data/mock/productDetails.js` with per-product option definitions, generated variants (stable id, SKU, option values, integer-paise price, availability, image refs), gallery roles and a photography status. Variant counts follow each card's existing `variantNote`.
2. Services (`services/product/`): slug lookup, variant resolution/availability/price, related selection, recently viewed (sessionStorage, IDs only). Pure modules, unit tested.
3. Bag: new minimal `state/BagContext.jsx` + `state/bagStore.js` (sessionStorage, lines keyed by variant id, quantity policy capped at 10), mounted in StorefrontLayout beside the wishlist; header bag count via the existing `UtilityLinks counts` prop.
4. Route: lazy `products/:slug` with a sized skeleton fallback; `products/*` deeper paths → not found. Evaluate splitting the listing route; defer if risky.
5. UI: `pages/ProductDetailPage/` + `components/product/` (breadcrumbs, gallery, thumbnails, viewer, information, price, metal swatches, size selector, size guide, purchase actions, accordions, mobile purchase bar, related, recently viewed, not found).
6. Tests: unit (services, bag, page) and Playwright `phase10.spec.js` (+ `phase10.capture.spec.js` for artifacts, CAPTURE=1 only); update the two assertions that expected the old product preview page.
7. Measure bundles/LCP/CLS against the Phase 09 baseline (main JS 492.41 KB / 149.27 KB gzip, re-measured today), capture artifacts, update docs, set READY_FOR_REVIEW only after verification.

## Enhancement: premium cinematic opening experience — READY_FOR_REVIEW (2026-12-10, motion refinement applied)

Not approved: owner review of the recordings and the final Antigravity photography is required.
Not committed, pushed, merged or deployed.

| Item               | Result                                                                                                               |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Reference fidelity | Same timeline (timings, easings, order) as the supplied `script.js`; key frames side by side in `artifacts/opening/` |
| Presets            | cinematic (default; exit 10.3s, site revealed 11.6s, per-stage tuned) and reference ≈13.6s (`?intro=reference`, DEV) |
| Photography        | 7 slots TEMPORARY (existing homepage WebPs, 566 KB desktop set); manifest `client/src/assets/intro/README.md`        |
| Bundle             | main JS 413.59 → 418.74 KB (gzip 128.02 → 130.10); lazy `OpeningOverlay` 76.14 KB (gzip 29.87) + CSS 3.54 KB         |
| Hero videos        | SHA-256 identical before/after (desktop `a6ae6b3e…1997`, mobile `3b50860e…1184`)                                     |
| Tests              | lint, format, unit 164 (client 145), build pass; Playwright 240 passed, 147 skipped (capture/per-project), 0 failed  |

## Phase 00 verification (closure audit 2026-12-10, macOS, Node 24.21.0, npm 11.19.0)

Final results are recorded in CHANGELOG.md and the closure report.

| Check                                   | Command                        | Result                                                                            |
| --------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------- |
| Reproducible install                    | `npm ci`                       | PASS                                                                              |
| Dependency audit                        | `npm audit`                    | PASS, 0 vulnerabilities (point-in-time)                                           |
| Lint                                    | `npm run lint`                 | PASS                                                                              |
| Format                                  | `npm run format:check`         | PASS                                                                              |
| Unit + API tests (mocked DB)            | `npm run test`                 | PASS, 72/72 (shared 11, client 7, admin 5, server 49)                             |
| Builds                                  | `npm run build`                | PASS (client + admin)                                                             |
| Browser smoke                           | `npm run test:e2e`             | PASS, 32 passed, 4 skipped by design (API checks run in the desktop project only) |
| Live MongoDB (opt-in suite)             | `npm run test:db -w server`    | PASS, 5/5 against a temporary local mongod 8.2.6, `jewellery_test`                |
| Live MongoDB (manual recovery scenario) | real API + mongod stop/restart | PASS: 200 → 503 → auto-reconnect → 200, graceful close                            |
| Remote CI                               | GitHub Actions                 | **NOT_RUN**: no remote repository; nothing pushed                                 |

## Phase 00 status of record (2026-12-10)

| Item                      | Status                                                                                                                                                                           |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Technical implementation  | **APPROVED**                                                                                                                                                                     |
| Live MongoDB verification | **PASS** (temporary local mongod 8.2.6, `jewellery_test`; see TESTING_STRATEGY.md §2)                                                                                            |
| Automated tests           | **109 passed, 4 intentionally skipped** (72 Vitest unit/API + 32 Playwright + 5 opt-in live MongoDB; the 4 skips are the real-API Playwright checks outside the desktop project) |
| Dependency security audit | **0 reported vulnerabilities** (`npm audit`, 2026-12-10)                                                                                                                         |
| Semantic colours          | **APPROVED** (ADR-020)                                                                                                                                                           |
| Local Git commit          | **DEFERRED**: awaiting the Git identity and repository from the project owner (ADR-021)                                                                                          |
| Remote CI                 | **NOT RUN**: no remote repository yet                                                                                                                                            |
| Production deployment     | **NOT STARTED**                                                                                                                                                                  |

Remaining for later phases: business decisions B1–B14 (PROJECT_REQUIREMENTS.md §3, with B1 brand name needed by Phase 01–02), and live MongoDB in CI or shared environments (Phase 14).

## Phase 01 verification (2026-12-10, macOS, Node 24.21.0, npm 11.19.0, new frontend/ + backend/ layout)

| Check                  | Command (folder)                                  | Result                                                                                             |
| ---------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Install                | `npm install` (frontend, backend)                 | PASS                                                                                               |
| Dependency audit       | `npm audit` (frontend, backend)                   | PASS, 0 vulnerabilities each (point-in-time)                                                       |
| Lint                   | `npm run lint` (both)                             | PASS                                                                                               |
| Format                 | `npm run format:check` (both)                     | PASS                                                                                               |
| Unit / component / API | `npm run test` (both)                             | PASS, 132 run: shared 13 (+1 parity), client 64, admin 5, backend 49                               |
| Builds                 | `npm run build` (frontend)                        | PASS (client + admin). Design-system route and chunk absent from the production JS                 |
| Browser tests          | `E2E_*_PORT=… npm run test:e2e` (frontend)        | PASS, 111 passed, 21 skipped by design, incl. 36 axe/keyboard tests (TESTING_STRATEGY.md §2a)      |
| Responsive widths      | 320, 390, 480, 768, 1024, 1280, 1440, 1920        | PASS, no horizontal overflow                                                                       |
| Screenshot review      | `CAPTURE=1` capture spec (46 images, git-ignored) | Reviewed. Fixed: card label collision on narrow cards, sticky toolbar on phones, placeholder crops |
| Backend isolation      | copy of `backend/` alone: `npm ci`, test, start   | PASS: 0 vulnerabilities, 49/49, `/health` 200 (ADR-029)                                            |
| Frontend isolation     | copy of `frontend/` alone: `npm ci`, test, build  | PASS (parity test skipped without backend)                                                         |
| Real fonts             | type-specimen e2e + `document.fonts.check()`      | PASS: Marcellus 400, Inter 400/500/600, `₹`                                                        |
| Live MongoDB           | not required (frontend-only phase)                | NOT RUN                                                                                            |
| Remote CI              | GitHub Actions                                    | NOT RUN: no remote repository                                                                      |

## Phase 01 status of record

| Item                     | Status                                                                    |
| ------------------------ | ------------------------------------------------------------------------- |
| Implementation           | **READY_FOR_REVIEW** (not approved)                                       |
| Functional colour tokens | **APPROVED** 2026-12-10 (ADR-025)                                         |
| Video footage            | **NOT AVAILABLE**: states shown as labelled test states; no asset created |
| Local Git commit         | **DEFERRED** (ADR-021)                                                    |
| Remote CI / deployment   | **NOT RUN / NOT STARTED**                                                 |

## Phase 02 verification (2026-12-10, macOS, Node 24.21.0, npm 11.19.0)

| Check            | Command (folder)                                    | Result                                                           |
| ---------------- | --------------------------------------------------- | ---------------------------------------------------------------- |
| Lint / format    | `npm run lint`, `npm run format:check` (frontend)   | PASS                                                             |
| Unit / component | `npm run test` (frontend)                           | PASS, 114: shared 14, client 95, admin 5                         |
| Build            | `npm run build` (frontend)                          | PASS; no design-system code in production JS                     |
| Dependency audit | `npm audit` (frontend)                              | PASS, 0 vulnerabilities; no new dependencies                     |
| Browser tests    | `PW_REUSE_SERVERS=1 npx playwright test` (frontend) | PASS, 145 passed, 47 skipped by design (TESTING_STRATEGY.md §2b) |
| Accessibility    | axe in `a11y.spec.js` (all projects)                | PASS, 0 violations, no rules disabled                            |
| Visual review    | `CAPTURE=1` navigation capture spec                 | 25 screenshots and 4 recordings reviewed                         |
| Backend          | not touched                                         | n/a                                                              |

## Phase 02 status of record

| Item                                        | Status                                                                        |
| ------------------------------------------- | ----------------------------------------------------------------------------- |
| Implementation                              | **READY_FOR_REVIEW** (not approved)                                           |
| Brand name                                  | TEMPORARY "SIGMA" (`config/brand.js`), pending B1                             |
| Navigation content                          | TEMPORARY and illustrative (`config/navigation.js`)                           |
| Menu imagery                                | Original illustrative SVG artwork; **licensed photography pending** (ADR-034) |
| Category/product/account/wishlist/bag pages | Honest preview pages (ADR-033); built in later phases                         |
| Homepage hero                               | Implemented in Phase 03                                                       |
| Local Git commit                            | **DEFERRED** (ADR-021)                                                        |

## Phase 03 verification (2026-12-10, macOS, Node 24.21.0, npm 11.19.0)

| Check            | Command (folder)                                    | Result                                                                                                                                                                                                                                               |
| ---------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lint / format    | `npm run lint`, `npm run format:check` (frontend)   | PASS                                                                                                                                                                                                                                                 |
| Unit / component | `npm run test` (frontend)                           | PASS, 133: shared 14, client 114 (+19), admin 5                                                                                                                                                                                                      |
| Build            | `npm run build` (frontend)                          | PASS; the test-media switch is absent from production JS                                                                                                                                                                                             |
| Bundle           | Phase 02 → Phase 03 client build                    | JS 374.06 → 383.93 KB (gzip 114.95 → 118.30); CSS 41.17 → 53.96 KB (gzip 7.82 → 10.06); posters 13 KB + 8 KB (one loads)                                                                                                                             |
| Dependency audit | `npm audit` (frontend)                              | PASS, 0 vulnerabilities; no new dependencies                                                                                                                                                                                                         |
| Browser tests    | `PW_REUSE_SERVERS=1 npx playwright test` (frontend) | PASS, 180 passed, 57 skipped by design (TESTING_STRATEGY.md §2c)                                                                                                                                                                                     |
| Accessibility    | axe, all projects                                   | PASS, 0 violations (hero playing, paused, failed media, reduced motion)                                                                                                                                                                              |
| Lab performance  | production `vite preview`, Playwright, 3 runs each  | Desktop: CLS 0, no long tasks, 60 fps during the entrance. Mobile (4× CPU, ~1.6 Mbps, 150 ms): LCP 520–592 ms (poster), CLS 0.0018, no long tasks, 60 fps. These are local measurements on repeat loads (warm cache), **not** field Core Web Vitals. |
| Real playback    | synthetic WebM clip in Chromium                     | Verified decoding, autoplay, pause, resume and off-screen pause. **Campaign footage not verified: none exists.**                                                                                                                                     |
| Backend          | not touched                                         | n/a                                                                                                                                                                                                                                                  |

## Phase 03 status of record

| Item                            | Status                                                                                               |
| ------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Technical implementation        | **READY_FOR_REVIEW** (not approved)                                                                  |
| Final cinematic visual approval | **PENDING**: needs licensed campaign footage (desktop 16:9, portrait 9:16; 12–18s; H.264 MP4 + WebM) |
| Hero media                      | Original illustrative WebP posters; `video: null`; synthetic test clips used only in tests           |
| Hero copy                       | TEMPORARY, from the Phase 03 brief (`config/heroCampaign.js`)                                        |
| CTA destination                 | Honest preview page `/collections/signature`                                                         |
| Local Git commit                | **DEFERRED** (ADR-021)                                                                               |
