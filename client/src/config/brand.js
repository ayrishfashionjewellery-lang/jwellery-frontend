/**
 * Brand identity used by the storefront. Change it here only; components read it from this
 * module and never hardcode it.
 *
 * - `id`: machine-readable brand identifier. Not a database, cookie, or project id.
 * - `name`: the full name, for page titles, accessible labels and legal lines.
 * - `wordmark`: the large display mark (opening animation, header logo, footer band).
 * - `descriptor`: optional small line beneath the wordmark. Empty when the wordmark is the full name.
 * - `website`: the canonical public website. Indexing still depends on `VITE_SITE_ORIGIN`.
 */
export const brand = Object.freeze({
  id: 'ayrishjewels',
  name: 'Ayrish Jewels',
  wordmark: 'AYRISH JEWELS',
  descriptor: '',
  website: 'https://ayrishjewels.com',
  /** Stable public URLs (client/public/brand) for structured data and social cards. */
  logoPath: '/brand/ayrish-jewels-logo.png',
  shareImagePath: '/brand/ayrish-jewels-share.png',
  /** Appended to page titles: "Rings · Ayrish Jewels". */
  titleSeparator: ' · ',
  homeTitle: 'Ayrish Jewels',
});

export function pageTitle(label) {
  return label ? `${label}${brand.titleSeparator}${brand.name}` : brand.homeTitle;
}
