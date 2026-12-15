/**
 * Phase 20B sitemap generator. Run after `vite build`, against the live public catalogue API:
 *
 *   node scripts/generate-sitemap.mjs --origin https://<approved-origin> \
 *     --api https://<api-host>/api/v1 [--dist dist]
 *
 * - Lists only canonical, indexable routes: static pages approved for indexing, catalogue landing
 *   pages that currently hold at least one published product, and every published product
 *   (the public API already excludes draft, archived and demonstration records).
 * - Never invents a product URL. No `lastmod` is written (the API exposes no reliable date).
 * - The public listing serves at most 50 pages of 48 products. Larger catalogues are refused
 *   rather than published as a silently truncated sitemap: they need a backend sitemap feed
 *   (see TECHNICAL_SEO_ARCHITECTURE.md).
 * - Appends the `Sitemap:` line to the build's robots.txt only for an indexable build.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { parseSiteOrigin, ROBOTS_INDEX } from '../src/config/site.js';
import { staticSeoRoutes } from '../src/seo/routeSeo.js';

const MAX_PAGES = 50;
const PAGE_SIZE = 48;

/** API scope for a catalogue landing path, or null for a non-catalogue page. */
export function scopeFor(path) {
  const [, root, first, second] = path.split('/');
  if (root === 'shop') {
    const params = new URLSearchParams();
    if (first) params.set('categoryScope', first);
    if (second) params.set('subcategoryScope', second);
    return params;
  }
  if (root === 'collections') return new URLSearchParams(first ? { collectionScope: first } : {});
  if (root === 'occasions' && first) return new URLSearchParams({ occasion: first });
  if (root === 'gifting') return new URLSearchParams(first ? { gifting: first } : {});
  if (root === 'new-arrivals') return new URLSearchParams({ view: 'new-arrivals' });
  if (root === 'bestsellers') return new URLSearchParams({ view: 'bestsellers' });
  return null;
}

async function getJson(url, fetchImpl) {
  const response = await fetchImpl(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`GET ${url} → ${response.status}`);
  return response.json();
}

const xmlEscape = (value) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export async function collectSitemapUrls({ origin, api, fetchImpl = fetch }) {
  const urls = [];
  for (const route of staticSeoRoutes()) {
    if (route.robots !== ROBOTS_INDEX) continue;
    const scope = scopeFor(route.path);
    if (scope) {
      scope.set('pageSize', '1');
      const body = await getJson(`${api}/products?${scope}`, fetchImpl);
      if (!(body?.meta?.totalItems > 0)) continue;
    }
    urls.push(`${origin}${route.path === '/' ? '/' : route.path}`);
  }
  const slugs = new Set();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const body = await getJson(`${api}/products?pageSize=${PAGE_SIZE}&page=${page}`, fetchImpl);
    for (const item of body?.data?.items ?? []) {
      if (typeof item?.slug === 'string' && SLUG.test(item.slug)) slugs.add(item.slug);
    }
    const total = body?.meta?.totalItems ?? 0;
    if (total > MAX_PAGES * PAGE_SIZE) {
      throw new Error(
        `The catalogue lists ${total} products; the public API pages only ${MAX_PAGES * PAGE_SIZE}. A backend sitemap feed is required.`,
      );
    }
    if (!body?.meta?.hasNextPage) break;
  }
  for (const slug of [...slugs].sort()) urls.push(`${origin}/products/${slug}`);
  return urls;
}

export function sitemapXml(urls) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((url) => `  <url><loc>${xmlEscape(url)}</loc></url>`),
    '</urlset>',
    '',
  ].join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({
    options: {
      origin: { type: 'string' },
      api: { type: 'string' },
      dist: { type: 'string', default: 'dist' },
      'if-indexable': { type: 'boolean', default: false },
    },
  });
  if (values['if-indexable'] && process.env.VITE_ALLOW_INDEXING !== 'true') {
    console.log('sitemap skipped: VITE_ALLOW_INDEXING is not true');
    process.exit(0);
  }
  const origin = parseSiteOrigin(values.origin);
  if (!origin) throw new Error('--origin must be an https origin such as https://www.example.com');
  const api = new URL(values.api ?? '').href.replace(/\/+$/, '');
  const dist = resolve(values.dist);
  const robotsPath = resolve(dist, 'robots.txt');
  const robots = await readFile(robotsPath, 'utf8');
  if (/^Disallow: \/$/m.test(robots)) {
    throw new Error(
      'This build is not indexable (robots.txt disallows everything); no sitemap written.',
    );
  }
  const urls = await collectSitemapUrls({ origin, api });
  await writeFile(resolve(dist, 'sitemap.xml'), sitemapXml(urls));
  if (!robots.includes('Sitemap:')) {
    await writeFile(robotsPath, `${robots.trimEnd()}\nSitemap: ${origin}/sitemap.xml\n`);
  }
  console.log(`sitemap.xml: ${urls.length} URLs`);
}
