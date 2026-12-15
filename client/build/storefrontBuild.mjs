/**
 * Phase 20B production build plugins for the storefront.
 *
 * 1. `excludeMockCatalogue`: production builds resolve `data/mock/catalogue.js` to an empty stub,
 *    so no illustrative product record or demo photograph reaches `dist`. (Tree-shaking already
 *    removed the records, but the bundler still emitted four orphaned demo photographs.)
 * 2. `staticSeoPages`: writes a crawler-readable HTML head for every static public route
 *    (`dist/<route>/index.html`), a generic fallback `index.html` without a canonical, and
 *    `robots.txt`. Tags are marked `data-static-seo`; `main.jsx` removes them before React renders
 *    the page's own metadata, so a client-side navigation never keeps a stale canonical.
 */
import { fileURLToPath } from 'node:url';

import { brand } from '../src/config/brand.js';
import { absoluteUrl, effectiveRobots, ROBOTS_INDEX, ROBOTS_PRIVATE } from '../src/config/site.js';
import { PRIVATE_PATH_PREFIXES, staticSeoRoutes } from '../src/seo/routeSeo.js';
import { metaDescription } from '../src/seo/structuredData.js';

const BRAND_TITLE = brand.name;
const SEPARATOR = ' · ';
const stubPath = () =>
  fileURLToPath(new URL('../src/data/mock/productionStub.js', import.meta.url));
const HOME_IMAGE = 'src/assets/images/hero-campaign-video-desktop-poster.webp';

export function excludeMockCatalogue() {
  return {
    name: 'ayra:exclude-mock-catalogue',
    enforce: 'pre',
    apply: 'build',
    async resolveId(source, importer, options) {
      if (!/(^|\/)data\/mock\/catalogue\.js$/.test(source)) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      return resolved?.id?.endsWith('/src/data/mock/catalogue.js') ? stubPath() : null;
    },
  };
}

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const tag = (html) => html.replace(/^<(\w+)/, '<$1 data-static-seo');

export function headFor(route, config, imageUrl) {
  const title = route.title ? `${route.title}${SEPARATOR}${BRAND_TITLE}` : BRAND_TITLE;
  const description = metaDescription(route.description);
  const canonical = route.path ? absoluteUrl(route.path, config) : null;
  const lines = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="robots" content="${effectiveRobots(route.robots ?? ROBOTS_INDEX, config)}" />`,
    description && `<meta name="description" content="${escapeHtml(description)}" />`,
    canonical && `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    `<meta property="og:site_name" content="${BRAND_TITLE}" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    description && `<meta property="og:description" content="${escapeHtml(description)}" />`,
    canonical && `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
    imageUrl && `<meta property="og:image" content="${escapeHtml(imageUrl)}" />`,
    `<meta name="twitter:card" content="${imageUrl ? 'summary_large_image' : 'summary'}" />`,
  ].filter(Boolean);
  return lines.map((line) => `    ${tag(line)}`).join('\n');
}

const PLACEHOLDER = /<!-- seo:start -->[\s\S]*<!-- seo:end -->/;

export function robotsTxt(config) {
  if (!config.indexable) return 'User-agent: *\nDisallow: /\n';
  return [
    'User-agent: *',
    ...PRIVATE_PATH_PREFIXES.map((prefix) => `Disallow: ${prefix}`),
    'Allow: /',
    '',
  ].join('\n');
}

export function staticSeoPages(config) {
  return {
    name: 'ayra:static-seo-pages',
    enforce: 'post',
    apply: 'build',
    generateBundle(_options, bundle) {
      const index = bundle['index.html'];
      if (!index || typeof index.source !== 'string' || !PLACEHOLDER.test(index.source)) {
        this.error('index.html must contain the <!-- seo:start --> … <!-- seo:end --> block');
      }
      const homeAsset = Object.values(bundle).find((file) =>
        (file.originalFileNames ?? []).some((name) => name.endsWith(HOME_IMAGE)),
      );
      const homeImage = homeAsset ? absoluteUrl(`/${homeAsset.fileName}`, config) : null;
      const template = index.source;
      const page = (head) => template.replace(PLACEHOLDER, head.trimStart());

      // Fallback for every client-rendered route: generic, never canonical. Non-indexable builds
      // publish noindex, nofollow here as well.
      const fallback = {
        title: null,
        description: staticSeoRoutes()[0].description,
        robots: config.indexable ? ROBOTS_INDEX : ROBOTS_PRIVATE,
      };
      index.source = page(headFor(fallback, config, homeImage));

      for (const route of staticSeoRoutes()) {
        if (route.path === '/') continue;
        this.emitFile({
          type: 'asset',
          fileName: `${route.path.slice(1)}.html`,
          source: page(headFor(route, config, null)),
        });
      }
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robotsTxt(config) });
    },
  };
}
