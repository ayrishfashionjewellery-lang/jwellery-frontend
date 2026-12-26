import { brand } from './brand.js';
import { HERO_PORTRAIT_QUERY } from './heroCampaign.js';
import { BLOSSOM_TIMING } from './logoBlossom.js';
import giftingCampaign from '../assets/gifting/gifting-temporary-campaign.webp';
import bracelets from '../assets/editorial/bracelets.webp';
import earrings from '../assets/editorial/earrings.webp';
import necklaces from '../assets/editorial/necklaces.webp';
import rings from '../assets/editorial/rings.webp';
import lifestylePortrait from '../assets/lifestyle/lifestyle-earring-edit.webp';

/**
 * Opening experience (first homepage visit of a session) — every replaceable value lives here.
 *
 * PHOTOGRAPHY HANDOVER (Antigravity): drop the final files into src/assets/intro/ as
 *   intro-01.webp … intro-06.webp            (required, one per slot, in order)
 *   intro-01-mobile.webp … intro-06-mobile.webp  (optional portrait crops)
 * import.meta.glob picks up only files that exist, so there are never broken imports and no
 * code changes are needed. Until a slot's file exists it shows the TEMPORARY `fallback`: existing
 * project photography already used on the homepage (no new downloads, shared browser cache).
 * See src/assets/intro/README.md for dimensions, sizes and focal points.
 */
const supplied = import.meta.glob('../assets/intro/intro-0[1-6]*.webp', {
  eager: true,
  import: 'default',
});

function suppliedFile(name) {
  return supplied[`../assets/intro/${name}`] ?? null;
}

const SLOTS = [
  {
    id: 'intro-01',
    subject: 'Diamond macro',
    fallback: { desktop: giftingCampaign },
    focal: { desktop: '50% 50%', mobile: '60% 50%' },
  },
  {
    id: 'intro-02',
    subject: 'Sculptural gold ring',
    fallback: { desktop: rings },
    focal: { desktop: '50% 50%', mobile: '50% 50%' },
  },
  {
    id: 'intro-03',
    subject: 'Premium earrings',
    fallback: { desktop: earrings },
    focal: { desktop: '50% 45%', mobile: '50% 45%' },
  },
  {
    id: 'intro-04',
    subject: 'Fine jewellery necklace',
    fallback: { desktop: necklaces },
    focal: { desktop: '50% 50%', mobile: '50% 50%' },
  },
  {
    id: 'intro-05',
    subject: 'Elegant bracelet',
    fallback: { desktop: bracelets },
    focal: { desktop: '50% 50%', mobile: '40% 50%' },
  },
  {
    id: 'intro-06',
    subject: 'Jewellery lifestyle portrait',
    fallback: { desktop: lifestylePortrait },
    focal: { desktop: '50% 30%', mobile: '50% 30%' },
  },
  {
    // Not a photograph: the clean Warm Ivory canvas that sweeps in over the last one and on
    // which the lotus blossoms into the logo (components/LogoBlossom).
    id: 'intro-07',
    subject: 'Ivory canvas (logo blossom)',
    fallback: null,
    surface: 'ivory',
    focal: { desktop: '50% 50%', mobile: '50% 50%' },
  },
];

export const openingImages = Object.freeze(
  SLOTS.map((slot) => {
    const desktop = suppliedFile(`${slot.id}.webp`);
    const mobile = suppliedFile(`${slot.id}-mobile.webp`);
    return Object.freeze({
      ...slot,
      supplied: desktop ? { desktop, mobile: mobile ?? desktop } : null,
      temporary: !desktop,
    });
  }),
);

/**
 * Timing: one place, per stage. Each preset is the SAME choreography as the reference
 * (script.js) — the same stages, order, overlaps, directions and easing family — with its own
 * hand-tuned durations, offsets and staggers. Positions are absolute seconds on one timeline.
 *
 *   reference  the supplied script.js verbatim up to the heading, which the logo blossom replaces.
 *   cinematic  the default (≈11.9s to the frame exit, ≈12.8s until the site is fully revealed):
 *              each stage individually paced, not a uniformly accelerated reference.
 *
 * Development: `?intro=reference` replays at reference timing, `?intro=replay` replays the default.
 */
const REFERENCE = Object.freeze({
  counter: {
    units: { at: 1, duration: 5 },
    tens: { at: 1, duration: 6 },
    hundreds: { at: 5, duration: 2 },
    ease: 'power2.inOut',
  },
  bar: {
    grow: { at: 7, duration: 2, scale: 0.3, ease: 'power4.inOut' },
    complete: { at: 8.5, duration: 2, ease: 'power3.out' },
    fade: { at: 8.5, duration: 2, ease: 'power3.out' },
    hidePreloaderAt: 10.5,
  },
  images: { at: 9, duration: 1, stagger: 0.25, ease: 'power4.inOut' },
  zoom: { at: 9, duration: 3, scale: 1.3, ease: 'power3.inOut' },
  // The logo blossom replaces script.js's heading, once the last panel has covered the frame.
  blossom: { at: 11.45, end: BLOSSOM_TIMING.end },
  handover: {
    exit: { mode: 'fade', duration: 0.8, ease: 'power3.out' },
    heroRevealLead: 0.8,
    header: { delay: 0, duration: 1, ease: 'power3.out' },
  },
});

const CINEMATIC = Object.freeze({
  // ≈4s: units and tens roll together, hundreds turns over as they settle; same ratios as the
  // reference (tens and hundreds land together, units slightly earlier). Then a 0.25s beat at 100%.
  counter: {
    units: { at: 0.15, duration: 3.4 },
    tens: { at: 0.15, duration: 4.0 },
    hundreds: { at: 3.15, duration: 1.0 },
    ease: 'power2.inOut',
  },
  // Two-step bar as the reference, but each step eases in and out, so its speed never jumps at
  // 30%; the fade begins once it is well under way and ends with it (no abrupt disappearance).
  bar: {
    grow: { at: 4.4, duration: 0.95, scale: 0.3, ease: 'power3.inOut' },
    complete: { at: 5.35, duration: 1.25, ease: 'power3.inOut' },
    fade: { at: 5.9, duration: 0.8, ease: 'power2.out' },
    hidePreloaderAt: 6.75,
  },
  // 1.1s each, 0.32s apart: ≈3s of photography, each frame readable before the next covers it.
  images: { at: 5.85, duration: 1.1, stagger: 0.32, ease: 'power4.inOut' },
  // A slow 4s camera move under the whole photographic sequence, settling with the wordmark.
  zoom: { at: 5.85, duration: 4, scale: 1.3, ease: 'power3.inOut' },
  // brandReveal: the bud appears as the ivory canvas finishes covering the last photograph. The
  // blossom's own stages are in config/logoBlossom.js; `end` is when the finished logo leaves.
  blossom: { at: 8.75, end: BLOSSOM_TIMING.end },
  // frameExit: the whole final frame slides fully off to the left (xPercent 0 → -100),
  // uncovering the hero in place beneath it; the logo itself is out of view about halfway
  // through. heroReveal: the hero film starts just before the frame has gone; heroContent: the
  // hero copy entrance runs the moment it has. The header enters from above and lands with it.
  handover: {
    exit: { mode: 'slide', duration: 0.95, ease: 'power3.inOut' },
    heroRevealLead: 0.3,
    header: { delay: 0.25, duration: 0.7, ease: 'power3.out' },
  },
});

export const OPENING_TIMING = Object.freeze({
  preset: 'cinematic',
  presets: Object.freeze({ cinematic: CINEMATIC, reference: REFERENCE }),
  /** Fail-safe: the overlay is always removed this long after the expected end. */
  failSafeGraceMs: 2500,
});

export const openingExperience = Object.freeze({
  /** Small label beside the counter. Not "Loading": the counter is choreography, not progress. */
  label: 'Welcome',
  name: brand.name,
  skipLabel: 'Skip intro',
  images: openingImages,
  portraitQuery: HERO_PORTRAIT_QUERY,
  timing: OPENING_TIMING,
});
