/**
 * Opening experience (first homepage load of a session): lifecycle, accessibility, handover into
 * the hero, and layout safety. Hero media uses the SYNTHETIC test clip (`?hero-media=test`) so
 * playback is asserted on real decoding without depending on proprietary codecs.
 */
import { fileURLToPath } from 'node:url';

import AxeBuilder from '@axe-core/playwright';

import { expect, hasHorizontalOverflow, test } from './fixtures.js';

test.use({ openingIntro: true });

const MEDIA_DIR = fileURLToPath(new URL('../fixtures/media/', import.meta.url));
const REVEALED = 'polygon(100% 0%, 0% 0%, 0% 100%, 100% 100%)';

const overlay = (page) => page.getByTestId('opening-experience');
const hero = (page) => page.getByTestId('cinematic-hero');

async function serveTestMedia(page) {
  await page.route('**/__hero-test-media/*', (route) =>
    route.fulfill({
      path: `${MEDIA_DIR}${route.request().url().split('/').pop()}`,
      contentType: 'video/webm',
    }),
  );
}

async function videoTime(page) {
  return page.evaluate(
    () => document.querySelector('[data-testid="hero-video"]')?.currentTime ?? 0,
  );
}

async function expectSiteRestored(page) {
  await expect(overlay(page)).toHaveCount(0);
  await expect(hero(page)).toHaveAttribute('data-held', 'false');
  const state = await page.evaluate(() => ({
    overflow: document.body.style.overflow,
    inert: [...document.body.children].some((node) => node.hasAttribute('inert')),
    headerTransform: document.querySelector('[data-testid="site-header"]').style.transform,
  }));
  expect(state).toEqual({ overflow: '', inert: false, headerTransform: '' });
}

test.describe('opening experience', () => {
  test.beforeEach(async ({ page }) => {
    await serveTestMedia(page);
  });

  test('plays on the first homepage load, covers the site, then hands over to the hero', async ({
    page,
  }) => {
    test.setTimeout(60_000); // the full ≈11.5s cinematic opening, then the hero entrance
    await page.goto('/?hero-media=test');
    const dialog = page.getByRole('dialog', { name: /opening/ });
    await expect(dialog).toBeVisible();
    await expect(page.getByRole('button', { name: 'Skip intro' })).toBeFocused();

    // Covered: background inert, scroll locked, hero held (video waiting, carousel not running).
    const covered = await page.evaluate(() => ({
      rootInert: document.getElementById('root').hasAttribute('inert'),
      overflow: document.body.style.overflow,
    }));
    expect(covered).toEqual({ rootInert: true, overflow: 'hidden' });
    await expect(hero(page)).toHaveAttribute('data-held', 'true');
    expect(await videoTime(page)).toBe(0);

    // Decorative counter and wordmark are hidden from assistive technology.
    await expect(page.getByTestId('opening-wordmark').locator('..')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    await expect(page.getByTestId('opening-wordmark').locator('span')).toHaveCount(13);
    await expect(page.getByTestId('opening-descriptor')).toHaveCount(0);
    await expect(page.locator('[data-slot]')).toHaveCount(7);

    // Every photograph is revealed right → left before the handover.
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            [...document.querySelectorAll('[data-slot]')].map((n) => n.style.clipPath),
          ),
        { timeout: 12_000 },
      )
      .toEqual(Array(7).fill(REVEALED));

    await expect(overlay(page)).toHaveCount(0, { timeout: 15_000 });
    await expectSiteRestored(page);
    await expect.poll(() => videoTime(page)).toBeGreaterThan(0.2);
    await expect(hero(page)).toHaveAttribute('data-entrance-complete', 'true', { timeout: 6000 });
    // The hero's own brand veil does not repeat the introduction.
    await expect(page.getByTestId('brand-introduction')).toHaveCount(0);
  });

  test('Skip intro stops it immediately, restores the page and starts the hero', async ({
    page,
  }) => {
    await page.goto('/?hero-media=test');
    await expect(overlay(page)).toBeVisible();
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await expectSiteRestored(page);
    await expect.poll(() => videoTime(page)).toBeGreaterThan(0.2);
    expect(
      await page.evaluate(() => document.activeElement?.closest('[data-testid]') === null),
    ).toBe(true);
  });

  test('the overlay has no WCAG violations while it plays', async ({ page }) => {
    await page.goto('/?hero-media=test');
    await expect(overlay(page)).toBeVisible();
    const { violations } = await new AxeBuilder({ page })
      .include('[data-testid="opening-experience"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });

  test('Escape skips the intro', async ({ page }) => {
    await page.goto('/?hero-media=test');
    await expect(overlay(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expectSiteRestored(page);
  });

  test('never replays: refresh and internal navigation in the same session', async ({ page }) => {
    await page.goto('/?hero-media=test');
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await expect(overlay(page)).toHaveCount(0);

    await page.reload();
    await expect(hero(page)).toBeVisible();
    await expect(overlay(page)).toHaveCount(0);

    await page.goto('/design-system-missing-route');
    await page.getByRole('link', { name: /home/i }).first().click();
    await expect(hero(page)).toBeVisible();
    await expect(overlay(page)).toHaveCount(0);
  });

  test('does not play when the session starts on another page', async ({ page }) => {
    await page.goto('/not-a-real-page');
    await page.getByRole('link', { name: /home/i }).first().click();
    await expect(hero(page)).toBeVisible();
    await expect(overlay(page)).toHaveCount(0);
    await expect(hero(page)).toHaveAttribute('data-held', 'false');
  });

  test('reduced motion bypasses the sequence entirely', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?hero-media=test');
    await expect(hero(page)).toBeVisible();
    await expect(overlay(page)).toHaveCount(0);
    await expect(hero(page)).toHaveAttribute('data-held', 'false');
  });

  test('no layout shift, no horizontal overflow at any width while it plays', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-1440', 'Widths are swept in the desktop project.');
    test.setTimeout(200_000); // seven full plays of the ≈11.5s opening
    for (const width of [1920, 1440, 1280, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: width < 768 ? 800 : 900 });
      if (page.url().startsWith('http')) await page.evaluate(() => window.sessionStorage.clear());
      await page.goto('/?hero-media=test');
      await page.evaluate(() => {
        window.__cls = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (!entry.hadRecentInput) window.__cls += entry.value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
      });
      await expect(overlay(page)).toBeVisible();
      // The "%" column and the counter stay inside the viewport.
      const counterRight = await page
        .getByTestId('opening-counter')
        .evaluate((node) => node.getBoundingClientRect().right);
      expect(counterRight, `counter at ${width}px`).toBeLessThanOrEqual(width);
      expect(await hasHorizontalOverflow(page), `overflow at ${width}px`).toBe(false);
      await expect(overlay(page)).toHaveCount(0, { timeout: 15_000 });
      expect(await hasHorizontalOverflow(page), `overflow after at ${width}px`).toBe(false);
      expect(await page.evaluate(() => window.__cls), `CLS at ${width}px`).toBeLessThan(0.05);
    }
  });
});
