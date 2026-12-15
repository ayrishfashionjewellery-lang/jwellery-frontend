import { act, render, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { headFor, robotsTxt } from '../../build/storefrontBuild.mjs';
import { collectSitemapUrls, scopeFor, sitemapXml } from '../../scripts/generate-sitemap.mjs';
import PageMeta from '../components/seo/PageMeta.jsx';
import { resolveListingContext } from '../config/listingConfigs.js';
import {
  absoluteUrl,
  createSiteConfig,
  effectiveRobots,
  parseSiteOrigin,
  ROBOTS_INDEX,
  ROBOTS_NOINDEX_FOLLOW,
  ROBOTS_PRIVATE,
} from '../config/site.js';
import { supportingPages } from '../config/supportingPages.js';
import { SUPPORTING_PATHS } from '../routes/routes.jsx';
import { readRecentlyViewed, recordRecentlyViewed } from '../services/product/recentlyViewed.js';
import { AuthProvider } from '../state/AuthContext.jsx';
import { useAuth } from '../state/authStore.js';
import {
  CATEGORY_ROUTES,
  COLLECTION_ROUTES,
  GIFTING_ROUTES,
  isPrivatePath,
  listingRobots,
  OCCASION_ROUTES,
  staticSeoRoutes,
  SUPPORTING_SEO,
} from '../seo/routeSeo.js';
import {
  breadcrumbJsonLd,
  itemListJsonLd,
  metaDescription,
  organizationJsonLd,
  productJsonLd,
  serializeJsonLd,
  websiteJsonLd,
} from '../seo/structuredData.js';

const live = createSiteConfig({
  VITE_SITE_ORIGIN: 'https://www.example.com',
  VITE_ALLOW_INDEXING: 'true',
});
const preview = createSiteConfig({ VITE_SITE_ORIGIN: 'https://www.example.com' });
const offers = createSiteConfig({
  VITE_SITE_ORIGIN: 'https://www.example.com',
  VITE_ALLOW_INDEXING: 'true',
  VITE_SEO_PUBLISH_OFFERS: 'true',
});

const detail = {
  source: 'live',
  product: {
    slug: 'syn-band',
    name: 'Synthetic </script><script>alert(1)</script> Band',
    description: 'A synthetic description.',
    category: 'Rings',
    images: [{ src: 'https://media.example.test/a.webp', alt: 'Front' }],
  },
  variants: [
    { price: 129950, available: true, sku: 'SYN-1' },
    { price: 150000, available: false, sku: null },
    { price: 'bad', available: true },
  ],
};

describe('Phase 20B site configuration', () => {
  it('accepts only bare https origins', () => {
    expect(parseSiteOrigin('https://www.example.com')).toBe('https://www.example.com');
    expect(parseSiteOrigin('https://www.example.com/')).toBe('https://www.example.com');
    for (const bad of [
      'http://x.com',
      'https://x.com/shop',
      'https://u:p@x.com',
      'javascript:alert(1)',
      '',
      undefined,
    ]) {
      expect(parseSiteOrigin(bad)).toBeNull();
    }
  });

  it('is never indexable without both an origin and the explicit flag', () => {
    expect(createSiteConfig({}).indexable).toBe(false);
    expect(createSiteConfig({ VITE_ALLOW_INDEXING: 'true' }).indexable).toBe(false);
    expect(preview.indexable).toBe(false);
    expect(live.indexable).toBe(true);
    expect(effectiveRobots(ROBOTS_INDEX, preview)).toBe(ROBOTS_PRIVATE);
    expect(effectiveRobots(ROBOTS_NOINDEX_FOLLOW, live)).toBe(ROBOTS_NOINDEX_FOLLOW);
  });

  it('builds absolute URLs only from site paths', () => {
    expect(absoluteUrl('/shop', live)).toBe('https://www.example.com/shop');
    expect(absoluteUrl('shop', live)).toBeNull();
    expect(absoluteUrl('/shop', createSiteConfig({}))).toBeNull();
  });
});

describe('Phase 20B structured data', () => {
  it('escapes catalogue text so it cannot close the script element', () => {
    const json = serializeJsonLd(productJsonLd(detail, live));
    expect(json).not.toMatch(/<|>/);
    expect(JSON.parse(json).name).toBe(detail.product.name);
  });

  it('publishes no offers, ratings, reviews or policies by default', () => {
    const data = productJsonLd(detail, live);
    expect(data).toMatchObject({
      '@type': 'Product',
      url: 'https://www.example.com/products/syn-band',
    });
    const text = JSON.stringify(data);
    for (const forbidden of [
      'offers',
      'aggregateRating',
      'review',
      'shipping',
      'Return',
      'gold',
      'diamond',
    ]) {
      expect(text).not.toContain(forbidden);
    }
  });

  it('publishes authoritative paise prices and catalogue availability only when enabled', () => {
    const { offers: list } = productJsonLd(detail, offers);
    expect(list).toEqual([
      expect.objectContaining({
        price: '1299.50',
        priceCurrency: 'INR',
        sku: 'SYN-1',
        availability: 'https://schema.org/InStock',
      }),
      expect.objectContaining({ price: '1500.00', availability: 'https://schema.org/OutOfStock' }),
    ]);
  });

  it('builds organisation, website, breadcrumb and item list data', () => {
    expect(organizationJsonLd(live)).toMatchObject({
      '@type': 'Organization',
      url: 'https://www.example.com/',
    });
    expect(websiteJsonLd(live).potentialAction.target.urlTemplate).toBe(
      'https://www.example.com/search?q={search_term_string}',
    );
    expect(organizationJsonLd(createSiteConfig({}))).toBeNull();
    expect(
      breadcrumbJsonLd([{ label: 'Home', to: '/' }, { label: 'Rings' }], '/shop/rings', live)
        .itemListElement,
    ).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.example.com/' },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Rings',
        item: 'https://www.example.com/shop/rings',
      },
    ]);
    expect(
      itemListJsonLd([{ slug: 'a', name: 'A' }, { name: 'no slug' }], live).itemListElement,
    ).toHaveLength(1);
  });

  it('trims long descriptions on a word boundary', () => {
    const text = metaDescription(`${'word '.repeat(60)}end`);
    expect(text.length).toBeLessThanOrEqual(160);
    expect(text.endsWith('…')).toBe(true);
    expect(metaDescription('  ')).toBeNull();
  });
});

describe('Phase 20B page metadata', () => {
  it('renders canonical, Open Graph and data blocks for an indexable build', () => {
    render(
      <PageMeta
        title="Rings"
        description="Browse rings."
        path="/shop/rings"
        image={{ src: '/assets/r.webp', alt: 'Rings' }}
        jsonLd={organizationJsonLd(live)}
        config={live}
      />,
    );
    expect(document.title).toBe('Rings · Ayrish Jewels');
    expect(document.querySelector('meta[name="robots"]').content).toBe(ROBOTS_INDEX);
    expect(document.querySelector('link[rel="canonical"]').href).toBe(
      'https://www.example.com/shop/rings',
    );
    expect(document.querySelector('meta[property="og:image"]').content).toBe(
      'https://www.example.com/assets/r.webp',
    );
    expect(document.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(1);
  });

  it('leaves robots to the static noindex tag on builds not approved for indexing', () => {
    // index.html ships `noindex, nofollow`; main.jsx keeps it when the build is not indexable.
    const staticTag = Object.assign(document.createElement('meta'), {
      name: 'robots',
      content: ROBOTS_PRIVATE,
    });
    document.head.append(staticTag);
    render(<PageMeta title="Rings" path="/shop/rings" robots={ROBOTS_INDEX} config={preview} />);
    const tags = document.querySelectorAll('meta[name="robots"]');
    expect(tags).toHaveLength(1);
    expect(tags[0].content).toBe(ROBOTS_PRIVATE);
    staticTag.remove();
  });
});

describe('Phase 20B route coverage', () => {
  const routes = staticSeoRoutes();

  it('covers every known listing route and supporting page, and nothing private', () => {
    for (const [category, { subcategories }] of Object.entries(CATEGORY_ROUTES)) {
      expect(resolveListingContext({ routeType: 'category', category }).unknownContext).toBe(false);
      for (const subcategory of subcategories) {
        const context = resolveListingContext({ routeType: 'category', category, subcategory });
        expect(context.unknownContext, `${category}/${subcategory}`).toBe(false);
      }
    }
    for (const slug of Object.keys(COLLECTION_ROUTES)) {
      expect(resolveListingContext({ routeType: 'collection', slug }).unknownContext).toBe(false);
    }
    for (const slug of Object.keys(OCCASION_ROUTES)) {
      expect(resolveListingContext({ routeType: 'occasion', slug }).unknownContext).toBe(false);
    }
    for (const slug of Object.keys(GIFTING_ROUTES)) {
      expect(resolveListingContext({ routeType: 'gifting', slug }).unknownContext).toBe(false);
    }
    expect(Object.keys(SUPPORTING_SEO).sort()).toEqual(
      SUPPORTING_PATHS.map((path) => `/${path}`).sort(),
    );
    for (const [path, entry] of Object.entries(SUPPORTING_SEO)) {
      expect(entry.title, path).toBe(supportingPages[path].title);
    }
    expect(routes.some(({ path }) => isPrivatePath(path))).toBe(false);
    expect(new Set(routes.map(({ path }) => path)).size).toBe(routes.length);
  });

  it('makes no unverified material, delivery or returns claim in any snippet', () => {
    const text = routes
      .map((route) => `${route.title} ${route.description}`)
      .join(' ')
      .toLowerCase();
    for (const claim of [
      'diamond',
      '18k',
      'solid gold',
      'certified',
      'guarantee',
      'free delivery',
      'free shipping',
      'hallmark',
      'in stock',
    ]) {
      expect(text).not.toContain(claim);
    }
    for (const path of ['/shipping-info', '/returns', '/payment-info']) {
      expect(SUPPORTING_SEO[path].robots).toBe(ROBOTS_NOINDEX_FOLLOW);
    }
  });

  it('keeps filtered, sorted and paged listings out of the index', () => {
    expect(listingRobots(new URLSearchParams())).toBe(ROBOTS_INDEX);
    for (const query of ['sort=newest', 'page=2', 'finish=matte', 'q=ring', 'utm_source=x']) {
      expect(listingRobots(new URLSearchParams(query))).toBe(ROBOTS_NOINDEX_FOLLOW);
    }
    for (const path of [
      '/account',
      '/account/orders/x',
      '/bag',
      '/checkout',
      '/wishlist',
      '/search',
      '/design-system',
    ]) {
      expect(isPrivatePath(path)).toBe(true);
    }
    expect(isPrivatePath('/accessibility')).toBe(false);
  });
});

describe('Phase 20B build heads, robots and sitemap', () => {
  it('escapes route text in static heads and publishes noindex for preview builds', () => {
    const head = headFor(
      { path: '/x', title: 'A "quoted" <b>', description: 'd', robots: ROBOTS_INDEX },
      preview,
    );
    expect(head).toContain('A &quot;quoted&quot; &lt;b&gt;');
    expect(head).toContain(`content="${ROBOTS_PRIVATE}"`);
    expect(head.match(/data-static-seo/g).length).toBe(head.split('\n').length);
  });

  it('disallows everything for preview builds and private prefixes for live builds', () => {
    expect(robotsTxt(preview)).toBe('User-agent: *\nDisallow: /\n');
    const text = robotsTxt(live);
    for (const prefix of [
      '/account',
      '/bag',
      '/checkout',
      '/wishlist',
      '/search',
      '/design-system',
    ]) {
      expect(text).toContain(`Disallow: ${prefix}\n`);
    }
  });

  it('maps landing routes to the live API scopes', () => {
    expect(String(scopeFor('/shop/rings/bands'))).toBe(
      'categoryScope=rings&subcategoryScope=bands',
    );
    expect(String(scopeFor('/collections/signature'))).toBe('collectionScope=signature');
    expect(String(scopeFor('/occasions/wedding'))).toBe('occasion=wedding');
    expect(String(scopeFor('/bestsellers'))).toBe('view=bestsellers');
    expect(scopeFor('/story')).toBeNull();
  });

  it('lists only populated landing pages and published product slugs', async () => {
    const requests = [];
    const fetchImpl = async (url) => {
      requests.push(url);
      const query = new URL(url).searchParams;
      const populated = query.get('categoryScope') === 'rings' && !query.get('subcategoryScope');
      const listing = query.get('pageSize') === '48';
      const body = listing
        ? {
            data: { items: [{ slug: 'syn-b' }, { slug: 'syn-a' }, { slug: '../evil' }] },
            meta: { totalItems: 3, hasNextPage: false },
          }
        : { data: { items: [] }, meta: { totalItems: populated ? 4 : 0 } };
      return { ok: true, json: async () => body };
    };
    const urls = await collectSitemapUrls({
      origin: 'https://www.example.com',
      api: 'https://api.example.test/api/v1',
      fetchImpl,
    });
    expect(urls).toContain('https://www.example.com/');
    expect(urls).toContain('https://www.example.com/shop/rings');
    expect(urls).not.toContain('https://www.example.com/shop/earrings');
    expect(urls).not.toContain('https://www.example.com/returns');
    expect(urls.filter((url) => url.includes('/products/'))).toEqual([
      'https://www.example.com/products/syn-a',
      'https://www.example.com/products/syn-b',
    ]);
    expect(sitemapXml(urls)).toContain('<loc>https://www.example.com/products/syn-a</loc>');
  });

  it('refuses a catalogue larger than the public API can page', async () => {
    const fetchImpl = async () => ({
      ok: true,
      json: async () => ({ data: { items: [] }, meta: { totalItems: 5000, hasNextPage: true } }),
    });
    await expect(
      collectSitemapUrls({
        origin: 'https://www.example.com',
        api: 'https://api.example.test/api/v1',
        fetchImpl,
      }),
    ).rejects.toThrow(/backend sitemap feed/);
  });
});

describe('Phase 20B shared-device privacy', () => {
  function Harness({ onReady }) {
    const auth = useAuth();
    onReady(auth);
    return <p data-testid="status">{auth.status}</p>;
  }

  it('forgets recently viewed pieces when the signed-in customer signs out or switches', async () => {
    let customer = { id: 'cust-a', email: 'a@example.test' };
    const api = {
      session: async () => ({ customer }),
      signIn: async () => ({ customer }),
      signOut: async () => {
        customer = null;
        return {};
      },
    };
    let auth;
    render(
      <AuthProvider api={api}>
        <Harness onReady={(value) => (auth = value)} />
      </AuthProvider>,
    );
    await waitFor(() => expect(auth.status).toBe('signed-in'));
    recordRecentlyViewed('syn-a');
    expect(readRecentlyViewed()).toEqual(['syn-a']);

    await act(() => auth.signOut());
    await waitFor(() => expect(readRecentlyViewed()).toEqual([]));

    // A guest's own browsing survives their sign-in; a later account switch clears it again.
    recordRecentlyViewed('syn-b');
    customer = { id: 'cust-b', email: 'b@example.test' };
    await act(() => auth.signIn({ email: 'b@example.test', password: 'x' }));
    expect(readRecentlyViewed()).toEqual(['syn-b']);
    customer = { id: 'cust-c', email: 'c@example.test' };
    await act(() => auth.signIn({ email: 'c@example.test', password: 'x' }));
    await waitFor(() => expect(readRecentlyViewed()).toEqual([]));
  });
});
