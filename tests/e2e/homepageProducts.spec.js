import AxeBuilder from '@axe-core/playwright';

import { expect, hasHorizontalOverflow, test } from './fixtures.js';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

test.describe('Phase 05 — New Arrivals & Bestsellers', () => {
  test('renders exact homepage section order and reveals smoothly on scroll', async ({ page }) => {
    await page.goto('/');
    const hero = page.getByTestId('cinematic-hero');
    const categories = page.getByTestId('shop-by-category');
    const newArrivals = page.getByTestId('new-arrivals');
    const bestsellers = page.getByTestId('bestsellers');

    const boxes = await Promise.all([
      hero.boundingBox(),
      categories.boundingBox(),
      newArrivals.boundingBox(),
      bestsellers.boundingBox(),
    ]);
    expect(boxes[1].y).toBeGreaterThanOrEqual(Math.floor(boxes[0].y + boxes[0].height - 2));
    expect(boxes[2].y).toBeGreaterThanOrEqual(Math.floor(boxes[1].y + boxes[1].height - 2));
    expect(boxes[3].y).toBeGreaterThanOrEqual(Math.floor(boxes[2].y + boxes[2].height - 2));

    await newArrivals.scrollIntoViewIfNeeded();
    await expect(newArrivals).toHaveAttribute('data-revealed', 'true');
    await expect(
      newArrivals.getByRole('heading', { level: 2, name: 'New & Noteworthy.' }),
    ).toBeVisible();

    await bestsellers.scrollIntoViewIfNeeded();
    await expect(bestsellers).toHaveAttribute('data-revealed', 'true');
    await expect(
      bestsellers.getByRole('heading', { level: 2, name: 'Forever Favourites.' }),
    ).toBeVisible();

    // Ensure all lazy product & campaign images decode properly
    const imgs = await page
      .locator('#new-arrivals img, #bestsellers img')
      .evaluateAll((list) =>
        list.map((img) => ({ complete: img.complete, w: img.naturalWidth, h: img.naturalHeight })),
      );
    for (const img of imgs) {
      expect(img.complete).toBe(true);
      expect(img.w).toBeGreaterThan(0);
    }
  });

  test('New Arrivals carousel navigates cleanly, tracks progress, and disables edge arrows', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-1440', 'Desktop carousel control verification');
    await page.goto('/');
    const newArrivals = page.getByTestId('new-arrivals');
    await newArrivals.scrollIntoViewIfNeeded();
    await expect(newArrivals).toHaveAttribute('data-revealed', 'true');

    const track = page.getByTestId('new-arrivals-track');
    const prev = newArrivals.getByRole('button', { name: 'Previous new arrivals' });
    const next = newArrivals.getByRole('button', { name: 'Next new arrivals' });
    const bar = newArrivals.getByRole('progressbar', { name: /scroll progress/i });

    await expect(prev).toBeDisabled();
    await expect(next).toBeEnabled();
    expect(await bar.getAttribute('aria-valuenow')).toBe('0');

    // Desktop (~1440): 4 full cards completely visible + 5th peeking
    const visibleAtRest = await track.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return [...el.children].filter((item) => {
        const r = item.getBoundingClientRect();
        return r.left >= box.left - 2 && r.right <= box.right + 2;
      }).length;
    });
    expect(visibleAtRest).toBe(4);

    // Click Next to reach end of gallery
    await next.click();
    await page.waitForTimeout(500);
    await next.click();
    await expect(prev).toBeEnabled();
    await expect(next).toBeDisabled({ timeout: 4000 });
    expect(Number(await bar.getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(95);

    // Step back cleanly
    await prev.click();
    await expect(next).toBeEnabled({ timeout: 3000 });
  });

  test('shared wishlist state and Quick View synchronize across New Arrivals and Bestsellers', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-1440', 'Shared state & hover Quick View check');
    await page.goto('/');
    const newArrivals = page.getByTestId('new-arrivals');
    const bestsellers = page.getByTestId('bestsellers');

    await newArrivals.scrollIntoViewIfNeeded();
    await newArrivals
      .getByRole('button', { name: 'Add Aurelia Solitaire Ring to wishlist' })
      .click();

    await bestsellers.scrollIntoViewIfNeeded();
    const bsWish = bestsellers.getByRole('button', {
      name: 'Remove Aurelia Solitaire Ring from wishlist',
    });
    await expect(bsWish).toHaveAttribute('aria-pressed', 'true');

    // Open Quick View from Bestsellers
    const firstBsCard = bestsellers.locator('article').first();
    await firstBsCard.hover();
    await firstBsCard.getByRole('button', { name: 'Quick view: Aurelia Solitaire Ring' }).click();

    const dialog = page.getByRole('dialog', { name: 'Aurelia Solitaire Ring' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS('opacity', '1');
    await expect(dialog.getByRole('link', { name: /view product details/i })).toHaveAttribute(
      'href',
      '/products/demo-ring-01',
    );
    const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    expect(violations).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });

  test('Bestsellers uses desktop asymmetric split vs custom mobile stack order', async ({
    browser,
    baseURL,
  }, info) => {
    test.skip(info.project.name !== 'desktop-1440', 'Responsive composition check');

    // Desktop 1440 asymmetric split: campaign left (~45-50%), products right
    const dCtx = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
    const dPage = await dCtx.newPage();
    await dPage.goto('/');
    const bsD = dPage.getByTestId('bestsellers');
    await bsD.scrollIntoViewIfNeeded();
    const dBoxes = await bsD.evaluate((el) => {
      const fig = el.querySelector('figure').getBoundingClientRect();
      const prod = el.querySelector('[data-testid="bestsellers-products"]').getBoundingClientRect();
      const row = el.querySelector('h2').getBoundingClientRect();
      return {
        figRight: fig.right,
        figWidth: fig.width,
        totalW: el
          .querySelector('[data-testid="bestsellers-products"]')
          .parentElement.getBoundingClientRect().width,
        prodLeft: prod.left,
        headLeft: row.left,
      };
    });
    expect(dBoxes.figWidth / dBoxes.totalW).toBeGreaterThanOrEqual(0.4);
    expect(dBoxes.figWidth / dBoxes.totalW).toBeLessThanOrEqual(0.5);
    expect(dBoxes.prodLeft).toBeGreaterThan(dBoxes.figRight);
    expect(dBoxes.headLeft).toBeGreaterThan(dBoxes.figRight);
    await dCtx.close();

    // Mobile 390 independent vertical order: Heading → Campaign photo → 2-col Products → CTA
    const mCtx = await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    const mPage = await mCtx.newPage();
    await mPage.goto('/');
    const bsM = mPage.getByTestId('bestsellers');
    await bsM.scrollIntoViewIfNeeded();
    const mBoxes = await bsM.evaluate((el) => {
      const h = el.querySelector('h2').getBoundingClientRect();
      const fig = el.querySelector('figure').getBoundingClientRect();
      const prod = el.querySelector('[data-testid="bestsellers-products"]').getBoundingClientRect();
      const cta = el.querySelector('a[href="/collections/signature"]').getBoundingClientRect();
      return { hTop: h.y, figTop: fig.y, prodTop: prod.y, ctaTop: cta.y };
    });
    expect(mBoxes.hTop).toBeLessThan(mBoxes.figTop);
    expect(mBoxes.figTop).toBeLessThan(mBoxes.prodTop);
    expect(mBoxes.prodTop).toBeLessThan(mBoxes.ctaTop);
    await mCtx.close();
  });

  test('no horizontal overflow across all Phase 05 widths (320..1920) & axe passes', async ({
    browser,
    baseURL,
  }, info) => {
    test.skip(info.project.name !== 'desktop-1440', 'Full responsive width sweep');
    // Eight independent viewport contexts plus a final full-page axe scan share the test budget.
    test.setTimeout(60_000);
    const widths = [320, 390, 480, 768, 1024, 1280, 1440, 1920];
    for (const width of widths) {
      const ctx = await browser.newContext({ baseURL, viewport: { width, height: 900 } });
      const p = await ctx.newPage();
      await p.goto('/');
      await p.getByTestId('new-arrivals').scrollIntoViewIfNeeded();
      await p.getByTestId('bestsellers').scrollIntoViewIfNeeded();
      await p.waitForTimeout(200);
      expect(await hasHorizontalOverflow(p), `horizontal overflow at ${width}px`).toBe(false);
      await ctx.close();
    }

    // Reduced-motion full page axe check
    const rCtx = await browser.newContext({
      baseURL,
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'reduce',
    });
    const rPage = await rCtx.newPage();
    await rPage.goto('/');
    await rPage.getByTestId('bestsellers').scrollIntoViewIfNeeded();
    await expect(rPage.getByTestId('new-arrivals')).toHaveAttribute('data-revealed', 'true');
    await expect(rPage.getByTestId('bestsellers')).toHaveAttribute('data-revealed', 'true');
    const { violations } = await new AxeBuilder({ page: rPage }).withTags(WCAG_TAGS).analyze();
    expect(violations).toEqual([]);
    await rCtx.close();
  });
});
