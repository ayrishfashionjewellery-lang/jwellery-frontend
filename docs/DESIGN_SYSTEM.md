# Design System

Status legend: **APPROVED** = signed off, change only with approval · **PROVISIONAL** = foundation value, refined in Phase 01 · **PROPOSED** = awaiting approval.

Source of truth: `frontend/shared/styles/tokens.css` (values) and `frontend/shared/constants/brand.js` (palette metadata). A unit test fails if the two drift apart.

## 1. Colour palette (APPROVED)

| Colour         | HEX       | Token               | Usage                                     |
| -------------- | --------- | ------------------- | ----------------------------------------- |
| Warm Ivory     | `#FAF8F3` | `--color-ivory`     | Primary storefront background             |
| Soft Sand      | `#E9DFD0` | `--color-sand`      | Secondary backgrounds and subtle surfaces |
| Champagne Gold | `#B69B69` | `--color-champagne` | Premium accents and decorative details    |
| Deep Charcoal  | `#302A24` | `--color-charcoal`  | Primary text and strong actions           |
| Pure White     | `#FFFFFF` | `--color-white`     | Supporting surfaces                       |

Semantic roles (APPROVED mapping): `--color-background` → ivory, `--color-background-secondary` → sand, `--color-surface` → white, `--color-text-primary` → charcoal, `--color-accent` → champagne.

Components must use semantic or palette tokens. **Never hard-code a colour inside a component.**

### Measured contrast of the approved palette (WCAG 2.x)

| Foreground          | on Ivory    | on Sand     | on White    |
| ------------------- | ----------- | ----------- | ----------- |
| Charcoal `#302A24`  | 13.35 ✅    | 10.75 ✅    | 14.17 ✅    |
| Champagne `#B69B69` | **2.51 ❌** | **2.02 ❌** | **2.66 ❌** |

Ivory on charcoal is 13.35 ✅. Champagne on charcoal is 5.32 ✅.

### Permanent colour rules (APPROVED)

1. The five brand values above are fixed. They are never altered, tinted in place or replaced without explicit approval. A unit test and a Playwright test fail if they change.
2. **Champagne gold is never used for text on light backgrounds** (ivory, sand, white), because it measures 2.0–2.7:1 and fails even the 3:1 large-text threshold. On light surfaces it is decorative only: rules, ornaments, illustration and hover underlines paired with another cue. It must not be used for meaningful icons, focus rings or form borders. Champagne text is permitted on charcoal (5.32:1).
3. Components use tokens only. Hard-coded colours in components are not allowed.

### Semantic colours (APPROVED 2026-12-10)

Approved at the Phase 00 review (2026-12-10). Ratios were computed with the WCAG 2.x relative-luminance formula. AA requires ≥ 4.5:1 for body text.

**Usage rule (APPROVED):** these colours are used **exclusively for functional UI states** (success, error, warning and information messages, validation, status indicators) **and supporting text** (secondary text). They are not brand colours. They never replace, tint or modify the approved brand palette, and they are not used for decoration, backgrounds of brand surfaces, editorial accents or promotional styling.

| Role           | Token                    | Value                                   | on Ivory `#FAF8F3`    | on Sand `#E9DFD0`     | on White `#FFFFFF`    |
| -------------- | ------------------------ | --------------------------------------- | --------------------- | --------------------- | --------------------- |
| Success        | `--color-success`        | `#2F6B3F`                               | 6.00 ✅               | 4.83 ✅               | 6.37 ✅               |
| Error          | `--color-error`          | `#9B2C2C`                               | 7.09 ✅               | 5.71 ✅               | 7.53 ✅               |
| Warning        | `--color-warning`        | `#7A5200`                               | 6.52 ✅               | 5.25 ✅               | 6.92 ✅               |
| Information    | `--color-info`           | `#2C5577`                               | 7.40 ✅               | 5.96 ✅               | 7.86 ✅               |
| Secondary text | `--color-text-secondary` | `rgb(48 42 36 / 78%)` (charcoal at 78%) | 6.73 ✅ (≈ `#5C5752`) | 5.83 ✅ (≈ `#59524A`) | 6.92 ✅ (≈ `#5E5954`) |

Notes:

- Success on sand (4.83) passes AA with the least margin. Prefer ivory or white surfaces behind status messages.
- Status colours must always be paired with text or an icon label. Colour alone never conveys state.
- Functional tokens (inverse text, champagne text, control and subtle borders, strong border, focus ring) were **APPROVED at Phase 01 closure**: see §3 and ADR-025.

## 2. Typography (APPROVED)

| Role    | Family        | Weights       | Used for (permanent rule)                                                                               |
| ------- | ------------- | ------------- | ------------------------------------------------------------------------------------------------------- |
| Display | **Marcellus** | 400 only      | Editorial typography, headings, wordmark, collection names, product names                               |
| Body    | **Inter**     | 400, 500, 600 | **Prices, currency symbols and all financial values**, body text, navigation, buttons, forms and labels |

Permanent rules:

1. **Marcellus Regular (400) only. No synthetic bold.** Headings set `font-synthesis: none`, and no rule may set a weight above 400 on Marcellus text. If more emphasis is needed, use size, spacing or case instead.
2. **Inter for every price, currency symbol and financial value**, including when it sits next to a Marcellus product name. Marcellus has **no ₹ glyph** (verified in the font's cmap), so ₹ in Marcellus would fall back to Georgia or the system serif. Inter includes ₹ in its latin-ext subset.
3. No substitute serif (Playfair, Cormorant, Cinzel, etc.).
4. Fonts are self-hosted WOFF2 (Fontsource 5.3.1 latin + latin-ext subsets) in `frontend/shared/fonts/`, with SIL OFL 1.1 licences and `font-display: swap`. There are no external font requests.

Verified in Playwright: Marcellus 400 and Inter 400/500/600 reach `loaded`, headings compute to Marcellus, and the Inter latin-ext face loads when ₹ is on the page.

### Type scale (Phase 01, PROVISIONAL until Phase 01 approval)

Fluid sizes interpolate between 320px and 1440px viewports. Every clamp has a `rem` component, so text follows browser zoom and font-size settings.

| Token / utility class                               | Value                                        | Range   |
| --------------------------------------------------- | -------------------------------------------- | ------- |
| `--font-size-display-xl` / `.text-display-xl`       | `clamp(3rem, 1.6rem + 5vw, 5.5rem)`          | 48–88px |
| `--font-size-display` / `.text-display`             | `clamp(2.75rem, 1.65rem + 3.9vw, 4.5rem)`    | 44–72px |
| `--font-size-h1` / `.text-h1`                       | `clamp(2.5rem, 1.6rem + 3.2vw, 4rem)`        | 40–64px |
| `--font-size-h2` / `.text-h2`                       | `clamp(2rem, 1.45rem + 1.95vw, 3rem)`        | 32–48px |
| `--font-size-h3` / `.text-h3`                       | `clamp(1.5rem, 1.22rem + 1vw, 2rem)`         | 24–32px |
| `--font-size-h4` / `.text-h4`                       | `clamp(1.25rem, 1.15rem + 0.35vw, 1.5rem)`   | 20–24px |
| `--font-size-product-title` / `.text-product-title` | `clamp(1.125rem, 1.04rem + 0.3vw, 1.375rem)` | 18–22px |
| `--font-size-body-lg` / `.text-body-lg`             | `1.125rem`                                   | 18px    |
| `--font-size-body` / `.text-body`                   | `1rem`                                       | 16px    |
| `--font-size-small` / `.text-small`                 | `0.875rem`                                   | 14px    |
| `--font-size-caption` / `.text-caption`             | `0.75rem`                                    | 12px    |
| `--font-size-eyebrow` / `.text-eyebrow`             | `0.6875rem`, uppercase, 0.16em               | 11px    |

- **Line heights:** display 1.04, tight 1.1, heading 1.18, snug 1.4, body 1.65.
- **Tracking:** display −0.015em, heading −0.01em, label 0.04em, eyebrow 0.16em. Uppercase is reserved for eyebrows.
- **Measure:** `--measure` 62ch (narrow 34ch, wide 75ch). `.prose` sets paragraph spacing (1em) and heading spacing.
- **Prices:** `formatPrice(paise)` in `client/src/utils/formatPrice.js` gives `Intl.NumberFormat('en-IN', INR)` output (₹1,85,000) in Inter with tabular lining figures. Amounts are integer paise.
- **Still open:** fallback metric overrides (`size-adjust`) to reduce font-swap layout shift.

## 3. Foundation tokens (Phase 01, PROVISIONAL until Phase 01 approval)

All tokens are in `frontend/shared/styles/tokens.css`.

| Group              | Tokens                                                                                                                                                                                                                                        |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spacing (4px base) | `--space-0,1,2,3,4,5,6,8,10,12,16,20,24,30,40` = 0–160px (the token number × 4px)                                                                                                                                                             |
| Layout             | containers narrow 45rem, default 80rem, wide 90rem. `--container-gutter` steps 16 → 20 (390px) → 32 (768px) → 48–64px (1280px+). `--section-space` 48–120px, `--section-space-compact`, `--grid-gap`, `--grid-gap-row`, `--touch-target` 44px |
| Borders            | `--border-width-hairline` 1px, `--border-width-thick` 2px. Focus: `--focus-ring-width` 2px, `--focus-ring-offset` 3px                                                                                                                         |
| Radii              | `--radius-none` 0, `--radius-sm` 2px, `--radius-md` 4px, `--radius-lg` 8px, `--radius-full` 999px. Controls and media are square; `full` is for circular controls only                                                                        |
| Elevation          | One shadow, `--shadow-overlay`, for modals, drawers, popovers and toasts                                                                                                                                                                      |
| Z-index            | base 0, raised 10, dropdown 100, sticky 200, overlay 300, modal 400, toast 500, tooltip 600                                                                                                                                                   |
| Functional fills   | `--color-backdrop` (charcoal 42%), `--color-skeleton` (charcoal 7%)                                                                                                                                                                           |

Renamed in Phase 01: `--radius-xs` became `--radius-sm` (2px), the old `--radius-sm` (4px) became `--radius-md`, and `--duration-fast/base/slow` were replaced by the motion scale in §8.

### Functional colour tokens (APPROVED at Phase 01 closure, 2026-12-10)

Measured WCAG contrast (ivory / sand / white):

| Token                    | Approved value  | Contrast                            | Use                                                  |
| ------------------------ | --------------- | ----------------------------------- | ---------------------------------------------------- |
| `--color-text-inverse`   | Ivory `#FAF8F3` | 13.35:1 on charcoal                 | Text on charcoal (primary buttons, toasts, tooltips) |
| `--color-champagne-text` | `#74603D`       | 5.68 / 4.57 / 6.03                  | Champagne-toned text where a gold hue is needed (AA) |
| `--color-border-control` | Charcoal 55%    | 3.36 / 3.16 / 3.43 (non-text ≥ 3:1) | Input, checkbox and quantity boundaries              |
| `--color-border-subtle`  | Charcoal 14%    | 1.30 / 1.28 / 1.31                  | Decorative dividers only, never a control boundary   |
| `--color-border-strong`  | Charcoal        | 13.35 / 10.75 / 14.17               | Emphasis rules                                       |
| `--color-focus-ring`     | Charcoal        | 13.35 / 10.75 / 14.17               | Focus indicator (2px, 3px offset)                    |

Champagne `#B69B69` stays decorative: 2.51:1 on ivory (not text-safe). It reaches 5.32:1 on charcoal.

Rules: use each functional token only for the role in the table. `--color-champagne-text` is the only champagne-toned text colour on light surfaces, and it is never the sole indicator of a state. `--color-border-subtle` is never a control boundary. `--color-backdrop` and `--color-skeleton` are functional overlay and loading surfaces, not text or border colours.

### Typography direction specimen

`/design-system` → Typography opens with a specimen (`data-testid="type-specimen"`): the SIGMA wordmark (Marcellus 400, uppercase, 0.32em tracking: the only uppercase Marcellus use), a display headline, a section heading, a product name, Inter body text and an INR price (Inter, tabular lining numerals). An e2e test checks the computed family of each element and that `document.fonts.check()` confirms the real Marcellus 400 and Inter 400/500/600 faces (including `₹`) are loaded.

## 4. CSS architecture (APPROVED: pure CSS + CSS Modules + custom-property tokens)

```text
frontend/shared/styles/   tokens.css · fonts.css · reset.css · accessibility.css
<app>/src/styles/         index.css (entry) · base.css · typography.css · layout.css (client)
<Component>/              Component.module.css colocated with Component.jsx
```

Import order in `index.css`: fonts → tokens → reset → base → typography → layout → accessibility. Coding rules are in DEVELOPMENT_GUIDELINES.md §4.

## 5. Design principles (APPROVED direction)

Contemporary quiet luxury: an editorial feel, large Marcellus headings, generous whitespace, warm neutral backgrounds, photography-led layouts, restrained champagne, hairline borders, minimal rounding (≤ 4px), clear hierarchy, refined and restrained motion, and strict alignment to the grid.

**Avoid:** template-looking e-commerce, SaaS dashboard aesthetics in the storefront, gradients, heavy shadows, glassmorphism, pill-shaped cards, decoration that serves no purpose, aggressive promotional styling and excessive animation.

## 6. Accessibility requirements

- Target WCAG 2.2 AA.
- Text contrast ≥ 4.5:1 (≥ 3:1 for large text). UI components and focus indicators ≥ 3:1.
- Visible `:focus-visible` ring on every interactive element (2px charcoal, 3px offset). Never remove outlines without a replacement.
- The skip link is the first focusable element. The main landmark has `id="main-content"`.
- Respect `prefers-reduced-motion` and the in-app override `html[data-motion='reduced']`: duration tokens drop to 0, the global rule shortens remaining animations, parallax switches off and video never autoplays.
- Semantic HTML first: landmarks, headings in order, real buttons and links. ARIA only where HTML falls short.
- Touch targets ≥ 44×44px on touch devices (`--touch-target`; icon buttons and option chips enforce it).
- Never convey state with colour alone (for example, status text says "Available" or "Unavailable").

## 7. Storefront header and navigation (Phase 02, READY_FOR_REVIEW)

Classic Luxury: a solid Warm Ivory header with a centred wordmark. It is never transparent over the hero. The client `/` is now the storefront; the Phase 00 foundation screen is removed from it (admin keeps its own foundation screen until its phase).

**Structure.** The announcement bar scrolls away; the header below it is sticky.

| Part             | Desktop (≥1024px)                                                     | Mobile / tablet                                             |
| ---------------- | --------------------------------------------------------------------- | ----------------------------------------------------------- |
| Announcement bar | Charcoal, ivory Inter 12px, 32px tall, centred, arrow nudges on hover | 30px                                                        |
| Brand row        | 92px: Search (icon + label) · wordmark · Account, Wishlist, Bag       | 60px (72px tablet): Menu, Search · wordmark · Wishlist, Bag |
| Category row     | 48px, centred, Inter 500 13px with 0.06em tracking                    | not shown: categories live in the drawer                    |

- **Wordmark** (`BrandWordmark`): Marcellus 400, `font-synthesis: none`. Desktop 40–46px with 0.3em tracking; mobile 24–30px with 0.24em; drawer 22px. The trailing tracking is cancelled with a negative end margin, so the letters sit on the optical centre. Three equal-sided grid columns keep it centred whatever the side groups contain (verified to ±2px at every width). The name comes from `config/brand.js` (temporary "SIGMA").
- **Icons**: Lucide at 20px (menu 22px), stroke 1.25. No discs, borders or badges. Hover draws a 1px underline; counts appear only when a real count exists. Every icon control is ≥44×44px.
- **Category row**: hairline underline that grows from the centre on hover and stays for the open or current category. No chevrons and no uppercase.
- **Mega menu**: one full-width panel under the category row, in four columns:
  - category heading (Marcellus) and one-line intro;
  - "Shop by style" links;
  - "Discover" links;
  - two editorial features (4:5 image, eyebrow, Marcellus title, "Discover →").
  - A 45% backdrop dims the page beneath it.
- **Sticky compaction**: the header sticks at `top: -28px` on desktop, so the top of the brand row slides under the viewport edge. The wordmark (scaled to 0.72) and the utility groups move 14px into the visible part with transforms. Header height never changes, so there is no layout shift and no threshold flicker. Mobile sticks at `top: 0` and does not compact.
- **Search**: a top sheet on the shared overlay. It contains a large Inter field with a 2px underline focus indicator, a Clear action, suggested searches (Marcellus), popular categories, sample pieces, results with underlined matches, an empty state and a note that the results are illustrative.
- **Drawer**: start side, min(26rem, 88vw). Its contents:
  - small wordmark and Close control;
  - Marcellus 24px categories, which expand in place (a plus icon rotates to ×; grid-rows animation);
  - Inter sub-links;
  - Account, Wishlist and Bag;
  - one featured collection.

**Motion** (tokens only; everything is zeroed under reduced motion):

| Interaction   | Motion                                                                                                                                                                                                                      |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mega menu     | Opacity 250ms plus an 8px drop at 350ms (enter easing); closes faster (180/250ms, exit easing). Links stagger at 32ms each, capped at 400ms. Images reveal by `clip-path` (700ms, editorial easing) with a 1.06 → 1 settle. |
| Hover intent  | Opens after 140ms. Closes 240ms after the pointer leaves the row or panel. Switching categories while open is immediate. A click within 600ms of a hover-open keeps the menu open.                                          |
| Drawer        | Shared 450ms slide. Items stagger at 40ms (capped at 500ms); sub-groups expand over 350ms.                                                                                                                                  |
| Search        | Opacity plus a 24px drop over 450ms.                                                                                                                                                                                        |
| Announcements | Two or more rotate every 6s with a crossfade, pause on hover or focus, and have a Pause control. They never auto-rotate under reduced motion. One announcement is static.                                                   |

**Imagery**: `src/assets/editorial/*.svg` is original illustrative artwork (warm ivory, soft light, gold and stone forms). It is **not** photography. Licensed or commissioned photography is pending (see PHASE_TRACKER). Images are rendered only when a panel opens, have reserved 4:5 dimensions and use `loading="lazy"`.

## 7a. Homepage cinematic hero (Phase 03, READY_FOR_REVIEW — final footage pending)

**Composition.** The hero starts directly under the sticky header and fills the rest of the first viewport: `100svh` minus `--announcement-height` and `--site-header-height` (both set on StorefrontLayout). The minimum is 34rem, or 28rem on portrait phones. `svh` is used so the hero does not jump when the mobile URL bar resizes.

|            | Desktop and landscape (≥768px landscape, ≥1024px)                                                    | Portrait (<768px, or portrait tablets <1024px)                                         |
| ---------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Media      | 16:9 poster or video, full-bleed; focal point 72% 55% keeps the jewellery right of centre            | Portrait poster or video; focal point 50% 35% keeps the jewellery in the upper half    |
| Copy       | Left-aligned in the header's 90rem container, vertically centred, max 38rem                          | Centred on the calm lower band, safe-area aware                                        |
| Headline   | Marcellus 400, `clamp(3.5rem, 1.2rem + 4.2vw, 6rem)`: about 62px at 1024, 79px at 1440, 96px at 1920 | `clamp(2.375rem, 1.5rem + 5vw, 4rem)`: about 40px at 320, 44px at 390, 62px on tablets |
| Legibility | Ivory wash from the left, fading out by 60% (`media.scrim`, default 0.35)                            | Ivory wash rising from the bottom, fading out by 48%                                   |
| Control    | Play/pause at the bottom right, on the container edge                                                | Top right of the hero, clear of the copy                                               |

- **Type.** Eyebrow: Inter 500 at 11px, uppercase, 0.28em tracking, secondary text colour. Supporting line: Inter 400, 15–17px, line-height 1.65. CTA: the existing primary `Button` (rectangular, charcoal) at size `lg`, 52px tall, with an arrow that moves 4px on hover or focus.
- **No card, frame, border or heavy overlay.** The copy sits directly on the photograph's negative space, with only the measured wash (contrast below).
- **Content** comes from `config/heroCampaign.js`: eyebrow, headline lines (authored line breaks), supporting line, CTA label and route, media, focal points, wash strength, and the introduction on/off switch.

**Entrance choreography.** CSS keyframes in `hero.module.css`, with offsets measured from `--t0` (0, or 850ms after the brand introduction). Only `opacity` and `transform` animate.

| Element                                                | Timing                | Motion                                                                                                                                                                                                                                    |
| ------------------------------------------------------ | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Brand introduction (first homepage visit in a session) | 0–1250ms              | An ivory veil over the hero only (the header stays usable), the Marcellus wordmark tightening from 0.5em to 0.32em tracking, and a 4rem champagne rule drawn from the centre. The veil fades from 800ms and is then removed from the DOM. |
| Media                                                  | 0 → 1600ms            | Opacity in, scale 1.06 → 1                                                                                                                                                                                                                |
| Eyebrow                                                | 250 → 950ms           | Opacity, 12px rise                                                                                                                                                                                                                        |
| Headline                                               | 350/470 → 1350/1470ms | Each authored line slides up inside a clipping mask                                                                                                                                                                                       |
| Supporting line                                        | 650 → 1350ms          | Opacity, rise                                                                                                                                                                                                                             |
| CTA                                                    | 800 → 1500ms          | Opacity, rise; reports entrance completion                                                                                                                                                                                                |
| Video control                                          | 900 → 1600ms          | Fade                                                                                                                                                                                                                                      |
| Scroll (desktop)                                       | —                     | The existing `EditorialParallax` at strength 24: media only, no pinning or scroll capture                                                                                                                                                 |

- **Easing:** `--ease-editorial`; the veil uses `--ease-exit`.
- **Interaction during the entrance:** the content stays interactive throughout. Nothing waits for the video.
- **Reduced motion:** `data-entrance="none"`. Everything is in its final state, there is no introduction, the video does not autoplay, and the parallax is off.

**Measured contrast** (pixels behind the copy, copy hidden, in Playwright):

| Element         | Minimum required | Result |
| --------------- | ---------------- | ------ |
| Headline        | ≥ 3:1            | Passes |
| Eyebrow         | ≥ 4.5:1          | Passes |
| Supporting line | ≥ 4.5:1          | Passes |

This holds on both posters and on synthetic video frames at 1.5s and 6s. **Re-run against the real footage when it arrives.**

## 7b. Opening experience (enhancement, READY_FOR_REVIEW — owner review pending)

The owner's supplied reference opening animation, integrated as a temporary full-screen overlay
on the **first homepage load of a session**. It is choreography, not a loader: the counter does
not measure loading and nothing waits on it beyond a bounded image decode (≤ 1.2s).

| Stage | Reference (s, 1×)                                                                          | Design-system translation                                                     |
| ----- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| A     | Rolling digit columns: 3rd 5s @1, 2nd 6s @1, 1st 2s @5, `power2.inOut` → "100%"            | Inter, Deep Charcoal; row height measured, fluid size `clamp(3.5rem…6.25rem)` |
| B     | Bar → 30% (2s @7, `power4.inOut`), → 100% + fade (2s @8.5, `power3.out`), preloader hidden | Champagne Gold `#B69B69`, 4px (3px ≤ 900px); preloader 200% wide as reference |
| C     | 7 images, clip-path right → left, 1s each, stagger 0.25, @9, `power4.inOut`                | Project photography (config slots, see `src/assets/intro/README.md`)          |
| D     | Composition scales 1 → 1.3 (3s @9, `power3.inOut`)                                         | Overlay stage only; the site never scales                                     |
| E     | Heading characters rise through a clipped line (1s, stagger 0.1 @11, `power3.out`)         | Golden lotus blossoms into the official logo on plain Warm Ivory (ADR-040)    |
| F     | Reference nav drops from y −150 @11                                                        | The frame slides off to the left; the **real** header enters from above       |

- **Background** Warm Ivory `#FAF8F3`; the reference's yellow, Montserrat and PP Neue World are not used.
- **Label** "Welcome" (not "Loading": the counter is not progress).
- **Presets** (`config/openingExperience.js`, one place, per stage — never a uniform
  `timeScale`): `cinematic` (default, ≈11.85s to the exit, site fully revealed ≈12.8s) and
  `reference` (script.js verbatim, ≈13.6s). DEV: `?intro=reference`, `?intro=replay`.

  | Stage (cinematic) | Timing                                                                              |
  | ----------------- | ----------------------------------------------------------------------------------- |
  | A counter         | 0.15–4.15s: units 3.4s, tens 4.0s, hundreds 1.0s (power2.inOut); 0.25s beat at 100% |
  | B bar             | → 30% 4.4–5.35s, → 100% 5.35–6.6s (power3.inOut, no speed jump); fade 5.9–6.7s      |
  | C photographs     | from 5.85s: 1.1s each, 0.32s apart (power4.inOut), 3.0s in all                      |
  | D zoom            | 5.85–9.85s, 1 → 1.3 (power3.inOut)                                                  |
  | E blossom         | 8.75s: bud, petals open, lotus rises; AYRISH +1.8s, JEWELS and lines +2.12s         |
  | F exit / handover | 11.85s: frame slides left 0.95s (power3.inOut); header +0.25s, 0.7s; hero at −0.3s  |

- **Rendering:** the bar scales from the right edge (`scaleX`) while the readout slides left by
  the same distance — the reference's width-driven push, without per-frame layout. The counter's
  rectangular mask is an overflow clip. `will-change` is applied only while a layer moves; a
  photograph fully covered by the next stops being painted. Start waits (≤1.2s) for image decode
  and web fonts.
- **Handover:** the ivory frame, logo and skip button leave to the left as one, uncovering the
  hero already in place beneath. Carousel autoplay, slide progress and the video are held until then.
- **Skip:** "Skip intro" (Inter, top right, focused on open) and Escape stop at once.
- **Reduced motion:** the finished logo only: fades in 0.45s, rests 0.9s, fades out 0.45s.
- **Photography:** six slots (01–06), swapped by dropping files into `src/assets/intro/` (no code
  change). Current slots are TEMPORARY existing homepage photography.

## 8. Motion system (Phase 01)

Native CSS transitions plus IntersectionObserver; no animation library (ADR-023). Only `transform`, `opacity` and `clip-path` are animated.

| Duration token         | ms   | Use                         | Easing token       | Curve                  | Use                  |
| ---------------------- | ---- | --------------------------- | ------------------ | ---------------------- | -------------------- |
| `--duration-instant`   | 100  | state flips                 | `--ease-standard`  | `(0.25, 0.1, 0.25, 1)` | colour, opacity      |
| `--duration-micro`     | 180  | focus, toggles              | `--ease-editorial` | `(0.22, 1, 0.36, 1)`   | reveals, long settle |
| `--duration-hover`     | 250  | hover colour, underline     | `--ease-enter`     | `(0.16, 1, 0.3, 1)`    | arriving elements    |
| `--duration-standard`  | 350  | accordion, toast, presence  | `--ease-exit`      | `(0.4, 0, 1, 1)`       | leaving elements     |
| `--duration-overlay`   | 450  | modal, drawer, backdrop     |                    |                        |                      |
| `--duration-editorial` | 700  | text and fade reveals       |                    |                        |                      |
| `--duration-cinematic` | 1000 | image reveals, hero moments |                    |                        |                      |

Stagger: `--stagger-step` 80ms, capped by `--stagger-max` 640ms. `--reveal-distance` 20px. Under reduced motion all durations, the stagger and the distance are 0.

Primitives in `client/src/components/motion`:

- `MotionProvider` / `useReducedMotion` combine the system setting with an in-app override. The override can only reduce motion, never force it on.
- `useInView` observes once and disconnects after the first intersection.
- `RevealText` reveals authored lines through a clip; the text stays whole for assistive technology.
- `RevealImage` uses a directional `clip-path` mask with a settle-in scale, at a fixed aspect ratio.
- `FadeIn` and `StaggerGroup` handle opacity/rise entrances.
- `EditorialParallax` scrolls on rAF, listens only while in view, and is off below 768px and under reduced motion.
- `AnimatedPresence` / `usePresence` keep an element mounted until its exit `transitionend`.
- `PageTransition` is a demo only: enter-only, never delays navigation, and is not applied to the storefront.

## 9. Components (Phase 01)

All live in `frontend/client/src/components`, use CSS Modules and tokens only, and are documented live at `/design-system`.

| Area     | Components                                                                                                                                                                          |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layout   | Container, Section, Stack, Inline, Grid, EditorialGrid, Divider, AspectRatio                                                                                                        |
| Actions  | Button (primary, secondary, ghost, text, destructive × sm/md/lg; loading, disabled, icons, `type="button"` default), IconButton, Icon (Lucide, stroke 1.25)                         |
| Forms    | FormField, HelperText, ValidationMessage, TextInput, PasswordInput (demo), Textarea, Select, SearchInput, Checkbox, RadioGroup                                                      |
| Commerce | ProductCard, ProductImage, ProductPrice, ProductLabel, ProductQuickView, WishlistButton, QuantitySelector, VariantSelector, SizeSelector, ProductGrid, CategoryCard, CollectionCard |
| Overlays | Modal, Drawer, Dialog, Backdrop, Accordion, Tooltip, Popover                                                                                                                        |
| Feedback | Skeleton, InlineLoader, EmptyState, ErrorState, Alert, Toast (provider + `useToast`), StatusIndicator                                                                               |
| Media    | VideoSurface, VideoFrame                                                                                                                                                            |

Contracts:

- **Overlays** share one layer stack. While a layer is open:
  - focus moves in, is trapped, and returns to the trigger on close;
  - everything else under `<body>` is `inert`, and body scroll is locked (reference-counted);
  - Escape closes the topmost layer only.
  - Dialog is `role="alertdialog"`, focuses Cancel first and ignores backdrop clicks.
- **Product card & Quick View:** the title link is the single navigation tab stop. Displays optional category eyebrow (`RINGS`), Marcellus title, material, tabular Inter price, optional variant note, and labelled wishlist toggle (`aria-pressed`). Secondary worn imagery crossfades (`500ms`) on fine-pointer hover/focus. Quick View (`ProductQuickView`) opens `Modal` with sample pricing, metal/size selectors, and a direct product-details link. Unavailable items state availability in text with no Quick View. On narrow cards (≤ 14rem) labels shift to the lower edge and Quick View is omitted.
- **Storefront newsletter & editorial footer (Phase 08):** `NewsletterSection` sits on Soft Sand (`#E9DFD0`) using `TextInput`, `HelperText`, `ValidationMessage`, and `Button`, validating input cleanly in preview mode without claiming live email delivery. `SiteFooter` wraps all storefront pages via `StorefrontLayout` on Deep Charcoal (`#302A24`) with Warm Ivory (`#FAF8F3`, `13.35:1`) foregrounds/focus rings, four desktop columns switching cleanly to `Accordion` disclosures on `< 768px`, and an oversized masked Marcellus wordmark (`FooterWordmark`) reading `brand.name` from `config/brand.js`.
- **Storefront discovery, filtering, sorting & search (Phase 09):** `ProductListingPage` (`pages/ProductListingPage/`) pairs `CategoryIntroduction`, `SubcategoryNavigation` editorial tabs, and a sticky `ListingToolbar` synced to `StorefrontLayout`'s `--sticky-offset` (`116px` expanded / `80px` compact desktop; `64px` mobile) with collapsible `FilterSidebar`, removable `ActiveFilters` chips, `MobileFilterDrawer` (`Drawer` with draft count + `Show N pieces` / Escape rollback), numeric `SortSelector` (retaining an accessible visually-hidden label at `< 480px`), `ListingProductGrid` reusing approved `ProductCard` (`QuickView`, `WishlistContext` persisted in `localStorage` (`ayra:wishlist:v2`, Phase 11)), `CatalogueEmptyState`, and `LoadMoreProducts` (12 items/page).
- **Product detail page (Phase 10, READY_FOR_REVIEW):** `components/product/` on `product.module.css` (tokens only, hairlines, square corners, no shadows or gradients). Desktop ≥ 1024px: photography 57% / information 43% of the wide container, both columns sticky below `--sticky-offset` (a taller column scrolls first; never an inner scrollbar); the 4:5 photograph's width follows the viewport height so the whole piece is visible; thumbnail rail at the left. Tablet: centred 34rem stage + thumbnail row. Mobile: edge-to-edge swipe stage with a 2px hairline progress and counter. Marcellus `h1` (28→42px), champagne-text eyebrow, Inter price with "Illustrative price". Metal swatches: 36px circles, selected = 2px charcoal outline ring + visible label, unavailable = diagonal strike + struck label. Size/length/finish chips: 44px tall hairline boxes, selected = charcoal fill, unavailable = dashed + struck + disabled. Inline field errors use `--color-error` with an icon. Add to Bag (primary, lg) + Save (secondary, `aria-pressed`, filled heart). Confirmation: hairline surface box, success icon, 300ms rise. Fullscreen viewer: new additive `OverlayLayer` placement `fullscreen` (fade only). Mobile purchase bar: ivory with a hairline top border, price + button, slides 300ms. Related/recent shelves reuse `ProductSectionHeading` (static) and unchanged `ProductCard` (2 columns mobile, 4 from 1024px). See PRODUCT_DETAIL_ARCHITECTURE.md.
- **Shared bag state (Phase 10):** the header bag link shows a real count badge (existing `UtilityLinks counts` style) from `BagContext`; nothing renders while the bag is empty.
- **Toasts** render into always-present polite and assertive live regions. Auto-dismiss (6s) pauses on hover and focus.
- **Mock data & homepage editorials:** `client/src/data/mock/` holds illustrative editorial WebPs across `src/assets/products/`, `src/assets/campaigns/`, `src/assets/collections/`, `src/assets/occasions/`, `src/assets/gifting/`, `src/assets/brand/`, and `src/assets/lifestyle/` (paired cleanly with mega-menu visuals in `src/assets/editorial/`) and invented prices for sample presentation only. Homepage product carousels and features reuse `ProductCard` with shared local wishlist and `ProductQuickView` state (`showCompareAt={false}` on homepage sections). Dormant gifting budget filters stay disabled (`giftBudgetRanges.enabled: false`) until real catalogue inventory ships. Customer Trust (`BrandExperience`) strictly uses neutral information pillars (`Gem`, `Package`, `ShieldCheck`, `Headphones`) without unverified claims or dead policy promises, and `LifestyleGallery` presents editorial brand imagery without fabricated social accounts or user testimonials.

## 10. Editorial video (Phase 01)

`VideoSurface` uses native `<video>` with desktop/mobile source sets (MP4 plus optional WebM) and posters.

- Only one source set is chosen at mount (mobile below 768px), so the other is never downloaded.
- Playback is muted, inline and looping; sound is opt-in. A labelled play/pause control is always present.
- It pauses off-screen and resumes only if the viewer had not paused it.
- If autoplay is refused it stays paused, showing the poster and a play button. A load error shows the poster with an "unavailable" status. Under reduced motion it never autoplays.
- **No footage exists yet.** No video asset was created or downloaded. `/design-system` shows these states as labelled test states (no sources, an undecodable data URL, and simulated loading and paused frames).

## 11. `/design-system` reference route

The route is internal: 27 numbered sections, an index, a motion switch (Full / Reduced), replay controls, state inspection, and usage and accessibility notes.

- It is **not linked** from the storefront and the page is `noindex`.
- It is included only when `import.meta.env.DEV` or `VITE_ENABLE_DESIGN_SYSTEM=true` at build time. Both are static, so a normal production build contains neither the route nor its chunk (verified, see TESTING_STRATEGY.md).
- A review deployment that sets the flag must sit behind access protection.
- **Bag and wishlist (Phase 11):** `components/bag` — `BagLineItem` (compact/page layouts, 4:5 image, Marcellus name, `QuantitySelector` with `itemName`, text actions), `BagSummary` (Soft Sand on the page; pinned in the drawer), `EmptyBag` ("Your Bag Awaits."), `BagDrawer` (`Drawer` end, 30rem / full width below 480px). Wishlist page uses `ProductCard` with a per-card Add to Bag / Select Options action and the "Make It Yours." empty state.
- **Checkout and account (Phase 12):** `components/checkout` — `FormFields` (field definitions → `FormField` + `TextInput`/`Select`, two columns ≥768px), `ErrorSummary` (error-tone hairline box with links to fields), `NotConnectedNotice` (Soft Sand notice with champagne rule for honest pending states). Checkout progress is a restrained numbered list with an underline on the current step.
- **Supporting pages (Phase 13):** `pages/content` layouts — editorial (centred Marcellus display title, imagery), support (reading column ≤46rem + sticky client-care side navigation) and policy (body-face title, draft status box, numbered sections, policies side navigation) so legal pages read differently from editorial ones.
