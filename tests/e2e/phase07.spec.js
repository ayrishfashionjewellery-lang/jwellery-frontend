import AxeBuilder from '@axe-core/playwright';

import { expect, hasHorizontalOverflow, test } from './fixtures.js';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

/**
 * Customer Trust pillars slide up 0.9rem with a staggered transition (150ms + index × 80ms delay,
 * 620ms each) once the section reports `data-revealed="true"`. Positions are only final when
 * every pillar has no running transition and its computed transform is back to `none`, so layout
 * assertions wait for exactly that instead of a fixed delay.
 */
async function waitForTrustReveal(trust) {
  await expect(trust).toHaveAttribute('data-revealed', 'true');
  await expect
    .poll(() =>
      trust
        .locator('li')
        .evaluateAll((els) =>
          els.every(
            (el) => el.getAnimations().length === 0 && getComputedStyle(el).transform === 'none',
          ),
        ),
    )
    .toBe(true);
}

test.describe('Phase 07 — Brand Story, Customer Trust & Lifestyle Gallery', () => {
  test('renders exact complete homepage sequence from Hero through Lifestyle Gallery', async ({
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
    ];
    const boxes = await Promise.all(ids.map((id) => page.getByTestId(id).boundingBox()));
    for (let i = 1; i < boxes.length; i += 1) {
      expect(boxes[i].y, `section ${ids[i]} follows ${ids[i - 1]}`).toBeGreaterThanOrEqual(
        Math.floor(boxes[i - 1].y + boxes[i - 1].height - 2),
      );
    }

    for (const testId of ['brand-story', 'brand-experience', 'lifestyle-gallery']) {
      const section = page.getByTestId(testId);
      await section.scrollIntoViewIfNeeded();
      await expect(section).toHaveAttribute('data-revealed', 'true');
    }

    // Single-run entrance: scrolling back up must keep sections revealed
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(150);
    for (const testId of ['brand-story', 'brand-experience', 'lifestyle-gallery']) {
      await expect(page.getByTestId(testId)).toHaveAttribute('data-revealed', 'true');
    }

    const imgs = await page
      .locator('#brand-story img, #lifestyle-gallery img')
      .evaluateAll((list) => list.map((img) => ({ complete: img.complete, w: img.naturalWidth })));
    expect(imgs.length).toBe(5);
    for (const img of imgs) {
      expect(img.complete).toBe(true);
      expect(img.w).toBeGreaterThan(0);
    }
  });

  test('Brand Story displays inset 52-55% photography split and navigates cleanly', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-1440', 'Desktop Brand Story composition check');
    await page.goto('/');
    const section = page.getByTestId('brand-story');
    await section.scrollIntoViewIfNeeded();
    await expect(section).toHaveAttribute('data-revealed', 'true');

    const metrics = await section.evaluate((el) => {
      const fig = el.querySelector('figure').getBoundingClientRect();
      const copy = el
        .querySelector('h2')
        .closest('div[class]')
        .parentElement.parentElement.getBoundingClientRect();
      return {
        sideBySide: copy.left > fig.right - 2,
        mediaShare: fig.width / (fig.width + copy.width),
        aspectRatio: fig.width / fig.height,
      };
    });

    expect(metrics.sideBySide).toBe(true);
    expect(metrics.mediaShare).toBeGreaterThan(0.5);
    expect(metrics.mediaShare).toBeLessThan(0.6);
    expect(metrics.aspectRatio).toBeCloseTo(0.75, 1);

    await section.getByRole('link', { name: /Discover Our Story/i }).click();
    await expect(page).toHaveURL(/\/story$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Beauty in Every Detail.' }),
    ).toBeVisible();
    await expect(page.getByText('Our Brand Story').first()).toBeVisible();
  });

  test('Customer Trust arranges 4 pillars horizontally on desktop and 2-col on tablet/mobile', async ({
    browser,
    baseURL,
  }, info) => {
    test.skip(info.project.name !== 'desktop-1440', 'Cross-viewport Brand Experience check');

    {
      const ctx = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
      const p = await ctx.newPage();
      await p.goto('/');
      const trust = p.getByTestId('brand-experience');
      await trust.scrollIntoViewIfNeeded();
      await waitForTrustReveal(trust);

      const boxes = await trust.locator('li').evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { x: Math.round(r.x), y: Math.round(r.y) };
        }),
      );
      expect(boxes).toHaveLength(4);
      expect(new Set(boxes.map((b) => b.y)).size).toBe(1);
      expect(boxes[3].x).toBeGreaterThan(boxes[2].x);

      await trust.getByRole('link', { name: /Quality & Materials/i }).click();
      await expect(p).toHaveURL(/\/care$/);
      await expect(
        p.getByRole('heading', { level: 1, name: /Quality, Materials & Care/i }),
      ).toBeVisible();
      await ctx.close();
    }

    for (const width of [768, 390]) {
      const ctx = await browser.newContext({ baseURL, viewport: { width, height: 900 } });
      const p = await ctx.newPage();
      await p.goto('/');
      const trust = p.getByTestId('brand-experience');
      await trust.scrollIntoViewIfNeeded();
      await waitForTrustReveal(trust);
      const rows = await trust
        .locator('li')
        .evaluateAll(
          (els) => new Set(els.map((el) => Math.round(el.getBoundingClientRect().y))).size,
        );
      expect(rows, `2-row 2-column layout at ${width}px`).toBe(2);
      await ctx.close();
    }
  });

  test('Lifestyle Gallery displays 4 columns on desktop/tablet, swipe strip on mobile, and stable hover', async ({
    browser,
    baseURL,
  }, info) => {
    test.skip(info.project.name !== 'desktop-1440', 'Cross-viewport Lifestyle Gallery check');
    // Seven independent viewport contexts share the test budget.
    test.setTimeout(60_000);

    for (const width of [1440, 1280, 1024, 768]) {
      const ctx = await browser.newContext({ baseURL, viewport: { width, height: 900 } });
      const p = await ctx.newPage();
      await p.goto('/');
      const gallery = p.getByTestId('lifestyle-gallery');
      await gallery.scrollIntoViewIfNeeded();
      await expect(gallery).toHaveAttribute('data-revealed', 'true');

      const metrics = await gallery.locator('ul > li').evaluateAll((els) => ({
        rows: new Set(els.map((el) => Math.round(el.getBoundingClientRect().y))).size,
        count: els.length,
      }));
      expect(metrics.count).toBe(4);
      expect(metrics.rows, `4 images across on ${width}px`).toBe(1);

      if (width === 1440) {
        const beforeH = (await gallery.boundingBox()).height;
        await gallery.locator('ul a').first().hover();
        await p.waitForTimeout(450);
        expect((await gallery.boundingBox()).height).toBeCloseTo(beforeH, 0);
      }

      await ctx.close();
    }

    for (const width of [480, 390, 320]) {
      const ctx = await browser.newContext({
        baseURL,
        viewport: { width, height: 844 },
        hasTouch: true,
      });
      const p = await ctx.newPage();
      await p.goto('/');
      const gallery = p.getByTestId('lifestyle-gallery');
      await gallery.scrollIntoViewIfNeeded();
      await expect(gallery).toHaveAttribute('data-revealed', 'true');

      const scrollInfo = await gallery.locator('ul').evaluate((ul) => {
        const cards = [...ul.children];
        const visibleRatio = cards.filter((c) => {
          const r = c.getBoundingClientRect();
          return r.right > 8 && r.left < window.innerWidth - 8;
        }).length;
        const firstCardWidth = cards[0].getBoundingClientRect().width;
        const before = ul.scrollLeft;
        ul.scrollBy({ left: 180, behavior: 'instant' });
        return {
          scrollable: ul.scrollWidth > ul.clientWidth,
          visibleRatio,
          approxVisible: window.innerWidth / firstCardWidth,
          scrolled: ul.scrollLeft > before,
        };
      });

      expect(scrollInfo.scrollable).toBe(true);
      expect(scrollInfo.scrolled).toBe(true);
      expect(scrollInfo.approxVisible).toBeGreaterThanOrEqual(1.55);
      expect(scrollInfo.approxVisible).toBeLessThanOrEqual(2.35);
      expect(await hasHorizontalOverflow(p)).toBe(false);
      await ctx.close();
    }
  });

  test('Reduced motion keeps Phase 07 sections crisp and visible immediately', async ({
    browser,
    baseURL,
  }, info) => {
    test.skip(info.project.name !== 'desktop-1440', 'Reduced-motion verification');
    const ctx = await browser.newContext({
      baseURL,
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'reduce',
    });
    const p = await ctx.newPage();
    await p.goto('/');
    for (const id of ['brand-story', 'brand-experience', 'lifestyle-gallery']) {
      await expect(p.getByTestId(id)).toHaveAttribute('data-revealed', 'true');
    }
    await ctx.close();
  });

  test('Phase 07 passes axe accessibility scans and has zero horizontal overflow across viewports', async ({
    browser,
    baseURL,
  }, info) => {
    test.skip(info.project.name !== 'desktop-1440', 'Comprehensive viewport + axe verification');

    for (const width of [320, 390, 480, 768, 1024, 1280, 1440, 1920]) {
      const ctx = await browser.newContext({ baseURL, viewport: { width, height: 900 } });
      const p = await ctx.newPage();
      await p.goto('/');
      for (const id of ['brand-story', 'brand-experience', 'lifestyle-gallery']) {
        await p.getByTestId(id).scrollIntoViewIfNeeded();
      }
      await p.waitForTimeout(300);
      expect(await hasHorizontalOverflow(p), `no horizontal overflow at ${width}px`).toBe(false);

      if (width === 1440 || width === 390) {
        const results = await new AxeBuilder({ page: p })
          .include('#brand-story')
          .include('#brand-experience')
          .include('#lifestyle-gallery')
          .withTags(WCAG_TAGS)
          .analyze();
        expect(results.violations, `axe violations at ${width}px`).toEqual([]);
      }

      await ctx.close();
    }
  });
});
