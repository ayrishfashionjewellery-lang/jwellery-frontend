import { OPENING_TIMING } from '../../config/openingExperience.js';
import { readSessionFlag } from '../../utils/sessionFlag.js';

export const OPENING_SEEN_KEY = 'storefront:opening-seen';

/** Path of the page the browser actually loaded (not later client-side navigation). */
export function landingPath() {
  try {
    const entry = performance.getEntriesByType?.('navigation')?.[0];
    return entry ? new URL(entry.name).pathname : null;
  } catch {
    return null;
  }
}

function devIntroMode() {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('intro');
}

/**
 * Pure decision, taken once when the homepage mounts:
 * - eligible: the session's first page load was the homepage and the opening has not run in this
 *   session (refresh, internal navigation, product/bag/wishlist pages never replay it);
 * - play: the overlay is shown; still: reduced motion, so only the finished logo is shown, briefly;
 * - preset: config default, or DEV `?intro=reference`. DEV `?intro=replay|reference` force a replay.
 */
export function decideOpening({ reduced, force = false } = {}) {
  const dev = devIntroMode();
  const preset = dev === 'reference' ? 'reference' : OPENING_TIMING.preset;
  const replay = dev === 'replay' || dev === 'reference';
  const eligible = force || replay || (!readSessionFlag(OPENING_SEEN_KEY) && landingPath() === '/');
  return { eligible, play: eligible, still: Boolean(reduced), preset };
}
