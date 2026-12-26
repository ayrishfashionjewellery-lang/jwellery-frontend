# Architecture Decision Records

Format: context → decision → alternatives → consequences. Status values: Accepted / **Approved** (explicitly approved by the project owner) / Proposed / Superseded.

**Approved at the Phase 00 review (2026-12-10):** backend port 5001 with a configurable `PORT` (ADR-006); the existing `Jwellery/` directory as the monorepo root (ADR-015); no unnecessary empty directories (ADR-014); self-hosted Marcellus and Inter (ADR-004); Inter for all prices, currency symbols and financial values (ADR-004); pure CSS + CSS Modules (ADR-016); mocked database tests as temporary database-independent verification (ADR-017).

## ADR-001 npm workspaces monorepo (Accepted)

- **Context:** three apps plus shared tokens, which need atomic changes and one dependency graph.
- **Decision:** npm workspaces (`client`, `admin`, `server`, `packages/shared`) with a single root lockfile and root scripts. `concurrently` runs all dev servers.
- **Alternatives:** pnpm/Yarn workspaces (an extra tool); Turborepo or Nx (overkill for three apps); separate repositories (token drift, harder coordinated changes).
- **Consequences:** `npm install` from the root only. Each frontend still builds and deploys independently.

## ADR-002 Node.js 24 LTS (Accepted)

- **Context:** dependencies need Node ≥ 22.12 (Vite 8, Vitest 5, React Router 8, jsdom 31, ESLint 10).
- **Decision:** Node 24 LTS (`.nvmrc` = 24, `engines: >=24 <25`). Verified with 24.21.0 and npm 11.19.0.
- **Consequences:** Node's built-in `--env-file-if-exists` and `--watch` replace dotenv and nodemon.

## ADR-003 Shared package holds tokens, fonts, constants and the API client, but no React components (Accepted)

- **Decision:** `@jewellery/shared` is plain ES modules + CSS with no build step and no runtime dependencies. It holds `tokens.css`, `fonts.css`, `reset.css`, `accessibility.css`, WOFF2 fonts and licences, constants (API paths, error codes, palette, breakpoints) and `createApiClient`.
- **Alternatives:** shared React UI kit (couples the two apps' release cycles and designs); duplicating tokens per app (drift).
- **Consequences:** tiny feedback components (ErrorBoundary, ErrorFallback, NotFound) are duplicated in client and admin on purpose. The palette is mirrored in `brand.js`, and a unit test enforces equality with `tokens.css`.

## ADR-004 Self-hosted WOFF2 fonts vendored from Fontsource; Inter for all financial values (Approved)

- **Context:** reliability, privacy (no Google Fonts requests) and control over `@font-face`.
- **Decision:** copy the Fontsource 5.3.1 latin and latin-ext WOFF2 subsets (Marcellus 400; Inter 400/500/600) plus the OFL licences into `packages/shared/fonts`, and write `fonts.css` by hand with `font-display: swap` and `unicode-range`.
- **Alternatives:** `@fontsource/*` as npm dependencies (less control, more files shipped); the Google Fonts CDN (external requests).
- **Finding:** Marcellus has **no ₹ glyph**. Inter has it (latin-ext). Prices must use Inter, which matches the approved role of Inter for prices.

## ADR-005 Express 5 API with dependency-injected app factory (Accepted)

- **Decision:** `createApp({ config, logger, readinessCheck })` builds the app and `server.js` wires real dependencies. Express 5 forwards async errors natively.
- **Consequences:** API tests run in-process with Supertest, no port and no database.

## ADR-006 API port 5001 instead of 5000 (Approved)

- **Context:** on macOS 12+ the AirPlay Receiver (ControlCenter) listens on port 5000 and answers `403`. On this machine the API could not bind to 5000, and the dev proxy reached AirPlay instead. Found by the Playwright proxy test.
- **Decision:** default `PORT=5001` (`backend/.env.example`, env default, Vite proxy target, Playwright).
- **Alternatives:** keep 5000 and ask every macOS developer to disable AirPlay Receiver.
- **Consequences:** `PORT` (API) and `API_PROXY_TARGET` (Vite apps) stay configurable. Approved at the Phase 00 review.

## ADR-007 Readiness is never a false positive (Accepted)

- **Decision:** `/ready` returns 200 only when Mongoose `readyState === 1` **and** `admin().ping()` succeeds within 2 s. A missing check, missing URI or thrown error means 503.
- **Consequences:** CI (no database) sees 503 by design. Liveness stays independent of dependencies.

## ADR-008 Start-up behaviour without a database (Accepted)

- **Decision:** development and test start without `MONGODB_URI` (warning, readiness 503). Production requires it (env validation) and exits if the first connection fails.
- **Alternatives:** always fail fast (blocks frontend work without a DB); always continue (hides production misconfiguration).

## ADR-009 ESLint flat config without import-ordering plugin (Accepted)

- **Decision:** ESLint 10 with `@eslint/js` recommended, `react-hooks`, `react-refresh` and `globals`. Prettier handles formatting. Import order is a documented convention (DEVELOPMENT_GUIDELINES §3) checked in review.
- **Alternatives:** `eslint-plugin-import`/`import-x` for automated ordering (a heavier dependency tree). Can be added later if review burden grows.
- **Note:** ESLint 10 tracks JSX references natively, so `eslint-plugin-react` is not needed for `no-unused-vars`.

## ADR-010 CORS rejects unknown browser origins with 403 (Accepted)

- **Decision:** exact allow-list (`CLIENT_ORIGIN`, `ADMIN_ORIGIN`), `credentials: true`. Unknown origins get `403 CORS_REJECTED` rather than a silent missing header. Requests without `Origin` (probes, server-to-server) are allowed.
- **Consequences:** misconfigured origins are obvious in development. Production uses same-origin routing anyway.

## ADR-011 Structured logging with Pino (Accepted)

- **Decision:** `pino` + `pino-http`, JSON to stdout, ISO timestamps, `service`/`env` base fields, `requestId` correlation, minimal request serializer, redaction paths for credentials, and redaction of Mongo URIs in error messages.
- **Alternatives:** Winston (heavier, slower), Morgan (not structured).

## ADR-012 In-memory rate limiting for now (Accepted, revisit before scaling)

- **Decision:** `express-rate-limit` at 300 requests per 15 minutes per IP on `/api/v1`, with probes exempt and limits configurable through env.
- **Consequences:** correct only for one instance. A Redis store is required before horizontal scaling (Phase 20/21).

## ADR-013 Browser tests mock the API, except a dedicated proxy check (Accepted)

- **Decision:** the UI smoke tests intercept `/health` and `/ready` so results don't depend on MongoDB. They fail on any console or page error. `api.spec.js` checks the real API through the Vite proxy once.
- **Consequences:** deterministic CI. The real HTTP path is still exercised.

## ADR-014 No speculative empty directories (Approved)

- **Decision:** create planned directories (`features/`, `store/`, `models/`, …) only with their first real file. The intended structure is documented in ARCHITECTURE.md §5.

## ADR-015 Existing `Jwellery/` directory is the monorepo root (Approved)

- **Context:** the brief's tree shows a `jewellery-platform/` root, but the working directory `Jwellery/` was empty.
- **Decision:** use `Jwellery/` as the root. The root `package.json` is named `jewellery-platform`.
- **Consequences:** no nested project folder. All paths in the docs are relative to `Jwellery/`.

## ADR-016 Pure CSS + CSS Modules + custom-property tokens (Approved)

- **Decision:** global foundations in `packages/shared/styles` and `<app>/src/styles`. Component styles in colocated `*.module.css`. All values come from tokens. No CSS framework or CSS-in-JS.
- **Verification:** a dependency-tree scan finds no Tailwind, Bootstrap, MUI, Chakra, shadcn/Radix, styled-components or Emotion packages, and a source scan finds no references.

## ADR-017 Mocked database tests now; opt-in live MongoDB suite (Approved / Accepted)

- **Context:** the default test run must not need a database, but readiness must be proven against a real server.
- **Decision:** the default `npm run test` uses an injected fake driver (labelled as such). `npm run test:db -w @jewellery/server` runs `src/tests/live/*.live.test.js` against `MONGODB_TEST_URI`. It **refuses** any non-loopback host or any database not ending in `_test`. Live tests are excluded from the default suite and CI.
- **Consequences:** live verification is repeatable on any machine with a local MongoDB. See TESTING_STRATEGY.md §3.

## ADR-018 Process ownership: only stop what we started (Accepted)

- **Context:** during Phase 00 verification, a manual clean-up command (`pkill -f vite` plus a `pkill -f` on the API command line, typed in an ad-hoc shell to stop screenshot servers) terminated **every** process whose command line matched. It was not part of any project script, but it could have stopped unrelated development servers on the machine. This is recorded as an incident.
- **Audit of the implementation:** no project script, config or code uses `pkill`, `killall`, `kill` or `process.kill`.
  - `npm run dev` runs `concurrently`, which only signals its own three children (`--kill-others-on-fail` applies to those children only). One `SIGINT`/`SIGTERM` to the npm process stops all three cleanly; verified, and the API logs a graceful shutdown with exit 0.
  - The API's shutdown handler closes only its own HTTP server and Mongoose connection.
  - Playwright's `webServer` starts its own servers as child processes and stops only those.
- **Change:** `reuseExistingServer` is now **off by default**. It was on locally, and any process answering on a port (e.g. AirPlay on 5000, or someone else's app on 5173) was silently treated as our server. Now a taken port fails fast with `http://localhost:5173 is already used…`. Set `PW_REUSE_SERVERS=1` to deliberately reuse servers you started; Playwright then neither starts nor stops them. The API prints an explicit `Port N is already in use…` message on `EADDRINUSE`. Vite's `strictPort` prints `Port 5173 is already in use`.
- **Rule** (DEVELOPMENT_GUIDELINES §9): never terminate processes by name or pattern. Track the PID you started (`$!`, a child-process handle, or a tool's own task ID) and signal only that PID, preferring `SIGINT`/`SIGTERM` before `SIGKILL`.
- **Known limitation:** if a port is held by a process that accepts TCP but never answers HTTP, Playwright's readiness probe can wait without timing out. That is upstream behaviour; free the port and rerun.

## ADR-019 Production configuration guards (Accepted)

- **Decision:** with `NODE_ENV=production`, env validation also requires `MONGODB_URI` and **https** `CLIENT_ORIGIN`/`ADMIN_ORIGIN`. The unexpected-error log redacts MongoDB URI credentials from the message and stack.

## ADR-020 Semantic colours (Approved 2026-12-10)

- **Decision:** success `#2F6B3F`, error `#9B2C2C`, warning `#7A5200`, information `#2C5577`, secondary text = Deep Charcoal at 78% opacity (`rgb(48 42 36 / 78%)`). All are ≥ 4.5:1 on ivory, sand and white (DESIGN_SYSTEM.md §1).
- **Rule:** use them only for functional UI states and supporting text. They do not replace or modify the approved brand palette, and they are not used decoratively.
- **Functional tokens:** `--color-text-inverse`, `--color-champagne-text`, `--color-border-control`, `--color-border-subtle`, `--color-border-strong` and `--color-focus-ring` were approved at Phase 01 closure; see ADR-025.

## ADR-021 Local commit deferred until a Git identity is provided (Accepted)

- **Context:** no Git author identity is configured on the development machine.
- **Decision:** defer the Phase 00 commit until the project owner supplies the GitHub repository and Git identity. No author email is guessed, the Claude account email is not used, and global Git config is not modified. Nothing is pushed, merged or deployed.
- **Consequences:** the Phase 00 work stays uncommitted on `feat/phase-00-project-foundation` (pre-commit audit passed on 2026-12-10).

## ADR-022 Separate frontend and backend projects (Accepted 2026-12-10)

- **Context:** the owner wants only a `frontend/` and a `backend/` folder at the repository root.
- **Decision:** split the single root workspace into two npm projects. `frontend/` holds `client`, `admin`, `shared`, the Playwright tests, frontend docs and its own lint/format config and lockfile. `backend/` holds the API, backend docs and its own config and lockfile. The backend originally consumed `@jewellery/shared` as `file:../frontend/shared`; ADR-029 removes that link. The root keeps only `.github/`, `.gitignore` and `README.md`. Supersedes the single-lockfile and root-scripts parts of ADR-001.
- **Consequences:** `npm install` runs in each folder. There is no single command starting all three apps: run `npm run dev` in both folders. CI runs one job per project plus the browser tests.

## ADR-023 Motion: native CSS and IntersectionObserver, no animation library in Phase 01 (Accepted, Phase 01)

- **Context:** Phase 01 needed reveals, stagger, presence, parallax and overlay transitions. GSAP was excluded until Phase 03, and a React motion library would add weight for effects CSS already does well.
- **Decision:** CSS transitions driven by duration and easing tokens, `IntersectionObserver` (observe once, then disconnect), a `usePresence` hook that reads exit completion from `transitionend`, and an rAF-throttled parallax that listens only while in view. Only `transform`, `opacity` and `clip-path` animate.
- **Consequences:** no new runtime dependency for motion. Reduced motion is applied once, by zeroing tokens. GSAP (or similar) can be evaluated in Phase 03 for hero timelines only.

## ADR-024 Icons: lucide-react (Accepted, Phase 01)

- **Decision:** `lucide-react@^1.89.0` (ISC licence) in `@jewellery/client`, tree-shaken per icon and rendered through `<Icon>` at a single 1.25px absolute stroke. Required set: search, menu, close, account, wishlist, bag, arrow, chevron, plus, minus, filter, play, pause, info, check, warning.
- **Verification:** `npm audit` reports 0 vulnerabilities after installation.

## ADR-025 Functional colour tokens (Approved at Phase 01 closure, 2026-12-10)

- **Decision (approved by the owner):**
  - `--color-text-inverse` = Ivory (13.35:1 on charcoal).
  - `--color-champagne-text` = `#74603D` (5.68 / 4.57 / 6.03 on ivory / sand / white).
  - `--color-border-control` = charcoal 55% (3.36 / 3.16 / 3.43, meets 3:1 non-text).
  - `--color-border-subtle` = charcoal 14% (decorative only).
  - `--color-border-strong` and `--color-focus-ring` = charcoal (≥ 10.75:1).
- **Status:** APPROVED. Marked as approved in tokens.css, DESIGN_SYSTEM.md §3 and on `/design-system`, and pinned by `frontend/shared/tests/tokens.test.js`. The five brand colours and the approved semantic colours are unchanged.

## ADR-026 `/design-system` is a build-time gated internal route (Accepted, Phase 01)

- **Decision:** the route exists only when `import.meta.env.DEV || VITE_ENABLE_DESIGN_SYSTEM === 'true'`. It is lazy-loaded, never linked from the storefront, and the page is `noindex`.
- **Verification:** a standard `npm run build` emits no design-system chunk or code. A flagged build emits a separate `DesignSystemPage` chunk.
- **Rule:** a deployment that sets the flag must be access-protected (for example, a password-protected preview). Production builds never set it.

## ADR-027 Custom accessible overlays instead of a headless UI library (Accepted, Phase 01)

- **Decision:** Modal, Drawer and Dialog share one implementation:
  - a portal with `role="dialog"`/`alertdialog` and `aria-modal`;
  - a module-level layer stack, in which only the top layer handles Escape and every other `<body>` child is `inert`;
  - a focus trap with restoration, and a reference-counted scroll lock.
- **Ordering detail:** the inert release is declared before the focus trap, so on close the page becomes interactive before focus returns to the trigger. Browsers refuse focus on inert elements; jsdom does not, which is why the e2e suite covers this.
- **Consequences:** no extra dependency. The behaviour is covered by RTL and Playwright tests.

## ADR-028 Playwright ports are overridable (Accepted, Phase 01)

- **Context:** after the ADR-022 restructure, the developer's own long-running dev servers held 5173/5174/5001 and were serving stale modules. ADR-018 forbids stopping them, and reusing them gave invalid results (missing fonts).
- **Decision:** `E2E_CLIENT_PORT`, `E2E_ADMIN_PORT` and `E2E_API_PORT` (defaults 5173/5174/5001) make Playwright start its own servers on free ports. It passes matching `PORT`, `CLIENT_ORIGIN`, `ADMIN_ORIGIN` and `API_PROXY_TARGET` to them, and `E2E_ADMIN_URL` to the specs. CI is unchanged.

## ADR-029 Backend owns its API contract constants (Accepted, Phase 01 closure)

- **Context:** after ADR-022 the backend still depended on `"@jewellery/shared": "file:../frontend/shared"` (package.json and lockfile) for `API_BASE_PATH`, `REQUEST_ID_HEADER` and `ERROR_CODES`. A backend-only copy failed: `npm ci` created a dangling symlink and the API could not start (`ERR_MODULE_NOT_FOUND`).
- **Decision:** the constants live in `backend/src/constants/api.js`; the seven importing backend files use relative imports; the dependency is removed from `backend/package.json` and its lockfile. The frontend keeps `frontend/shared/constants/api.js` for its API client.
- **Drift guard:** `frontend/shared/tests/apiContractParity.test.js` compares the two copies when both folders are present and is skipped in a frontend-only checkout. Change both files together.
- **Rejected:** publishing a private package or a third root workspace (a new restructure, out of scope); generating one copy from the other (a build step for four constants).
- **Verification:** an isolated copy of `backend/` (no frontend, no `node_modules`) ran `npm ci` (0 vulnerabilities), all 49 tests, and served `/api/v1/health` (200). An isolated copy of `frontend/` installed, tested (parity test skipped) and built.

## ADR-030 Automated accessibility checks with axe-core in Playwright (Accepted, Phase 01 closure)

- **Decision:** `@axe-core/playwright` (devDependency of `frontend/` only) runs in `tests/e2e/a11y.spec.js` in all three projects, with WCAG 2.0/2.1/2.2 A and AA plus best-practice tags. No rule is disabled or excluded: a violation is a defect to fix.
- **Scope:** storefront and admin foundation pages; `/design-system` with full motion (after reveals settle) and reduced motion; open modal, confirmation dialog, drawer and quick view; form error states; product cards with wishlist pressed. Keyboard checks assert a visible focus ring at every Tab stop, the modal focus trap and restoration, and keyboard operation of the wishlist toggle and accordion.
- **Limits:** axe detects roughly a third of WCAG issues and reports some colour-contrast cases (text over images or gradients) as "needs review" rather than failures; those are not asserted. Screen-reader output is not tested automatically.
- **Found and fixed:** an `aria-label` on a role-less toast container (`aria-prohibited-attr`, serious). The focus-ring check initially missed stretched card links, whose ring is drawn on `::after`; the check now reads the pseudo-element, and the ring was confirmed visible.

## ADR-031 Sticky header compacts without changing its height (Accepted, Phase 02)

- **Context:** a header that shrinks while sticky changes the document height around its own threshold. That makes it flicker (shrink, sentinel moves back, grow…) and shifts the content below.
- **Decision:** the header always has the same height. On desktop it is `position: sticky; top: -28px`, so once stuck the top 28px of the brand row sits above the viewport edge. In the compact state the wordmark (`scale(0.72)`) and the utility groups move 14px down into the visible part with transforms only. The state comes from one `IntersectionObserver` on a sentinel just below the announcement bar: no scroll listeners and no layout reads.
- **Consequences:** zero layout shift (asserted in e2e), no flicker, no per-frame work. The announcement bar scrolls away naturally.

## ADR-032 Mega menus use the disclosure navigation pattern (Accepted, Phase 02)

- **Decision:** each category with a menu is a `<button aria-expanded aria-controls>` followed in DOM order by its panel inside a labelled `<nav>`. There are no `menu`/`menuitem` roles (application-menu semantics would change screen-reader and keyboard expectations). The category landing link is the first link in the panel ("All Rings").
- **Behaviour:** hover opens with intent delays (fine pointers only); click, Enter, Space and ArrowDown also open. Escape closes and returns focus. So do an outside click, focus leaving the navigation and following a link. Only one menu is open at a time. Panels are absolutely positioned under the category row, so the page never moves.

## ADR-033 Honest preview destinations for not-yet-built pages (Accepted, Phase 02)

- **Decision:** every navigation, search and utility link resolves to `PreviewPage`, which names the destination and says it is not available yet. This covers `/shop/*`, `/collections/*`, `/products/*`, `/new-arrivals`, `/gifting`, `/account`, `/wishlist` and `/bag`. There is no fake sign-in, wishlist or bag, and no control does nothing. A unit test checks that every configured destination resolves to a real route.
- **Consequences:** later phases replace these routes one by one; the navigation config does not change.

## ADR-034 Original illustrative artwork in menus until photography exists (Accepted, Phase 02)

- **Context:** the brief asks for licensed editorial jewellery photography. None is available, and downloading stock imagery needs approval and a licence.
- **Decision:** six original SVG compositions in `src/assets/editorial/` (ivory ground, soft light, gold and stone forms), clearly commented as illustrative. No external URLs and no random photography. Swapping in photography is a config change: `config/navigation.js` image imports.
- **Status:** photography is a pending business input.

## ADR-035 Hero motion uses CSS keyframes and the existing primitives, no animation library (Accepted, Phase 03)

- **Context:** the hero needs a short timed sequence (introduction, masked headline lines, staggered copy), a video lifecycle and gentle scroll depth.
- **Decision:** CSS keyframes in one stylesheet, using motion tokens and `opacity`/`transform` only. React holds just the mode (`intro`/`enter`/`none`) and completion, which comes from `animationend`. Depth reuses `EditorialParallax`. Playback reuses the Phase 01 video logic, extracted into `useVideoPlayback` and shared with `VideoSurface`. Motion for React and GSAP were evaluated and not needed: every requirement maps to existing primitives or CSS.
- **Consequences:** no new dependency. Client JS grows by 9.9 KB raw (3.4 KB gzip). No per-frame JavaScript except the existing parallax, and that only while the hero is in view.

## ADR-036 A brief first-visit brand introduction scoped to the hero (Accepted, Phase 03)

- **Decision:** on the first homepage visit of a session (`sessionStorage` flag), an ivory veil with the wordmark and a champagne rule covers the hero only, for about 1.25s, then reveals it.
- **Behaviour:**
  - It never covers the header, never blocks input (`pointer-events: none`) and is hidden from assistive technology.
  - It is not a loading screen and waits for nothing.
  - It is skipped under reduced motion and does not replay on internal navigation or reload.
  - A 4s fallback timer guarantees completion if animation events never arrive.
- **Alternative considered:** a full-page loader, rejected because it would block the header and repeat brand content.

## ADR-037 Poster-first hero media and a development-only test-media switch (Accepted, Phase 03)

- **Context:** no licensed campaign footage exists. Paid generation or licensing needs approval.
- **Decision:**
  - `heroCampaign.media.video` is `null`. The hero ships its complete poster state, which is original illustrative artwork in WebP: desktop 1920×1080 at 13 KB, portrait 720×1280 at 8 KB.
  - Posters are chosen by `<picture>` with the composition query, so exactly one downloads. They render at once with reserved dimensions.
  - With no video there is no control, because a control that does nothing would be dishonest.
  - Real playback is verified with SYNTHETIC clips kept in `tests/fixtures/media`. They are served by Playwright's route handler through `?hero-media=test`, behind `import.meta.env.DEV`, which is stripped from production builds (verified).
- **Swap-in:** add `video: { desktop: { mp4, webm }, mobile: { mp4, webm } }` imports or CDN URLs for real files. No component changes are needed.

## ADR-038 Homepage hero height follows the remaining viewport (Accepted, Phase 03)

- **Decision:**
  - StorefrontLayout exposes `--site-header-height` (60/72/140px), mirroring SiteHeader, next to `--announcement-height`.
  - The hero uses `max(34rem, 100svh − both)`, with a 28rem minimum on portrait phones so a 320×568 screen shows the whole composition, CTA included.
  - Landscape phones keep 34rem and scroll.
- **Test consequence:** with only the hero on the page, nothing scrolls. Scroll-dependent tests (sticky header, video off-screen) add a test-only spacer (`addScrollRoom`) until Phase 04 sections exist.

## ADR-039 GSAP for the opening experience only, lazy-loaded (Proposed — owner review pending, enhancement after Phase 07)

- **Context:** the owner supplied a reference opening animation (rolling digit counter, progress bar, seven clip-path image reveals, 1.3× expansion, per-character wordmark rise) and asked for that exact animation, built with GSAP from npm. ADR-035 had excluded animation libraries for the hero; this is a separately requested feature with a long, overlapping, multi-target timeline that GSAP expresses directly.
- **Decision:**
  - `gsap@3.14.1` (the reference's version, exact pin) is a `client` dependency, used **only** by `components/intro/` (the opening overlay). Everything else keeps CSS motion (ADR-035 stands for the rest of the site).
  - The overlay and GSAP are a lazy chunk (`OpeningOverlay`), requested only when the opening actually plays (first homepage load of a session, motion allowed). The main bundle holds only the decision, the provider and a static ivory cover matching the overlay's first frame.
  - One `gsap.timeline` built inside `gsap.context()` scoped to the overlay, targets by ref only (no global selectors), positioned by a per-stage spec in `config/openingExperience.js`. **Amended (motion refinement):** the original `production` preset (the reference at a uniform `timeScale` ≈2.96, ≈4.6s) was replaced by a hand-paced `cinematic` preset (≈10.3s to the exit) in which every stage's durations, overlaps and staggers are tuned individually at 1×; the `reference` preset (script.js verbatim) remains for comparison (`?intro=reference`, DEV).
  - Rendering: the bar's width push is reproduced with transforms (bar `scaleX` from the right, readout `x`), the counter mask is an overflow clip, `will-change` is temporary, covered photographs stop painting.
  - Licence: GSAP "Standard no-charge licence" (gsap.com/standard-license), suitable for this commercial site; no Club plugins are used.
- **Supersedes in part ADR-036:** when the opening plays, it is the session's brand introduction, so the hero's own first-visit veil does not run. The veil remains for sessions whose opening is not eligible (e.g. landing on another page first) and is unchanged otherwise.
- **Consequences:** main JS +6.25 KB raw (+2.39 KB gzip; includes the timing presets); lazy chunk 77.26 KB (30.26 KB gzip) + 3.79 KB CSS, first-visit homepage only. No new library beyond GSAP.

## ADR-040 The opening ends with the official logo blossoming (Accepted — approved by the owner)

- **Context:** the owner asked for the final brand reveal (wordmark over a photograph) to become a closed golden lotus bud that opens into the official AYRISH JEWELS logo on plain ivory, with the supplied PNG as the only source of truth.
- **Decision:**
  - `components/LogoBlossom` draws the lotus with WebGL2. Each petal is two strokes measured from the supplied PNG (`scripts/logo-blossom/extract.py` generates `lotusGeometry.js` and the lossless cutout) and is bent, narrowed and shortened from its fixed root to form the bud. Fully open, the points are the measured edges of the logo; the drawing then crossfades to the artwork itself.
  - AYRISH, JEWELS and the lines are windows onto that same cutout, never fonts or redrawn vectors.
  - All durations, eases, staggers and bud shapes live in `config/logoBlossom.js`. The blossom is one GSAP timeline nested in the opening's.
  - Without WebGL2 the lotus artwork is unveiled from its root. With reduced motion the finished logo fades in and out (previously the opening was bypassed).
- **Amends ADR-039:** stage E is replaced and the exit is a 0.95s slide; stages A–D are unchanged. No new dependency.
- **Consequences:** the `OpeningOverlay` chunk is 104.7 KB (41.5 KB gzip) and the logo cutout 181 KB, loaded only when the opening plays. The slot 07 photographs are no longer loaded by the storefront.
