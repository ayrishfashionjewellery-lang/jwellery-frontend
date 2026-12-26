import { brand, pageTitle } from '../../config/brand.js';
import { absoluteUrl, effectiveRobots, ROBOTS_INDEX, site } from '../../config/site.js';
import { metaDescription, serializeJsonLd } from '../../seo/structuredData.js';

/**
 * Per-page head metadata (Phase 20B). React 19 hoists `<title>`, `<meta>` and `<link>` into
 * `<head>`; JSON-LD data blocks render in place (search engines read them anywhere).
 *
 * - `path`: canonical path (no query). Omitted for pages that must not be canonicalised.
 * - `robots`: requested directive. Builds that are not approved for indexing always publish
 *   `noindex, nofollow` (`config/site.js`).
 * - `image`: `{ src, alt }`, resolved to an absolute URL when an origin is configured.
 */
export default function PageMeta({
  title,
  description,
  path,
  robots = ROBOTS_INDEX,
  image,
  type = 'website',
  jsonLd,
  config = site,
}) {
  const fullTitle = pageTitle(title);
  const text = metaDescription(description);
  const canonical = path ? absoluteUrl(path, config) : null;
  // Exactly one robots tag per page: a build not approved for indexing keeps the static
  // `noindex, nofollow` from index.html for the whole visit (main.jsx), so none is rendered here.
  const robotsValue = effectiveRobots(robots, config);
  // Pages without their own picture share the brand card.
  const share = image?.src ? image : { src: brand.shareImagePath, alt: 'AYRISH JEWELS' };
  const imageUrl = absoluteUrl(share.src, config);
  const blocks = (Array.isArray(jsonLd) ? jsonLd : [jsonLd]).filter(Boolean);

  return (
    <>
      <title>{fullTitle}</title>
      {text && <meta name="description" content={text} />}
      {config.indexable ? <meta name="robots" content={robotsValue} /> : null}
      {canonical && <link rel="canonical" href={canonical} />}
      <meta property="og:site_name" content={pageTitle()} />
      <meta property="og:locale" content="en_IN" />
      <meta property="og:type" content={type} />
      <meta property="og:title" content={fullTitle} />
      {text && <meta property="og:description" content={text} />}
      {canonical && <meta property="og:url" content={canonical} />}
      {imageUrl && <meta property="og:image" content={imageUrl} />}
      {imageUrl && share.alt && <meta property="og:image:alt" content={share.alt} />}
      <meta name="twitter:card" content={imageUrl ? 'summary_large_image' : 'summary'} />
      <meta name="twitter:title" content={fullTitle} />
      {text && <meta name="twitter:description" content={text} />}
      {imageUrl && <meta name="twitter:image" content={imageUrl} />}
      {blocks.map((block, index) => (
        <script
          key={index}
          type="application/ld+json"
          data-testid="structured-data"
          // Serialised with `<`, `>` and `&` escaped, so catalogue text cannot end the script.
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(block) }}
        />
      ))}
    </>
  );
}
