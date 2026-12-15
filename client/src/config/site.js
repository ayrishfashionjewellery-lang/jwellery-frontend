/**
 * Public site identity for SEO (Phase 20B).
 *
 * - `VITE_SITE_ORIGIN`: the approved production origin. The public website is
 *   `https://ayrishjewels.com`. No domain is hardcoded here, so preview builds omit
 *   canonical and Open Graph URLs until this variable is set.
 * - `VITE_ALLOW_INDEXING`: must be exactly `true` AND an origin must be configured before any
 *   page asks to be indexed. Every other build (local, preview, staging, review) is
 *   `noindex, nofollow`, so a preview deployment cannot be indexed by accident.
 * - `VITE_SEO_PUBLISH_OFFERS`: `true` adds price/availability `Offer`s to Product structured
 *   data. Off by default while commercial checkout is blocked (see TECHNICAL_SEO_ARCHITECTURE).
 */

/** Returns a normalised `https://host[:port]` origin, or null when the value is unusable. */
export function parseSiteOrigin(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  if (url.pathname !== '/' || url.search || url.hash) return null;
  return url.origin;
}

export function createSiteConfig(source = {}) {
  const origin = parseSiteOrigin(source.VITE_SITE_ORIGIN);
  return Object.freeze({
    origin,
    indexable: Boolean(origin) && source.VITE_ALLOW_INDEXING === 'true',
    publishOffers: source.VITE_SEO_PUBLISH_OFFERS === 'true',
  });
}

export const site = createSiteConfig(import.meta.env);

export const ROBOTS_INDEX = 'index, follow';
export const ROBOTS_NOINDEX_FOLLOW = 'noindex, follow';
export const ROBOTS_PRIVATE = 'noindex, nofollow';

/** Absolute URL for a site path or asset, or null without a configured origin. */
export function absoluteUrl(path, config = site) {
  if (!config.origin || typeof path !== 'string') return null;
  if (/^https:\/\//i.test(path)) return path;
  if (!path.startsWith('/')) return null;
  return `${config.origin}${path}`;
}

/** The robots value actually published: any non-indexable build forces noindex, nofollow. */
export function effectiveRobots(requested, config = site) {
  return config.indexable ? requested : ROBOTS_PRIVATE;
}
