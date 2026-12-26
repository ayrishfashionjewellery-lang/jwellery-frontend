# Opening experience photography — replacement manifest (for Antigravity)

> **FROZEN — accepted by the owner on 2026-12-10.** The opening animation is final: photography
> configuration, GSAP timeline, black wordmark, responsive image selection, slow-network
> protection, Warm Ivory fallback and hero handover. No redesigns or optimisations without
> explicit owner approval. The one allowed change is dropping a higher-resolution
> `intro-06.webp` in under the same name, which needs no code change.
>
> **Final brand reveal replaced (2026-12-26, approved by the owner)** At the owner's
> request the last stage is now the golden lotus blossom on plain Warm Ivory, ending in the official
> logo (`src/components/LogoBlossom`, `src/config/logoBlossom.js`; see `docs/DECISIONS.md` ADR-040).
> **The opening no longer uses slot 07 photography**: `intro-07*.webp` stay only because the admin
> sign-in page uses `intro-07.webp`. Stages before it are unchanged and remain frozen. Text below
> about slot 07 and the black wordmark records the earlier version.
>
> **Verified baseline (2026-12-10):** 175 unit tests passed (shared 14, client 156, admin 5). 249 browser
> tests passed, 0 failed, 156 intentional skips (capture-only specs and tests for one viewport
> only). Formatting, lint and production builds pass. Both original hero video SHA-256 checksums
> are unchanged (desktop `a6ae6b3e…f1997`, mobile `3b50860e…f1184`). The hero video and its
> Cloudinary configuration are preserved.
>
> **Pre-launch requirements (open):**
>
> 1. Real-device performance testing on physical phones and low-end hardware. All measurements
>    so far are desktop Chrome emulation.
> 2. A higher-resolution desktop slot 06 photograph (≥ 2560 × 1440; the current one is
>    2000 × 1125). Tracked in `docs/PHOTOGRAPHY_BACKLOG.md`.
> 3. Third-party hero video licensing. The hero film (Cloudinary, and the local copies in
>    `assets/videos/`) is Tiffany & Co. campaign footage and must be licensed or replaced.

Drop the final photographs here with exactly these names. Nothing else needs to change: the files
are discovered by `import.meta.glob` in `src/config/openingExperience.js`. Until a file exists, its
slot shows the TEMPORARY fallback listed below (existing homepage photography).

| Order | File (required) | Optional portrait crop | Subject                                                         | Temporary fallback now                    |
| ----- | --------------- | ---------------------- | --------------------------------------------------------------- | ----------------------------------------- |
| 1     | `intro-01.webp` | `intro-01-mobile.webp` | Diamond macro                                                   | `gifting/gifting-temporary-campaign.webp` |
| 2     | `intro-02.webp` | `intro-02-mobile.webp` | Sculptural gold ring                                            | `editorial/rings.webp`                    |
| 3     | `intro-03.webp` | `intro-03-mobile.webp` | Premium earrings                                                | `editorial/earrings.webp`                 |
| 4     | `intro-04.webp` | `intro-04-mobile.webp` | Fine jewellery necklace                                         | `editorial/necklaces.webp`                |
| 5     | `intro-05.webp` | `intro-05-mobile.webp` | Elegant bracelet                                                | `editorial/bracelets.webp`                |
| 6     | `intro-06.webp` | `intro-06-mobile.webp` | Jewellery lifestyle portrait                                    | `lifestyle/lifestyle-earring-edit.webp`   |
| 7     | `intro-07.webp` | `intro-07-mobile.webp` | Signature campaign photograph (backdrop for the black wordmark) | none: plain Warm Ivory surface            |

**Format and size**

- WebP (AVIF also acceptable if the config import is adjusted), sRGB, no text or watermarks.
- Desktop file: **16:9 landscape, 1920 × 1080**. The images fill the viewport inset by 1.25–3rem
  and are then scaled to 1.3×, so keep the subject within the central ~70% of the frame.
- Portrait crop (optional, used below 768px and on portrait tablets): **9:16, 1080 × 1920**.
- Target **60–120 KB per file**, **≤ 1 MB for all seven** (desktop set).
- Image 7 holds the large **black (#000)** wordmark over its centre, then slides off to the left
  as one frame with it. There is no glow or overlay behind the letters: the photograph itself must
  provide a light, calm centre (warm ivory / champagne negative space).

**Focal points** are set per slot in `src/config/openingExperience.js` (`focal.desktop` /
`focal.mobile`, CSS `object-position`). Adjust them there if a final crop needs it.

## Slots 06 and 07 — supplied photography (status 2026-12-10)

Installed from the owner's Gemini-generated campaign images. Desktop and mobile were identified by
content and orientation. Masters were converted to WebP at quality 88 (method 6) at native size:
not resized, sharpened or upscaled. Quality 88 was picked by side-by-side 2× crops of diamonds,
skin and satin (q82 smeared the skin grain; q88–90 matched the PNG; PSNR ≈ 40 dB).

| File                   | Content                                 | Source (as supplied)        | Installed               | Meets 2560×1440 / 1440×2560?     |
| ---------------------- | --------------------------------------- | --------------------------- | ----------------------- | -------------------------------- |
| `intro-06.webp`        | Model, ivory satin dress, gold earrings | 2000 × 1125 WebP, 156 KB \* | 2000 × 1125, 156 KB     | **No: 78% of the minimum width** |
| `intro-06-mobile.webp` | Model, off-shoulder dress, gold collar  | 1530 × 2720 PNG, 7.0 MB     | 1530 × 2720 q88, 317 KB | Yes                              |
| `intro-07.webp`        | Gold & diamond flat-lay on ivory satin  | 2720 × 1530 PNG, 7.9 MB     | 2720 × 1530 q88, 568 KB | Yes                              |
| `intro-07-mobile.webp` | Gold & diamond flat-lay, portrait       | 1530 × 2720 PNG, 8.5 MB     | 1530 × 2720 q88, 716 KB | Yes                              |

\* No full-resolution master of the desktop slot 06 image was found (only a chat attachment,
already WebP-compressed at 2000 × 1125). It is installed byte-for-byte, not re-encoded. **Open
item:** replace it with the original PNG (expected 2720 × 1530) using the same name. At maximum
zoom it is magnified 1.19× on a 1920 × 1080 @1× screen and 1.88× on 1440 × 900 @2×; it is
acceptable but visibly softer than slot 07 on retina desktops.

Measured magnification at maximum zoom (device px per source px; above 1 = browser upscaling):
slot 07 desktop 0.87× at 1920 @1×, 1.38× at 1440 @2×; mobile slots 1.15× at 390 × 844 @3×.

Payload: slots 06+07 add 724 KB (desktop set) or 1,035 KB (mobile set). The full opening is
1.15 MB desktop and 1.70 MB mobile. Photographs are decoded before the sequence starts
(`whenImagesReady`, capped at 1.2 s), so the sequence never waits indefinitely.

The black wordmark reads clearly on both slot 07 photographs throughout the rise and hold, so the
temporary ivory glow (`.wash`) was removed.

### Failure and slow-network behaviour

- **Load failure.** Slots 01–06 fall back to their temporary photograph, then to a tonal panel.
  Slot 07 has no photographic fallback: it goes straight to a plain Warm Ivory (`#FAF8F3`)
  surface (`surface: 'ivory'` in the config), so the black wordmark always has full contrast.
  The character reveal and the leftward exit run unchanged over it. No broken-image icon.
- **Late arrival.** When a slot's reveal begins (the timeline fires `opening:slot-due` while the
  slot is still fully masked), a photograph that has not arrived is replaced by that slot's
  surface for the rest of the run. A photograph arriving later is never swapped in mid-animation.
  A photograph arriving after the start but before its reveal is decoded on arrival, so its first
  frame is never blank. No timing or duration changed.
- **Measured** on the production build, headless Chrome, 150 ms latency, 4× CPU throttling.
  "Surface" means the slot used its surface instead of the photo:

  | Network           | Slot 06                                  | Slot 07                     |
  | ----------------- | ---------------------------------------- | --------------------------- |
  | Mobile, 1.6 Mbps  | arrived 30 ms after its reveal → surface | arrived at 11.6 s → ivory   |
  | Desktop, 1.6 Mbps | arrived at 6.0 s → photo shown           | arrived at 10.3 s → ivory   |
  | Mobile, 0.75 Mbps | surface                                  | ivory (slots 01 and 05 too) |

  No rendered frame exceeded 34 ms between 5.8 s and 12.3 s in any of these runs. Times are on the
  opening timeline, where slot 06 reveals at 7.45 s and slot 07 at 7.77 s. Below about 2 Mbps,
  visitors see the Warm Ivory final frame instead of the slot 07 photograph.

### Regression status (2026-12-10)

- Playwright e2e (all 405 tests, mobile-390 / tablet-768 / desktop-1440): **249 passed, 0 failed,
  156 skipped**. The skips are the 84 screenshot-capture specs, which run only with `CAPTURE=1`,
  plus tests limited to one viewport. Same counts as the previous verified state.
- Unit tests: shared 14, client 156, admin 5. All passed.
- Lint, Prettier and both production builds pass. The hero video SHA-256 checksums are unchanged.
