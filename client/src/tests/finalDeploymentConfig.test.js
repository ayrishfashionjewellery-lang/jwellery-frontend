import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

import { describe, expect, it } from 'vitest';

import { PRIVATE_PATH_PREFIXES, staticSeoRoutes } from '../seo/routeSeo.js';

/**
 * Storefront deployment configuration (`client/vercel.json`), reconciled in the final commerce
 * integration. Vercel serves an existing file before applying rewrites, and with `cleanUrls`
 * the rewrite destination must not carry `.html` (Vercel `vercel.json` documentation). The
 * fallback is `/spa` (`spa.html`): the homepage document stays on `/` and is not reused for
 * client routes, so those routes do not inherit the homepage canonical. Source patterns here
 * are plain anchored regular expressions, so they are checked as such.
 */
const config = JSON.parse(readFileSync(resolve(process.cwd(), 'vercel.json'), 'utf8'));
const pattern = (source) => new RegExp(`^${source}$`);
const headersFor = (path) =>
  Object.fromEntries(
    config.headers
      .filter(({ source }) => pattern(source).test(path))
      .flatMap(({ headers }) => headers.map(({ key, value }) => [key, value])),
  );

describe('client vercel.json', () => {
  it('serves static route HTML by clean URL and falls back to the SPA shell without .html', () => {
    expect(config.cleanUrls).toBe(true);
    expect(config.trailingSlash).toBe(false);
    expect(config.rewrites).toHaveLength(2);
    const [apiProxy, fallback] = config.rewrites;
    expect(apiProxy.source).toBe('/api/(.*)');
    expect(apiProxy.destination).toBe('https://jwellery-backend-theta.vercel.app/api/$1');
    expect(fallback.destination).toBe('/spa');
    const spa = pattern(fallback.source);
    for (const path of ['/', '/shop/rings', '/products/a-b', '/account/orders/x', '/apiary']) {
      expect(spa.test(path), path).toBe(true);
    }
    // Static route documents exist as files (`<route>.html`) and win over the rewrite.
    for (const route of staticSeoRoutes().filter((entry) => entry.path !== '/')) {
      expect(route.path).toMatch(/^\/[a-z0-9-/]+$/);
    }
  });

  it('never answers API or hashed asset paths with the SPA shell', () => {
    const spa = pattern(config.rewrites[1].source);
    for (const path of [
      '/api',
      '/api/',
      '/api/v1/me/cart',
      '/api/v1/auth/session',
      '/assets/x.js',
    ]) {
      expect(spa.test(path), path).toBe(false);
    }
  });

  it('proxies /api/* server-side to the deployed backend while keeping browser CSP connect-src self', () => {
    expect(config.rewrites[0]).toEqual({
      source: '/api/(.*)',
      destination: 'https://jwellery-backend-theta.vercel.app/api/$1',
    });
    expect(headersFor('/')['Content-Security-Policy']).toContain("connect-src 'self'");
  });

  it('sends the security headers on every path and limits Google CSP/COOP to storefront documents', () => {
    for (const path of [
      '/',
      '/shop',
      '/bag',
      '/account/sign-in',
      '/account/register',
      '/account/profile',
    ]) {
      const headers = headersFor(path);
      expect(headers['Content-Security-Policy']).toContain("frame-ancestors 'none'");
      expect(headers['Content-Security-Policy']).toContain('https://apis.google.com');
      expect(headers['Content-Security-Policy']).toContain(
        'https://identitytoolkit.googleapis.com',
      );
      expect(headers['Content-Security-Policy']).toContain('https://securetoken.googleapis.com');
      expect(headers['Content-Security-Policy']).toContain('https://ayra-jwellery.firebaseapp.com');
      expect(headers['X-Content-Type-Options']).toBe('nosniff');
      expect(headers['X-Frame-Options']).toBe('DENY');
      expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
      expect(headers['Cross-Origin-Opener-Policy']).toBe('same-origin-allow-popups');
    }
    for (const strictPath of [
      '/admin',
      '/admin/login',
      '/admin/products',
      '/AdMiN/login',
      '/api/v1/health',
      '/assets/x.js',
    ]) {
      const headers = headersFor(strictPath);
      expect(headers['Cross-Origin-Opener-Policy']).toBe('same-origin');
      expect(headers['Content-Security-Policy']).toContain("script-src 'self';");
      expect(headers['Content-Security-Policy']).toContain("connect-src 'self';");
      expect(headers['Content-Security-Policy']).not.toContain('googleapis.com');
      expect(headers['Content-Security-Policy']).not.toContain('firebaseapp.com');
    }
    expect(headersFor('/assets/index-abc.js')['Cache-Control']).toContain('immutable');
  });

  it('marks private commerce and account routes no-store and noindex, and only those', () => {
    for (const path of ['/account', '/account/orders/1', '/bag', '/wishlist', '/checkout']) {
      expect(headersFor(path)['Cache-Control'], path).toBe('no-store');
      expect(headersFor(path)['X-Robots-Tag'], path).toBe('noindex, nofollow');
    }
    for (const prefix of PRIVATE_PATH_PREFIXES) {
      expect(headersFor(prefix)['X-Robots-Tag'], prefix).toBe('noindex, nofollow');
    }
    for (const path of ['/', '/shop', '/bagels', '/accounting', '/products/bag-charm']) {
      expect(headersFor(path)['Cache-Control'], path).toBeUndefined();
      expect(headersFor(path)['X-Robots-Tag'], path).toBeUndefined();
    }
  });
});
