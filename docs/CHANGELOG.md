# Changelog

All notable changes to this project. Format based on Keep a Changelog.

## [Unreleased] — Opening: golden lotus blossom (2026-12-26) — approved by the owner

### Added

- `components/LogoBlossom` and `config/logoBlossom.js`: a closed golden lotus opens into the official
  AYRISH JEWELS logo (ADR-040); extraction script and source PNG in `client/scripts/logo-blossom/`.

### Changed

- The opening's final stage uses plain Warm Ivory instead of the slot 07 photograph, and its exit
  takes 0.95s. Earlier stages are unchanged.
- Reduced motion shows the finished logo with a short fade instead of bypassing the opening.

### Removed

- `components/intro/IntroBrandReveal.jsx` (the per-character wordmark).

## [Unreleased] — Phases 11–13 verification and backend contract handover (2026-12-11)

### Added

- `docs/AUTHENTICATION_FRONTEND_CONTRACT.md` (Phase 15 handover) and
  `docs/FRONTEND_BACKEND_CONTRACT_RECONCILIATION.md` (mapping to the Phase 14 backend drafts).

### Changed

- `tests/e2e/phase10.navigation.spec.js`: the back-navigation test waits for the scroll position
  to settle before recording it (race fix; exact restoration assertion unchanged).
- Docs: `PHASE_TRACKER.md` (verification entry, Phase 14 READY_FOR_REVIEW per Codex),
  `ARCHITECTURE.md` (brand line, Phase 14 models, contract links, Vite command lock),
  `CHECKOUT_ACCOUNT_ARCHITECTURE.md` §8 (superseded-path note, table fix).

## [Unreleased] — Phase 13 supporting pages (2026-12-11) — READY_FOR_REVIEW

### Added

- Supporting pages on the canonical routes (`/story`, `/lookbook`, `/assistance`, `/shipping-info`, `/payment-info`, `/care`, `/privacy`, `/terms`, `/cookies`, `/accessibility`) plus `/faq`, `/returns`, `/size-guide`; editorial, support and policy layouts; `docs/SUPPORTING_PAGES_ARCHITECTURE.md`; Phase 13 unit, browser (link crawl) and capture tests.

### Changed

- PreviewPage is no longer routed. Size-guide instructions moved to `data/sizeGuides.js` (shared). Not-found page offers Home, Shop and Personal Assistance. Story h1 is now "Beauty in Every Detail." (Phase 07 tests updated). Lazy routes no longer shift the footer on direct visits (main min-height, viewport-height fallback).

## [Unreleased] — Phase 12 checkout and account UI (2026-12-11) — READY_FOR_REVIEW

### Added

- Lazy `/checkout` with four steps, guards, local validation, error summary and honest not-connected payment and ordering; no personal data persisted, logged or sent.
- Lazy account area (`/account`, `/account/profile`, `/account/addresses`, `/account/orders`) and auth screens (`/account/sign-in`, `/account/register`, `/account/forgot-password`, `/account/reset-password`); `services/account` boundary that never simulates success.
- `services/checkout`, `components/checkout`, `hooks/useFormFields.js`, `docs/CHECKOUT_ACCOUNT_ARCHITECTURE.md`, Phase 12 unit, browser and capture tests.

## [Unreleased] — Phase 11 wishlist and bag (2026-12-11) — READY_FOR_REVIEW

### Added

- Bag drawer (lazy; header bag control is now a button that opens it; "View bag" after adding on the PDP and wishlist), `/bag` page and `/wishlist` page (lazy routes; removed from the preview placeholders).
- `services/bag` (catalogue resolution, availability checks, quick-add variants), `state/storage.js`, `components/bag/*`.
- `docs/BAG_WISHLIST_ARCHITECTURE.md`, `tests/e2e/phase11.spec.js`, `tests/e2e/phase11.capture.spec.js`, `client/src/tests/phase11Bag.test.jsx`.

### Changed

- Bag and wishlist persist to versioned localStorage (`ayra:bag:v2`, `ayra:wishlist:v2`), migrating the Phase 10 session keys once; cross-tab sync; quantity changes never remove a line.
- Phase 10 bag-store unit tests moved to the Phase 11 suite; header bag assertions use the button role.

## [Unreleased] — Phase 10 stabilization (2026-12-11) — READY_FOR_REVIEW

### Changed

- **Product navigation without reloads:** ProductCard's title link renders a React Router `<Link>` inside a router (still a real `<a href>`; plain `<a>` outside one). Covers homepage, listing, search, related and recently viewed cards; search results and Quick View already used router links.
- **Scroll restoration:** `StorefrontLayout` mounts `ScrollRestoration` (top on PUSH, restored on back/forward); the PDP's own scroll-to-top effect removed.
- **Material attributes:** `materialSpecFor()` / `productMaterialSpecs` add separate, unverified `baseMaterial`, `finish`, `plating`, `decorativeStones` fields on every product detail; the PDP labels the listed material line "Illustrative specification". Catalogue text, IDs and slugs unchanged.
- **Tests:** `phase07.spec.js` trust layout waits for real reveal completion; `phase10.spec.js:35` accepts the documented `?variant=` URL; Phase 07/08 route unit tests use a data router (as production does); new `tests/e2e/phase10.navigation.spec.js` and unit tests for card links, bag guards, corrupted bag storage and material attributes.

### Verification

- Unit 216 passed. Full Playwright 291 passed / 201 skipped / 0 failed (492). phase07 ×10: 80 passed; trust test ×30: 30 passed. Builds, ESLint, Prettier clean. Hero checksums unchanged. Main entry 499.67 KB / 151.64 KB gzip (+3.43 KB); PDP chunk 41.64 KB.

## [Unreleased] — Phase 10: product detail page (2026-12-11) — READY_FOR_REVIEW

### Added

- **Shared product detail page** at `/products/:slug` (`pages/ProductDetailPage/`, lazy route chunk with a sized skeleton): breadcrumbs from catalogue relationships, gallery (scroll-snap swipe, thumbnails, arrows, keyboard, failure handling, honest illustrative captions), accessible fullscreen viewer with true-resolution zoom only, Marcellus name, variant-aware INR price, metal swatches, size/length/finish chips with inline validation, size guide (honest preview, no invented chart), Add to Bag + Save, assistance link, five accordions, mobile sticky purchase bar, "Complete the Look." related pieces, recently viewed, product not-found recovery page, product metadata (title, description, canonical prep).
- **Product services** (`services/product/`): slug lookup, pure variant resolution/pricing/availability, deterministic related selection, sessionStorage recently viewed (IDs only).
- **Demonstration variant data** (`data/mock/productDetails.js`): stable variant IDs, demonstration SKUs, integer-paise prices, availability and image refs for all 24 products; `catalogue.js` unchanged.
- **Minimal shared bag** (`state/bagStore.js`, `state/BagContext.jsx`) mounted in `StorefrontLayout`; header bag count via the existing `UtilityLinks` count badge.
- **Overlay placement `fullscreen`** (additive) for the image viewer.
- **Docs & tests:** `docs/PRODUCT_DETAIL_ARCHITECTURE.md`; `client/src/tests/phase10Product.test.jsx`; `tests/e2e/phase10.spec.js`; `tests/e2e/phase10.capture.spec.js` (`artifacts/phase10/`, `CAPTURE=1`).

### Changed

- `products/*` no longer renders the preview page; PreviewPage's product branch removed.
- Search-overlay unit test now expects the real product page (lazy route: awaits the location change).
- CATALOGUE_ARCHITECTURE.md / DESIGN_SYSTEM.md: wishlist storage corrected to `sessionStorage` `storefront:wishlist:v1`.

### Bundle

- Main JS 492.41 → 496.24 KB (gzip 149.27 → 150.58); PDP chunk 41.18 KB (13.09 gzip) + 18.76 KB CSS. Listing-route split measured (−37.58 KB raw / −10.07 KB gzip) and deferred.

### Verification

- Unit 208 passed (baseline 184). Phase 10 spec 30 passed / 12 skipped. Full browser regression 286 passed / 184 skipped / 1 failed (`phase07.spec.js:86`, homepage reveal timing; passes on re-run). axe 0 violations. Hero checksums unchanged.

## [Unreleased] — Phase 09: product listing, category pages, filtering, sorting & search (2026-12-10) — READY_FOR_REVIEW

### Added

- **Pure catalogue query engine (`client/src/services/catalogue/`):** framework-agnostic ESM pipeline covering option metadata (`filterMeta.js`), faceted OR-within-group / AND-across-group filtering with live cross-facet counts (`catalogueFilters.js`), case/accent/whitespace-normalized weighted search ranking (`catalogueSearch.js`), numeric paise sorting (`catalogueSort.js`), allowlisted/sanitized URL parameter serialization (`urlState.js`), and `queryCatalogue` / `countMatchingProducts` (`catalogueService.js`, `PAGE_SIZE = 12`).
- **Expanded illustrative catalogue (`client/src/data/mock/catalogue.js`) & contextual configs (`client/src/config/listingConfigs.js`):** 24 structured demonstration pieces (6 per primary category: Rings, Earrings, Necklaces, Bracelets) preserving all 7 existing homepage items, prices, and megamenu `src/assets/editorial/` deferral.
- **Persistent wishlist & shared layout sync (`client/src/state/` & `StorefrontLayout.jsx`):** `wishlistStore.js` + `WishlistContext.jsx` sync localStorage-persisted wishlist state across homepage cards, discovery grids, Quick View, and search results; `StorefrontLayout` exposes `data-header-compact` and `--sticky-offset` (`116px` / `80px` / `64px`) to `ListingToolbar`.
- **Shared discovery experience (`pages/ProductListingPage/` + `components/catalogue/` + `hooks/useCatalogueDiscovery.js`):** mounts `/shop`, `/shop/:category`, `/shop/:category/:subcategory`, `/new-arrivals`, `/bestsellers`, `/collections`, `/collections/:slug`, `/occasions/:slug`, `/gifting`, `/gifting/:slug`, and `/search` with `CatalogueBreadcrumbs`, `CategoryIntroduction`, `SubcategoryNavigation`, sticky `ListingToolbar` + `SortSelector`, collapsible `FilterSidebar`, `FilterGroup`, `PriceRangeFilter`, `ActiveFilters` chips, draft/apply `MobileFilterDrawer`, responsive `ListingProductGrid` reusing approved `ProductCard` & `ProductQuickView`, `CatalogueEmptyState`, and `LoadMoreProducts`.
- **Documentation & tests:** `docs/CATALOGUE_ARCHITECTURE.md`, updated `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `PHOTOGRAPHY_BACKLOG.md`, `client/src/tests/phase09Catalogue.test.jsx`, `tests/e2e/phase09.spec.js`, and `tests/e2e/phase09.capture.spec.js` (14 visual PNGs + 2 WebM interaction recordings in `artifacts/phase09/`).

### Changed

- **Header SearchOverlay (`SearchOverlay.jsx`):** preserves keyboard `ArrowDown` traversal while navigating Enter submissions and `"View all X matching pieces"` links cleanly to `/search?q=...` via `URLSearchParams`.
- **Accessibility & rapid URL state:** fixed mobile `<480px` `SortSelector` label via visually-hidden CSS, synchronized `aria-controls` / `aria-expanded` on `ListingToolbar`, aligned sidebar accordion headings to `<h2>` (`headingLevel="h2"`), and guarded rapid consecutive filter/sort commits via `pendingQueryRef` in `useCatalogueDiscovery.js`.

## [Unreleased] — Phase 08: newsletter, editorial footer & complete homepage audit (2026-12-10) — READY_FOR_REVIEW

### Added

- **Newsletter signup section** (`components/homepage/newsletter/` + `config/homepageNewsletter.js`): Soft Sand (`#E9DFD0`) editorial band (`Private Invitations — Letters from the House.`) reusing `ProductSectionHeading`, `TextInput`, `HelperText`, `ValidationMessage`, and primary `Button`. Validates empty/invalid emails cleanly and displays an honest preview-mode confirmation notice linked to `/privacy`.
- **Editorial luxury footer & oversized animated wordmark** (`components/layout/SiteFooter/` + `config/footer.js` via `StorefrontLayout.jsx`): Deep Charcoal (`#302A24`) storefront footer with Warm Ivory (`#FAF8F3`) contrast, 4 navigation columns (`Collections`, `Categories`, `Client Care`, `The House`) switching smoothly into accessible WAI-ARIA `Accordion` disclosures on mobile (`< 768px`), legal/preview notice row with `Back to top ↑`, and an edge-aligned Marcellus wordmark (`FooterWordmark`) revealing character-by-character through overflow clip masks (`820ms` staggered).
- **Photography Replacement Backlog** (`docs/PHOTOGRAPHY_BACKLOG.md`): formally documents the four deferred HD opening animation replacement assets (`intro-06.webp`, `intro-06-mobile.webp`, `intro-07.webp`, `intro-07-mobile.webp`), target `2560×1440` / `3840×2160` (`16:9`) and `1440×2560` (`9:16`) resolutions, observed `HTTP 503` + `1344×756` / `756×1344` native generator ceilings, and pending Phase 06/07 photography items without altering opening animation or hero video files.
- **Legal preview routes:** added `'privacy'`, `'terms'`, `'cookies'`, and `'accessibility'` to `PREVIEW_PATHS` in `routes/routes.jsx` and `PreviewPage.jsx`.
- **Tests:** `client/src/tests/phase08FooterNewsletter.test.jsx`, `tests/e2e/phase08.spec.js` (including full-page CLS/image/overflow/axe audit across `320..1920px`), and `tests/e2e/phase08.capture.spec.js`.

## [Unreleased] — Opening animation: cinematic motion refinement (2026-12-10) — READY_FOR_REVIEW

### Changed

- **Default preset `cinematic`** replaces the 4.6s `production` preset (which uniformly accelerated the reference with `timeScale` ≈2.96): every stage individually paced at 1× — counter ≈4s and a beat at 100%, two-step bar eased in and out, seven reveals at 1.1s / 0.32s, a 4s zoom, wordmark 1.0s / 0.12s with a 0.5s hold, a 1.0s exit with the header entering over 1.1s and the hero released 0.4s in. Exit at 10.3s, site fully revealed at ≈11.6s. `reference` preset unchanged.
- **Rendering:** progress bar animates `scaleX` with the readout sliding by `x` (same picture as the reference's width push, no per-frame layout); counter mask as an overflow clip; temporary `will-change`; covered photographs stop painting; start waits for web fonts as well as image decode.
- **Tests:** per-stage cinematic assertions; browser waits scaled to the longer timeline (assertions unchanged); review captures now true 60fps and key frames on a paused clock.

## [Unreleased] — Enhancement: premium cinematic opening experience (2026-12-10) — READY_FOR_REVIEW

### Added

- **Opening experience** (`components/intro/`, `config/openingExperience.js`): the supplied reference opening animation as a full-screen overlay on the first homepage load of a session — rolling digit counter, Champagne progress bar, seven right-to-left clip-path photograph reveals, 1.3× composition expansion and a per-character SIGMA wordmark rise — handing over into the real header and the hero campaign video. Production preset ≈4.6s; reference timing via `?intro=reference` (DEV); `?intro=replay` (DEV) replays.
- **Skip intro** button and Escape; reduced motion bypasses it; never replays on refresh or internal navigation; not shown when a session starts on another page.
- **Photography slots** `src/assets/intro/intro-01…07.webp` (+ optional `-mobile`), discovered automatically; TEMPORARY fallbacks from existing homepage photography; manifest `src/assets/intro/README.md`.
- **Dependency:** `gsap@3.14.1` (client, exact pin), lazy-loaded with the overlay only (ADR-039).
- **Tests:** `client/src/tests/opening.test.jsx`, `opening-failure.test.jsx`, `tests/e2e/opening.spec.js`, `tests/e2e/opening.capture.spec.js`; e2e fixture `openingSeen`/`openingIntro`.

### Changed

- Hero lifecycle (minimal): `useVideoPlayback` `hold` option and `useHeroPlayback(sources, { hold })`; `useHeroEntrance({ held })`; `CinematicHero` reads `OpeningContext` (`data-held`, `data-opening-handover`) so the entrance, carousel progress and video wait under the overlay and slide 1's media is present at the handover. The hero's first-visit veil does not run when the opening has played.
- `HomePage` is wrapped in `OpeningExperience`.
- Hero video files unchanged (SHA-256 verified).

## [Unreleased] — Phase 07: brand story, customer trust & lifestyle gallery (2026-12-10) — READY_FOR_REVIEW

### Added

- **Brand Story & Craftsmanship** (`components/homepage/brand/` + `config/homepageBrandStory.js`): inset architectural Warm Ivory (`#FAF8F3`) composition below The Art of Gifting combining `~54%` `3:4` close-up portrait imagery on the left (`CraftsmanshipEditorial`) with asymmetric editorial typography (`Behind the Beauty — Beauty in Every Detail.`), clip-mask reveals (`1.04 → 1`), and animated `Discover Our Story →` link to `/story`.
- **Customer Trust & Brand Experience** (`components/homepage/trust/` + `config/homepageTrust.js`): compact Warm Ivory architectural band bordered by hairline separators displaying four configurable neutral customer information pillars (`Quality & Materials`, `Delivery & Packaging`, `Shopping & Payments`, `Personal Assistance`) with thin-stroke Lucide icons (`Gem`, `Package`, `ShieldCheck`, `Headphones`), 4-col horizontal desktop layout, 2-col tablet/mobile grid, and zero fabricated claims, guarantees, or fake contact details.
- **Lifestyle & Social Gallery** (`components/homepage/lifestyle/` + `config/homepageLifestyle.js`): lookbook gallery (`A Little Everyday Inspiration — The Art of Wearing.`) with 4 borderless `3:4` portrait photographs (`The Ring Edit`, `The Earring Edit`, `The Layering Edit`, `The Bracelet Edit`), narrow architectural gaps across 4-col desktop/tablet, `1 → 1.035` pointer hover zoom, and native horizontal scroll-snap swipe gallery on mobile (`~1.8–2.1` visible tiles); zero fake social handles, usernames, or testimonials.
- **Temporary & derived visual assets:** `src/assets/brand/brand-story-temporary-detail.webp` and four `src/assets/lifestyle/lifestyle-*.webp` portraits derived from existing authorized RAW session files after image generation returned `HTTP 503 UNAVAILABLE` (`gemini-nano-banana-3` server capacity exhaustion following prior `HTTP 429` limits); dedicated craftsmanship workbench and lifestyle generations remain itemized in the asset backlog.
- **Routes & preview labels:** added `'story'`, `'care'`, `'shipping-info'`, `'payment-info'`, `'assistance'`, and `'lookbook'` to `PREVIEW_PATHS` in `routes/routes.jsx` with clean titles in `PreviewPage.jsx`.
- **Tests:** `client/src/tests/phase07Editorial.test.jsx`, `tests/e2e/phase07.spec.js`, and `tests/e2e/phase07.capture.spec.js`.

## [Unreleased] — Phase 06: featured collections, shop by occasion & gifting editorial (2026-12-10) — READY_FOR_REVIEW

### Added

- **Featured Collections showcase** (`components/homepage/collections/` + `config/homepageCollections.js`): asymmetric `52:48` portrait composition (`Everyday Gold`, `Modern Heirlooms`) on Warm Ivory (`#FAF8F3`) with desktop vertical stagger (`44–64px`), masked portrait reveals (`1.04 → 1`), and Champagne underline/arrow hover transitions.
- **Shop by Occasion strip** (`components/homepage/occasions/` + `config/homepageOccasions.js`): 3 balanced `3:4` lifestyle editorial panels (`Wedding`, `Everyday`, `Celebrations`) on desktop/tablet and a native scroll-snap horizontal swipe gallery (`~1.35–1.55` cards visible) on mobile.
- **The Art of Gifting campaign band** (`components/homepage/gifting/` + `config/homepageGifting.js`): full-width Soft Sand (`#E9DFD0`) split editorial layout (`~41%` copy left · `~59%` campaign photography right) with Deep Charcoal primary `Explore Gifts` CTA, hairline secondary discovery links (`Gifts for Her`, `Anniversary Gifts`, `Birthday Gifts`), and dormant `giftBudgetRanges` config (`enabled: false`).
- **Temporary & derived visual assets:** `src/assets/collections/`, `src/assets/occasions/`, and temporary gifting image in `src/assets/gifting/gifting-temporary-campaign.webp` (`image-generator` returned `HTTP 429 RESOURCE_EXHAUSTED`, quota reset `2h31m40s`; unbranded ivory box & Indian bridal styling flagged pending quota recovery).
- **Routes & preview labels:** added `'gifting/*'` and `'occasions/*'` to `PREVIEW_PATHS` in `routes/routes.jsx` with clean titles in `PreviewPage.jsx`.
- **Tests:** `client/src/tests/phase06Editorial.test.jsx`, `tests/e2e/phase06.spec.js`, and `tests/e2e/phase06.capture.spec.js`.

## [Unreleased] — Phase 05: new arrivals & bestsellers editorial showcase (2026-12-10) — READY_FOR_REVIEW

### Added

- **New Arrivals showcase** (`components/homepage/products/NewArrivals/`, `ProductCarousel/`, `ProductSectionHeading/`): horizontal native scroll-snap gallery below `Shop by Category` displaying 7 configurable sample pieces from `config/homepageProducts.js`, featuring thin hairline progress tracking, disabled start/end navigation arrows, clip-mask scroll reveals, and right-aligned `View All New Arrivals` link.
- **Bestsellers showcase** (`components/homepage/products/Bestsellers/`, `EditorialProductFeature/`): asymmetric desktop split on Soft Sand (`#E9DFD0`) pairing a 3:4 portrait editorial photograph on the left with `Forever Favourites.`, two curated `ProductCard` instances, and `Explore the Collection` on the right; switches cleanly to an independent editorial vertical stack (`Heading → Campaign image → 2-col product grid → CTA`) on mobile/portrait viewports.
- **Shared homepage interaction state** (`pages/HomePage/HomePage.jsx`): synchronized wishlist state (`aria-pressed`) across `NewArrivals` and `Bestsellers` plus a single shared `ProductQuickView` modal (`showCompareAt={false}` on homepage to exclude promotional discounts).
- **Photography & dataset extensions:** dedicated product WebPs (`src/assets/products/`) and `bestsellers-campaign.webp` (`src/assets/campaigns/`) derived from existing Phase 03 studio/session imagery (`image-generator` returned `HTTP 429 RESOURCE_EXHAUSTED`, quota reset `2h54m2s`); extended central `data/mock/catalogue.js` with `collections`, `newArrival`, and `bestseller` flags.
- **Tests:** `client/src/tests/homepageProducts.test.jsx`, `tests/e2e/homepageProducts.spec.js`, and `tests/e2e/homepageProducts.capture.spec.js`.

## [Unreleased] — Phase 04: category experience & product card refinement (2026-12-10) — READY_FOR_REVIEW

### Added

- **Homepage Shop by Category** (`components/homepage/categories/`): `ShopByCategory`, `CategoryGallery`, `CategoryEditorialCard`, `categories.module.css`, and `config/homepageCategories.js` rendered directly below the locked `CinematicHero` on `HomePage`. Features four portrait 3:4 editorial categories (`Rings`, `Earrings`, `Necklaces`, `Bracelets`) with coordinated single-run IntersectionObserver scroll reveals, fine-pointer hover zoom + Champagne underline + directional arrow shift, 4-col desktop / 2-col tablet layout, and horizontal scroll-snap swipe gallery on mobile.
- **Product Quick View** (`components/commerce/ProductQuickView.jsx`): reusable accessible `Modal` wrapper showing product photography, category label, sample price, mock metal/size selectors, and a direct `View product details` link.
- **Consistent worn secondary product photography** (`celeste-necklace-worn.webp`, `lumiere-earrings-worn.webp`) derived from unused Phase 03 session portraits (image generation tool returned `HTTP 429 RESOURCE_EXHAUSTED`).
- **Tests:** `client/src/tests/categories.test.jsx`, `ProductQuickView` coverage in `commerce.test.jsx`, `tests/e2e/categories.spec.js`, and `tests/e2e/categories.capture.spec.js`.

### Changed

- Refined `ProductCard` and `commerce.module.css` with optional category eyebrow, optional variant count note, `500ms` secondary-image crossfade + subtle scale, minimalist wishlist styling, and hairline `Quick View` bar.
- Updated `data/mock/catalogue.js` with category labels, `/products/*` destinations, and consistent Studio → Worn image pairs (removing mismatched secondary photography on the unavailable bracelet sample).

## [Unreleased] — Phase 03: homepage cinematic hero (2026-12-10) — READY_FOR_REVIEW (footage pending)

### Added

- **Homepage cinematic hero** (`components/homepage/hero/`): CinematicHero, HeroVideo, HeroContent, HeroVideoControls, BrandIntroduction, one `hero.module.css`.
- **Configuration:** `config/heroCampaign.js` holds the campaign copy, posters, `video: null`, focal points, wash strength and the portrait composition query.
- **Hooks:** `useHeroPlayback` and `useHeroEntrance`; `utils/sessionFlag.js`.
- **Shared playback hook:** `components/media/useVideoPlayback.js`, extracted from VideoSurface and now used by both.
- **Button:** a `to` prop renders a router `<Link>`.
- **StorefrontLayout:** a `--site-header-height` variable.
- **Assets:** original illustrative hero posters (WebP); synthetic test clips (`tests/fixtures/media`, tests only).
- **Tests:**
  - 19 client tests;
  - `hero.spec.js` (layout, introduction, stability, poster, contrast, synthetic playback, reduced motion);
  - hero axe scans;
  - `hero.capture.spec.js`;
  - the `addScrollRoom` e2e helper.

### Changed

- The homepage placeholder hero is replaced. HomePage renders `CinematicHero`, and `HomePage.module.css` is removed.
- VideoSurface now uses the shared hook. Its behaviour is unchanged (its 9 tests pass) and it additionally pauses on hidden tabs.
- Sticky-header e2e tests add test-only scroll room, because the homepage now fits the viewport.

## [Unreleased] — Phase 02: storefront navigation and header (2026-12-10) — APPROVED to proceed

### Added

- **Storefront layout** at `/`: an announcement bar (config-driven; rotation with a pause control when there are several messages) and a sticky Classic Luxury header. The header has:
  - a desktop brand row and category row;
  - a dedicated mobile row;
  - a compact state without layout shift (ADR-031).
- **Navigation components** (`components/navigation/`):
  - BrandWordmark, HeaderActions, DesktopNavigation;
  - MegaMenu: editorial disclosure panels (ADR-032);
  - SearchOverlay: local mock search with suggestions, categories, sample pieces, results, empty state and keyboard navigation;
  - MobileNavigation: drawer with expandable groups.
- **Configuration:** `config/brand.js` (temporary SIGMA) and `config/navigation.js` (temporary, illustrative content).
- **Hook and pages:** `hooks/useStickyHeader.js`, `HomePage` (hero placeholder, Phase 03) and `PreviewPage` (honest temporary destinations, ADR-033).
- **Overlay additions:** a `top` overlay placement and an `ariaLabel` option on OverlayLayer.
- **Artwork:** original illustrative editorial artwork (ADR-034).
- **Tests:**
  - client tests grow from 64 to 95 (foundation-screen tests replaced);
  - `navigation.spec.js` and new axe scans of every header state;
  - a navigation capture spec with recordings.

### Changed

- The homepage no longer shows the Phase 00 foundation screen. `FoundationPage` and `useBackendStatus` are removed; the API service layer is kept.
- Page titles come from React `<title>`: "SIGMA · Jewellery", "Rings · SIGMA".
- `client.spec.js` now checks the storefront homepage. The Inter 600 face is loaded explicitly, because the header doesn't use it.

### Fixed

- **Overlay panels could not scroll internally when content was taller than the viewport.** The layer's grid row grew to fit its content. It is now `minmax(0, 1fr)`. This affected the Phase 01 Drawer and was found by the new drawer e2e test.
- **The announcement content sat outside any landmark** (axe `region`). It is now a labelled `aside`.

## [Unreleased] — Phase 01 closure (2026-12-10) — READY_FOR_REVIEW

### Changed

- **Functional colour tokens approved** (ADR-025): text-inverse (ivory), champagne-text `#74603D`, border-control (charcoal 55%), border-subtle (charcoal 14%), border-strong and focus-ring (charcoal). The `/design-system` badges read Approved; a unit test pins the values.
- **Backend is independently installable** (ADR-029): API constants moved to `backend/src/constants/api.js`; the `file:../frontend/shared` dependency is removed. A parity test guards drift.

### Added

- Typography direction specimen (SIGMA wordmark, headline, section heading, product name, body, INR price) with a real-font e2e check.
- `@axe-core/playwright` (dev only) and `tests/e2e/a11y.spec.js` (ADR-030).
- Capture spec: typography specimen, full-page overview and a motion WebM recording.

### Fixed

- Toast container carried an `aria-label` without a role (axe `aria-prohibited-attr`).
- Colour section cited the pre-restructure `packages/shared` path.

## [Unreleased] — Phase 01: design system and motion architecture (2026-12-10) — READY_FOR_REVIEW

### Added

- **Tokens:**
  - Fluid type scale with rem-based clamps and typography utility classes.
  - Spacing to `--space-40`, stepped container gutters, section spacing, touch target, radii, focus ring and a single overlay elevation.
  - Motion durations (100–1000ms), four easings, and stagger and reveal tokens, all zeroed under reduced motion or `html[data-motion='reduced']`.
- **Provisional colour tokens (PROPOSED, not approved):** text-inverse, champagne-text `#74603D`, border-control, border-subtle, border-strong, focus-ring, backdrop, skeleton. Approved brand and semantic values are unchanged.
- **Components:** layout primitives; Button, IconButton and Icon (lucide-react); form controls with FormField wiring; commerce presentation components on labelled mock data; Modal/Drawer/Dialog/Accordion/Tooltip/Popover on a shared accessible layer stack; skeleton, loader, empty, error, alert, toast and status feedback; VideoSurface.
- **Motion primitives:** MotionProvider, useInView, usePresence, RevealText, RevealImage, FadeIn, StaggerGroup, EditorialParallax, AnimatedPresence, PageTransition (demo).
- **`/design-system` internal route:** 27 sections, index, motion switch, replay and state inspection. Development builds only, unless `VITE_ENABLE_DESIGN_SYSTEM=true`.
- **Tests:**
  - 57 new client unit/component tests (client total 64), with jsdom stand-ins for IntersectionObserver, matchMedia and media playback.
  - A Playwright design-system spec (responsive width matrix, overlays, reduced motion, fonts) and an opt-in screenshot capture spec.
- **Configuration:** `E2E_CLIENT_PORT` / `E2E_ADMIN_PORT` / `E2E_API_PORT` let Playwright run its own servers alongside yours (ADR-028).
- **Decisions:** ADR-023 to ADR-028.

### Changed

- **Token renames:** `--radius-xs` → `--radius-sm` (2px), the old `--radius-sm` (4px) → `--radius-md`, `--duration-fast|base|slow` → the new motion scale. `--letter-spacing-label` is now 0.04em. Existing usages were migrated.
- The focus ring uses `--focus-ring-width` / `--focus-ring-offset`.

### Fixed during Phase 01

- Presence race: a stale exit frame could unmount an overlay opened right after page load.
- Focus was not restored to the trigger in real browsers, because the page was still `inert` when focus returned.
- RevealText accessible names joined words across lines.
- React Router hydration warning on the lazy design-system route.

## [Unreleased] — Phase 00: project foundation (2026-12-10)

### Changed

- **Repository layout:** split into two independent npm projects, `frontend/` (client, admin, shared, Playwright) and `backend/` (API), each with its own lockfile and lint/format config. Docs moved into `frontend/docs` and `backend/docs`. See ADR-022.

### Added

- **Monorepo:** npm workspaces (`client`, `admin`, `server`, `packages/shared`), a single lockfile, root scripts (`dev`, `dev:*`, `build`, `build:*`, `lint`, `format`, `format:check`, `test`, `test:e2e`), `.nvmrc` (Node 24), `.editorconfig`, `.gitignore`, Prettier and ESLint flat config.
- **Shared package:** approved palette and provisional foundation tokens (`tokens.css`), self-hosted Marcellus 400 and Inter 400/500/600 WOFF2 (latin + latin-ext) with OFL licences (`fonts.css`), `reset.css`, `accessibility.css` (focus ring, skip link, visually-hidden, reduced motion), constants (API paths, error codes, brand palette and fonts, breakpoints) and `createApiClient`.
- **Customer app:** Vite + React 19 + React Router 8 (port 5173, strict) with dev `/api` proxy, route table, root layout with skip link, root error boundary and route error element, a not-found page, env config, API service and a temporary Phase 00 foundation screen (wordmark, font specimens including ₹, palette, API/DB status).
- **Admin app:** independent Vite + React app (port 5174, strict) with its own routes, layout, error handling, not-found page and temporary foundation screen.
- **API:** Express 5 app factory and server entry; Zod-validated env; Pino structured logging with redaction; request IDs; Helmet; CORS allow-list; JSON body limit; per-IP rate limiting; standard success and error envelopes; 404 and error middleware; `GET /api/v1/health` and `GET /api/v1/ready`; Mongoose connection lifecycle with ping-based health; graceful shutdown.
- **Tests:** 72 Vitest tests (shared 11, client 7, admin 5, server 49), plus 5 opt-in live MongoDB tests, and 32 Playwright smoke tests (Chromium at 390/768/1440 px; 4 API checks intentionally run only at 1440).
- **CI:** GitHub Actions workflow (lint, format check, tests, both builds, Playwright). No deploy step.
- **Docs:** README plus 13 documents under `docs/`.

### Changed

- Default API port is **5001** instead of the proposed 5000, because macOS AirPlay Receiver occupies 5000 (ADR-006, approved).

### Phase 00 closure audit (2026-12-10)

- **Process management:** Playwright no longer reuses whatever process answers on a port. Reuse is opt-in with `PW_REUSE_SERVERS=1`, and a taken port now fails with a clear message. The API logs an explicit `Port N is already in use…` message on `EADDRINUSE`. Recorded the manual `pkill -f` incident and added the process-management rule (ADR-018, DEVELOPMENT_GUIDELINES §9). Verified that one SIGINT cleanly stops all `npm run dev` processes.
- **Security hardening:** production env validation requires https `CLIENT_ORIGIN`/`ADMIN_ORIGIN`. The unexpected-error log redacts MongoDB credentials from message and stack (ADR-019). Added 3 server tests (production https origins, production error-response shape, log redaction).
- **Live MongoDB:** added the opt-in suite `npm run test:db -w server` (5 tests, loopback + `*_test` guard, excluded from the default run). Verified against a temporary local mongod 8.2.6, including the manual stop/restart recovery and shutdown scenario.
- **Docs:** approvals recorded (ADR-004, 006, 014–017). Permanent typography and colour rules. Semantic colour proposals with contrast against ivory, sand and white. Dependency audit, security review, process model and outstanding items.

### Phase 00 approval (2026-12-10)

- Phase 00 technical implementation **approved**. Status of record: live MongoDB PASS; 109 tests passed, 4 intentionally skipped; `npm audit` 0 reported vulnerabilities; local commit DEFERRED; remote CI NOT RUN; production deployment NOT STARTED.
- Semantic colours **approved** for functional UI states and supporting text only: success `#2F6B3F`, error `#9B2C2C`, warning `#7A5200`, information `#2C5577`, secondary text = Deep Charcoal at 78% (ADR-020). `tokens.css` comments updated; no token values changed.
- Local commit deferred until a Git identity is provided (ADR-021).
