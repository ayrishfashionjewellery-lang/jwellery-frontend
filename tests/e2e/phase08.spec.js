import AxeBuilder from '@axe-core/playwright';

import { expect, hasHorizontalOverflow, test } from './fixtures.js';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

async function newViewportPage(browser, baseURL, viewport) {
  const ctx = await browser.newContext({ baseURL, viewport });
  await ctx.addInitScript(() => {
    try {
      window.sessionStorage.setItem('storefront:opening-seen', '1');
    } catch {
      // ignore storage errors
    }
  });
  const p = await ctx.newPage();
  return { ctx, p };
}

test.describe('Phase 08 — Newsletter, Editorial Footer & Complete Homepage Audit', () => {
  test('renders complete homepage sequence from Hero through Newsletter and Footer', async ({
    page,
  }) => {
    await page.goto('/');
    const ids = [
      'cinematic-hero',
      'shop-by-category',
      'new-arrivals',
      'bestsellers',
      'featured-collections',
      'shop-by-occasion',
      'art-of-gifting',
      'brand-story',
      'brand-experience',
      'lifestyle-gallery',
      'newsletter-section',
      'site-footer',
    ];
    const boxes = await Promise.all(ids.map((id) => page.getByTestId(id).boundingBox()));
    for (let i = 1; i < boxes.length; i += 1) {
      expect(boxes[i].y, `section ${ids[i]} follows ${ids[i - 1]}`).toBeGreaterThanOrEqual(
        Math.floor(boxes[i - 1].y + boxes[i - 1].height - 2),
      );
    }

    await page.getByTestId('newsletter-section').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('newsletter-section')).toHaveAttribute('data-revealed', 'true');

    await page.getByTestId('footer-wordmark').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('footer-wordmark')).toHaveAttribute('data-revealed', 'true');
  });

  test('newsletter validates invalid input and previews confirmation cleanly', async ({ page }) => {
    await page.goto('/');
    const section = page.getByTestId('newsletter-section');
    await section.scrollIntoViewIfNeeded();

    const email = section.getByLabel('Email address');
    const submit = section.getByRole('button', { name: 'Subscribe' });

    await submit.click();
    await expect(section.getByRole('alert')).toContainText('Please enter your email address');

    await email.fill('invalid-email');
    await submit.click();
    await expect(section.getByRole('alert')).toContainText('valid email address');

    await email.fill('reader@example.com');
    await submit.click();
    await expect(section.getByRole('status')).toContainText('subscriptions are not connected yet');
  });

  test('footer displays 4 desktop columns, the official logo band, and mobile accordions', async ({
    browser,
    baseURL,
  }, info) => {
    test.skip(info.project.name !== 'desktop-1440', 'Cross-viewport footer check');

    // Desktop 1440
    {
      const { ctx, p } = await newViewportPage(browser, baseURL, { width: 1440, height: 900 });
      await p.goto('/');
      const footer = p.getByTestId('site-footer');
      await footer.scrollIntoViewIfNeeded();

      await expect(footer.getByRole('navigation', { name: 'Footer navigation' })).toBeVisible();
      await expect(footer.getByTestId('footer-mobile-accordions')).toHaveCount(0);

      const wordmark = footer.getByTestId('footer-wordmark');
      await wordmark.scrollIntoViewIfNeeded();
      await expect(wordmark).toHaveAttribute('data-revealed', 'true');
      // The official artwork, loaded and undistorted (1068 × 696).
      const logo = wordmark.getByRole('img', { name: 'AYRISH JEWELS' });
      await expect.poll(() => logo.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
      const box = await logo.boundingBox();
      expect(box.width / box.height).toBeCloseTo(1068 / 696, 1);

      await footer.getByRole('button', { name: /Back to top/i }).click();
      await expect
        .poll(() => p.evaluate(() => window.scrollY), { timeout: 4000 })
        .toBeLessThan(120);
      await ctx.close();
    }

    // Mobile 430, 390, 375 + 320 accordions & keyboard navigation
    for (const width of [430, 390, 375, 320]) {
      const { ctx, p } = await newViewportPage(browser, baseURL, { width, height: 844 });
      await p.goto('/');
      const footer = p.getByTestId('site-footer');
      await footer.scrollIntoViewIfNeeded();

      const accordions = footer.getByTestId('footer-mobile-accordions');
      await expect(accordions).toBeVisible();
      const firstBtn = accordions.getByRole('button', { name: 'Collections' });
      await expect(firstBtn).toHaveAttribute('aria-expanded', 'false');
      await firstBtn.focus();
      await p.keyboard.press('Enter');
      await expect(firstBtn).toHaveAttribute('aria-expanded', 'true');
      await expect(accordions.getByRole('link', { name: 'Signature Collection' })).toBeVisible();

      expect(await hasHorizontalOverflow(p)).toBe(false);
      await ctx.close();
    }
  });

  test('complete homepage performance, image integrity, accessibility, and overflow audit', async ({
    browser,
    baseURL,
  }, info) => {
    test.skip(info.project.name !== 'desktop-1440', 'Full homepage audit runs once cleanly');
    test.setTimeout(90_000);

    for (const width of [320, 375, 390, 430, 480, 768, 1024, 1280, 1440, 1920]) {
      const { ctx, p } = await newViewportPage(browser, baseURL, { width, height: 900 });
      const consoleErrors = [];
      p.on('pageerror', (err) => consoleErrors.push(err.message));

      await p.addInitScript(() => {
        window.__totalCls = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (!entry.hadRecentInput) window.__totalCls += entry.value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
      });

      await p.goto('/');
      await p.evaluate(() => document.fonts.ready);

      // Scroll full page gently to settle all IntersectionObservers & verify lazy images load cleanly
      await p.evaluate(async () => {
        const step = window.innerHeight * 0.85;
        for (let y = 0; y <= document.body.scrollHeight; y += step) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 90));
        }
      });
      await p.waitForTimeout(900);

      expect(await hasHorizontalOverflow(p), `overflow at ${width}px`).toBe(false);
      const cls = await p.evaluate(() => window.__totalCls);
      expect(cls, `CLS below 0.05 at ${width}px`).toBeLessThan(0.05);
      expect(consoleErrors, `runtime errors at ${width}px`).toEqual([]);

      const brokenImgs = await p.evaluate(() =>
        [...document.querySelectorAll('img')]
          .filter((img) => img.complete && img.naturalWidth === 0)
          .map((img) => img.src),
      );
      expect(brokenImgs, `broken images at ${width}px`).toEqual([]);

      if (width === 1440 || width === 390) {
        if (width === 390) {
          await p.getByRole('button', { name: 'Collections' }).click();
          await p.waitForTimeout(350);
        }
        const results = await new AxeBuilder({ page: p })
          .include('#newsletter')
          .include('#site-footer')
          .withTags(WCAG_TAGS)
          .analyze();
        expect(results.violations, `Phase 08 axe violations at ${width}px`).toEqual([]);
      }

      await ctx.close();
    }
  });

  test('keyboard focus traverses newsletter and footer links with visible focus rings and landmark hygiene', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-1440', 'Desktop keyboard traversal check');
    await page.goto('/');

    const newsletter = page.getByTestId('newsletter-section');
    await newsletter.scrollIntoViewIfNeeded();
    const input = newsletter.getByLabel('Email address');
    await input.focus();
    await expect(input).toBeFocused();
    await expect(input).toHaveCSS('outline-style', /solid/);

    await page.keyboard.press('Tab');
    await expect(newsletter.getByRole('button', { name: 'Subscribe' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(newsletter.getByRole('link', { name: 'Privacy Policy' })).toBeFocused();

    await page.keyboard.press('Tab');
    const footer = page.getByTestId('site-footer');
    await expect(footer.getByRole('link', { name: 'New Arrivals' })).toBeFocused();
    const linkFocusOutline = await page.evaluate(
      () => getComputedStyle(document.activeElement).outlineColor,
    );
    expect(linkFocusOutline).not.toBe('rgb(48, 42, 36)');

    const landmarks = await page.evaluate(() => ({
      banners: document.querySelectorAll('header, [role="banner"]').length,
      mains: document.querySelectorAll('main, [role="main"]').length,
      contentinfos: document.querySelectorAll('footer, [role="contentinfo"]').length,
      h1s: document.querySelectorAll('h1').length,
    }));
    expect(landmarks).toEqual({ banners: 1, mains: 1, contentinfos: 1, h1s: 1 });
  });
});
