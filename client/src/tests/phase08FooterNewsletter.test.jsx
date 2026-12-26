import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, matchRoutes, MemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NewsletterSection } from '../components/homepage';
import { SiteFooter } from '../components/layout';
import { MotionProvider } from '../components/motion';
import { footerConfig } from '../config/footer.js';
import { routes } from '../routes/routes.jsx';

describe('Phase 08 — Newsletter, Editorial Footer & Wordmark', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates empty, invalid, and preview-submitted newsletter emails honestly', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <MotionProvider>
          <NewsletterSection />
        </MotionProvider>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { level: 2, name: /Letters from the House\./i }),
    ).toBeTruthy();
    const input = screen.getByLabelText(/Email address/i);
    const submit = screen.getByRole('button', { name: /Subscribe/i });

    await user.click(submit);
    expect(screen.getByRole('alert').textContent).toMatch(/Please enter your email address/i);
    expect(input.getAttribute('aria-invalid')).toBe('true');

    await user.type(input, 'not-an-email');
    await user.click(submit);
    expect(screen.getByRole('alert').textContent).toMatch(/valid email address/i);

    await user.clear(input);
    await user.type(input, 'patron@example.com');
    await user.click(submit);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status').textContent).toMatch(/subscriptions are not connected/i);
    expect(screen.getByRole('link', { name: /Privacy Policy/i }).getAttribute('href')).toBe(
      '/privacy',
    );
  });

  it('renders four editorial footer link columns on desktop without duplicate mobile accordions', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    render(
      <MemoryRouter>
        <MotionProvider>
          <SiteFooter />
        </MotionProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('contentinfo')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: /Footer navigation/i })).toBeTruthy();
    expect(screen.queryByTestId('footer-mobile-accordions')).toBeNull();
    expect(screen.getByTestId('footer-wordmark').querySelector('img')).toHaveAttribute(
      'alt',
      'AYRISH JEWELS',
    );
    expect(screen.queryByRole('banner')).toBeNull();
  });

  it('switches footer navigation into accessible WAI-ARIA accordions on mobile viewports', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      matches: query === '(max-width: 767px)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    render(
      <MemoryRouter>
        <MotionProvider>
          <SiteFooter />
        </MotionProvider>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('footer-mobile-accordions')).toBeTruthy();
    const collectionsBtn = screen.getByRole('button', { name: 'Collections' });
    expect(collectionsBtn.getAttribute('aria-expanded')).toBe('false');

    await user.click(collectionsBtn);
    expect(collectionsBtn.getAttribute('aria-expanded')).toBe('true');
  });

  it('resolves every configured footer navigation and legal link to a real page', async () => {
    const allLinks = [...footerConfig.columns.flatMap((c) => c.links), ...footerConfig.legalLinks];
    for (const { to } of allLinks) {
      const matches = matchRoutes(routes, to);
      const leaf = matches?.at(-1)?.route;
      expect(leaf?.path, `footer link ${to}`).not.toBe('*');
      expect(leaf, `footer link ${to}`).toBeTruthy();
    }

    for (const [path, heading] of [
      ['/privacy', /Privacy Policy/i],
      ['/terms', /Terms of Use/i],
      ['/cookies', /Cookie Preferences/i],
      ['/accessibility', /Accessibility Statement/i],
    ]) {
      // Data router, as in production (the storefront layout mounts ScrollRestoration).
      const router = createMemoryRouter(routes, { initialEntries: [path] });
      const { unmount } = render(
        <MotionProvider>
          <RouterProvider router={router} />
        </MotionProvider>,
      );
      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeTruthy();
      unmount();
    }
  });
});
