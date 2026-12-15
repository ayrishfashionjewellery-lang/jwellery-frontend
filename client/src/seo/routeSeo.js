/**
 * Search and sharing metadata for the storefront's static public routes (Phase 20B).
 *
 * Pure data (no asset imports) so the production build can write per-route HTML heads from the
 * same source the pages use at runtime. Descriptions are deliberately neutral: they make no
 * material, gemstone, purity, delivery, returns or availability claim. Several on-page editorial
 * lines describe illustrative campaign photography (for example "diamond"); those are not reused
 * as search snippets (see STOREFRONT_PRODUCTION_READINESS.md).
 */
import { brand } from '../config/brand.js';
import { ROBOTS_INDEX, ROBOTS_NOINDEX_FOLLOW, ROBOTS_PRIVATE } from '../config/site.js';

const BRAND = brand.name;

export const CATEGORY_ROUTES = Object.freeze({
  rings: {
    label: 'Rings',
    subcategories: ['solitaire', 'bands', 'stackable', 'statement', 'everyday'],
  },
  earrings: { label: 'Earrings', subcategories: ['stud', 'hoop', 'drop', 'everyday'] },
  necklaces: { label: 'Necklaces', subcategories: ['pendant', 'chain', 'layering', 'statement'] },
  bracelets: { label: 'Bracelets', subcategories: ['tennis', 'bangle', 'chain', 'everyday'] },
});

export const SUBCATEGORY_LABELS = Object.freeze({
  'rings/solitaire': 'Solitaire Rings',
  'rings/bands': 'Bands',
  'rings/stackable': 'Stackable Rings',
  'rings/statement': 'Statement Rings',
  'rings/everyday': 'Everyday Rings',
  'earrings/stud': 'Stud Earrings',
  'earrings/hoop': 'Hoop Earrings',
  'earrings/drop': 'Drop Earrings',
  'earrings/everyday': 'Everyday Earrings',
  'necklaces/pendant': 'Pendant Necklaces',
  'necklaces/chain': 'Chain Necklaces',
  'necklaces/layering': 'Layering Necklaces',
  'necklaces/statement': 'Statement Necklaces',
  'bracelets/tennis': 'Tennis Bracelets',
  'bracelets/bangle': 'Bangle Bracelets',
  'bracelets/chain': 'Chain Bracelets',
  'bracelets/everyday': 'Everyday Bracelets',
});

export const COLLECTION_ROUTES = Object.freeze({
  signature: 'Signature Collection',
  'everyday-gold': 'Everyday Gold',
  'modern-heirlooms': 'Modern Heirlooms',
  bridal: 'Vows in Light',
});
export const OCCASION_ROUTES = Object.freeze({
  wedding: 'Wedding Jewellery',
  everyday: 'Everyday Jewellery',
  celebrations: 'Celebrations Jewellery',
});
export const GIFTING_ROUTES = Object.freeze({
  'for-her': 'Gifts for Her',
  anniversary: 'Anniversary Gifts',
  birthday: 'Birthday Gifts',
});

const browse = (label) =>
  `Browse ${label.toLowerCase()} from ${BRAND}. Current prices and availability are shown on each piece.`;

/** Supporting pages (`config/supportingPages.js` paths) and their published robots policy. */
export const SUPPORTING_SEO = Object.freeze({
  '/story': {
    title: 'Beauty in Every Detail.',
    description: `The story behind ${BRAND} and the way we approach design and everyday wear.`,
  },
  '/lookbook': {
    title: 'Style Edit & Lookbook',
    description: 'Ideas for wearing and layering, drawn from our campaign photography.',
  },
  '/assistance': {
    title: 'Personal Assistance',
    description: 'Help with choosing a piece, sizing, your bag and checkout.',
  },
  '/faq': {
    title: 'Frequently Asked Questions',
    description: `Answers to common questions about shopping with ${BRAND}.`,
  },
  // Delivery, returns and payment policies are not yet approved: kept out of search results so
  // no snippet suggests operational delivery, returns or payment.
  '/shipping-info': {
    title: 'Delivery & Packaging',
    description: 'How delivery and packaging will work.',
    robots: ROBOTS_NOINDEX_FOLLOW,
  },
  '/returns': {
    title: 'Returns & Exchanges',
    description: 'Returns and exchanges information.',
    robots: ROBOTS_NOINDEX_FOLLOW,
  },
  '/payment-info': {
    title: 'Shopping & Payments',
    description: 'How shopping and payment work on this storefront.',
    robots: ROBOTS_NOINDEX_FOLLOW,
  },
  '/care': {
    title: 'Quality, Materials & Care',
    description: 'Simple habits that help fashion jewellery keep its finish for longer.',
  },
  '/size-guide': {
    title: 'Size Guide',
    description: 'How to measure for rings, necklaces, bracelets, bangles and hoops.',
  },
  '/privacy': {
    title: 'Privacy Policy',
    description: 'How this website handles information about you.',
  },
  '/terms': { title: 'Terms of Use', description: 'The terms that apply to using this website.' },
  '/cookies': {
    title: 'Cookie Preferences',
    description: 'Cookies and similar storage used by this website.',
  },
  '/accessibility': {
    title: 'Accessibility Statement',
    description: 'Our approach to making this website usable for everyone.',
  },
});

/** Every static public route with its title, description and requested robots policy. */
export function staticSeoRoutes() {
  const routes = [
    {
      path: '/',
      title: null,
      description: `${BRAND}: rings, earrings, necklaces and bracelets, with editorial collections and gifting edits.`,
    },
    { path: '/shop', title: 'All Jewellery', description: browse('All jewellery') },
    {
      path: '/new-arrivals',
      title: 'New Arrivals',
      description: `The most recent pieces added to ${BRAND}.`,
    },
    {
      path: '/bestsellers',
      title: 'Forever Favourites',
      description: 'Pieces selected and ordered by our editors.',
    },
    {
      path: '/collections',
      title: 'All Collections',
      description: `Every curated collection from ${BRAND}.`,
    },
    { path: '/gifting', title: 'Beautifully Given', description: `Gifting edits from ${BRAND}.` },
  ];
  for (const [slug, { label, subcategories }] of Object.entries(CATEGORY_ROUTES)) {
    routes.push({ path: `/shop/${slug}`, title: label, description: browse(label) });
    for (const sub of subcategories) {
      const subLabel = SUBCATEGORY_LABELS[`${slug}/${sub}`];
      routes.push({ path: `/shop/${slug}/${sub}`, title: subLabel, description: browse(subLabel) });
    }
  }
  for (const [slug, label] of Object.entries(COLLECTION_ROUTES)) {
    routes.push({ path: `/collections/${slug}`, title: label, description: browse(label) });
  }
  for (const [slug, label] of Object.entries(OCCASION_ROUTES)) {
    routes.push({ path: `/occasions/${slug}`, title: label, description: browse(label) });
  }
  for (const [slug, label] of Object.entries(GIFTING_ROUTES)) {
    routes.push({ path: `/gifting/${slug}`, title: label, description: browse(label) });
  }
  for (const [path, entry] of Object.entries(SUPPORTING_SEO)) routes.push({ path, ...entry });
  return routes.map((route) => ({ robots: ROBOTS_INDEX, ...route }));
}

/** Route paths never to be indexed or listed in the sitemap (private, transactional or internal). */
export const PRIVATE_PATH_PREFIXES = Object.freeze([
  '/admin',
  '/account',
  '/bag',
  '/wishlist',
  '/checkout',
  '/search',
  '/design-system',
  '/preview',
]);

export function isPrivatePath(pathname) {
  return PRIVATE_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** Static metadata for a path, or null. */
export function findStaticSeo(pathname) {
  return staticSeoRoutes().find((route) => route.path === pathname) ?? null;
}

/**
 * Query parameters that create alternative views of a listing (filters, sort, pagination,
 * previews). A listing URL carrying any of them is published `noindex, follow` and canonicalised
 * to the clean listing path, so filter combinations never become indexable duplicates.
 */
export function listingRobots(searchParams) {
  for (const key of searchParams.keys()) if (key) return ROBOTS_NOINDEX_FOLLOW;
  return ROBOTS_INDEX;
}

export { ROBOTS_PRIVATE };
