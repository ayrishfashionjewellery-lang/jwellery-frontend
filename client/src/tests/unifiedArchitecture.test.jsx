import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { apiClient as adminApiClient } from '@jewellery/admin/apiClient';
import { render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { robotsTxt } from '../../build/storefrontBuild.mjs';
import { collectSitemapUrls } from '../../scripts/generate-sitemap.mjs';
import { routes } from '../routes/routes.jsx';
import { isPrivatePath, staticSeoRoutes } from '../seo/routeSeo.js';
import { createHttpClient } from '../services/http/httpClient.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const clientRoot = resolve(__dirname, '../..');
const frontendRoot = resolve(clientRoot, '..');

describe('Unified Frontend Architecture', () => {
  it('routes /admin/* lazily without storefront chrome while keeping customer routes intact', async () => {
    const adminRoute = routes[0].children.find((child) => child.path === 'admin/*');
    expect(adminRoute).toBeDefined();
    expect(typeof adminRoute.lazy).toBe('function');

    // Mock unauthenticated admin session lookup so /admin fails closed to /admin/login.
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: { customer: null } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    try {
      const router = createMemoryRouter(routes, { initialEntries: ['/admin/products'] });
      const { container } = render(<RouterProvider router={router} />);

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/admin/login');
      });
      expect(
        await screen.findByRole('button', { name: 'Log in' }),
      ).toBeInTheDocument();
      expect(container.querySelector('[data-ayra-admin]')).not.toBeNull();
      expect(screen.queryByRole('banner')).toBeNull();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('sends X-Ayra-Session: admin only from adminApiClient and never from customer httpClient', async () => {
    const fetchSpy = vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({ success: true, data: { customer: null }, requestId: 'req-1' }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
    );
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy;
    try {
      await adminApiClient.get('/auth/session');
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/v1/auth/session',
        expect.objectContaining({
          headers: expect.objectContaining({ 'X-Ayra-Session': 'admin' }),
        }),
      );
    } finally {
      globalThis.fetch = originalFetch;
    }

    const customerClient = createHttpClient({ fetchImpl: fetchSpy });
    fetchSpy.mockClear();
    await customerClient.get('/auth/session', { headers: { 'X-Ayra-Session': 'admin' } });
    const [, customerInit] = fetchSpy.mock.calls[0];
    expect(customerInit.headers['X-Ayra-Session']).toBeUndefined();
  });

  it('excludes /admin from robots.txt, sitemap, and static SEO while marking it private', async () => {
    expect(isPrivatePath('/admin')).toBe(true);
    expect(isPrivatePath('/admin/products')).toBe(true);
    expect(staticSeoRoutes().some((r) => r.path.startsWith('/admin'))).toBe(false);

    const robots = robotsTxt({
      origin: 'https://jwellery-frontend-azure.vercel.app',
      indexable: true,
    });
    expect(robots).toContain('Disallow: /admin\n');

    const sitemapUrls = await collectSitemapUrls({
      origin: 'https://jwellery-frontend-azure.vercel.app',
      api: 'https://jwellery-backend-theta.vercel.app/api/v1',
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({ data: { items: [] }, meta: { totalItems: 0, hasNextPage: false } }),
      }),
    });
    expect(sitemapUrls.some((url) => url.includes('/admin'))).toBe(false);
  });

  it('keeps /api proxy before SPA fallback and sets noindex + no-store on /admin in Vercel configs', () => {
    for (const relPath of ['vercel.json', 'client/vercel.json']) {
      const cfg = JSON.parse(readFileSync(resolve(frontendRoot, relPath), 'utf8'));
      const apiIndex = cfg.rewrites.findIndex((r) => r.source === '/api/(.*)');
      const spaIndex = cfg.rewrites.findIndex((r) => r.destination === '/index');
      expect(apiIndex).toBeGreaterThanOrEqual(0);
      expect(spaIndex).toBeGreaterThan(apiIndex);

      const hasExactNoStore = cfg.headers.some(
        (h) =>
          h.source.includes('admin') &&
          !h.source.includes('(.*)') &&
          h.headers.some((kv) => kv.key === 'X-Robots-Tag' && kv.value === 'noindex, nofollow') &&
          h.headers.some((kv) => kv.key === 'Cache-Control' && kv.value === 'no-store'),
      );
      const hasWildcardNoStore = cfg.headers.some(
        (h) =>
          h.source.includes('admin') &&
          h.source.includes('(.*)') &&
          h.headers.some((kv) => kv.key === 'X-Robots-Tag' && kv.value === 'noindex, nofollow') &&
          h.headers.some((kv) => kv.key === 'Cache-Control' && kv.value === 'no-store'),
      );
      expect(hasExactNoStore).toBe(true);
      expect(hasWildcardNoStore).toBe(true);
    }
  });

  it('keeps built UnifiedAdminApp chunks out of initial dist/index.html when dist exists', () => {
    const distDir = resolve(clientRoot, 'dist');
    if (!existsSync(resolve(distDir, 'index.html'))) return;
    const html = readFileSync(resolve(distDir, 'index.html'), 'utf8');
    const assets = readdirSync(resolve(distDir, 'assets'));
    const adminJs = assets.find((f) => /^UnifiedAdminApp-.*\.js$/.test(f));
    const adminCss = assets.find((f) => /^UnifiedAdminApp-.*\.css$/.test(f));
    expect(adminJs).toBeTruthy();
    expect(adminCss).toBeTruthy();
    expect(html).not.toContain(adminJs);
    expect(html).not.toContain(adminCss);
  });
});
