/**
 * Schema.org JSON-LD built only from verified data (Phase 20B).
 *
 * Deliberately never emitted: ratings, reviews, gold purity, gemstone specifications,
 * certifications, shipping or return policies, contact details or store locations. None of these
 * are verified by the catalogue or approved by the owner.
 */
import { brand } from '../config/brand.js';
import { absoluteUrl, site } from '../config/site.js';

const CONTEXT = 'https://schema.org';
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Canonical product URL, or null for a missing or malformed slug. */
const productUrl = (slug, config) =>
  typeof slug === 'string' && SLUG.test(slug) ? absoluteUrl(`/products/${slug}`, config) : null;

/** JSON for an inline `<script type="application/ld+json">`: `<` is escaped so no tag can close it. */
export function serializeJsonLd(data) {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export function organizationJsonLd(config = site) {
  const url = absoluteUrl('/', config);
  if (!url) return null;
  return {
    '@context': CONTEXT,
    '@type': 'Organization',
    '@id': `${url}#organization`,
    name: brand.name,
    url,
    logo: absoluteUrl(brand.logoPath, config),
  };
}

export function websiteJsonLd(config = site) {
  const url = absoluteUrl('/', config);
  if (!url) return null;
  return {
    '@context': CONTEXT,
    '@type': 'WebSite',
    '@id': `${url}#website`,
    name: brand.name,
    url,
    publisher: { '@id': `${url}#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${config.origin}/search?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

/** `crumbs`: `[{ label, to? }]` in order; the last crumb is the current page (`path`). */
export function breadcrumbJsonLd(crumbs, path, config = site) {
  if (!Array.isArray(crumbs) || crumbs.length < 2) return null;
  const items = [];
  for (const [index, crumb] of crumbs.entries()) {
    const target = absoluteUrl(crumb.to ?? (index === crumbs.length - 1 ? path : null), config);
    if (!target || typeof crumb.label !== 'string' || !crumb.label) return null;
    items.push({ '@type': 'ListItem', position: index + 1, name: crumb.label, item: target });
  }
  return { '@context': CONTEXT, '@type': 'BreadcrumbList', itemListElement: items };
}

const isPaise = (value) => Number.isSafeInteger(value) && value >= 0;
const rupees = (paise) => (paise / 100).toFixed(2);

/**
 * Product from a live catalogue detail. `Offer`s carry authoritative catalogue prices and the
 * catalogue's availability, and are published only when `publishOffers` is enabled.
 */
export function productJsonLd(detail, config = site) {
  const product = detail?.product;
  const url = productUrl(product?.slug, config);
  if (!product || !url || typeof product.name !== 'string') return null;
  const images = (product.images ?? [])
    .map((entry) => absoluteUrl(entry?.src, config))
    .filter(Boolean);
  const data = {
    '@context': CONTEXT,
    '@type': 'Product',
    '@id': `${url}#product`,
    name: product.name,
    url,
    brand: { '@type': 'Brand', name: brand.name },
    ...(product.description ? { description: product.description } : {}),
    ...(images.length ? { image: images } : {}),
    ...(product.category ? { category: product.category } : {}),
  };
  if (config.publishOffers) {
    const offers = (detail.variants ?? [])
      .filter((variant) => isPaise(variant.price))
      .map((variant) => ({
        '@type': 'Offer',
        url,
        priceCurrency: 'INR',
        price: rupees(variant.price),
        ...(variant.sku ? { sku: variant.sku } : {}),
        availability: `${CONTEXT}/${variant.available && !variant.demonstration ? 'InStock' : 'OutOfStock'}`,
      }));
    if (offers.length) data.offers = offers;
  }
  return data;
}

/** First-page product list for a listing (names and canonical product URLs only). */
export function itemListJsonLd(products, config = site) {
  const items = (products ?? [])
    .map((product) => ({ product, url: productUrl(product?.slug, config) }))
    .filter(({ product, url }) => url && typeof product.name === 'string');
  if (!items.length) return null;
  return {
    '@context': CONTEXT,
    '@type': 'ItemList',
    itemListElement: items.map(({ product, url }, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url,
      name: product.name,
    })),
  };
}

const MAX_DESCRIPTION = 160;

/** Collapses whitespace and trims to a sentence-safe length for `<meta name="description">`. */
export function metaDescription(text) {
  if (typeof text !== 'string') return null;
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  if (clean.length <= MAX_DESCRIPTION) return clean;
  const cut = clean.slice(0, MAX_DESCRIPTION - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 80)).replace(/[\s,;:.]+$/, '')}…`;
}
