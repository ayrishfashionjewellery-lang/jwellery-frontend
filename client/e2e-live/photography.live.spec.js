/* global document, process, window, URL -- browser and Node test contexts */
import { expect, test } from '@playwright/test';

import { PHOTOGRAPHY_ORIGIN } from './phase22bSeed.mjs';

const active = process.env.AYRA_PHASE22B_PHOTOGRAPHY === '1';
const products = {
  'demo-earrings-06': 'Clio Petit Hoops',
  'demo-necklace-03': 'Lyra Duo Layering Set',
  'demo-necklace-05': 'Nora Halo Pendant',
  'demo-necklace-06': 'Talia Paperclip Link Chain',
};

test.describe('Phase 22B integrated photography', () => {
  test.skip(!active, 'Run separately with the isolated Phase 22B catalogue');

  test('all 24 products have unique deployed-path primaries', async ({ request }) => {
    const response = await request.get('/api/v1/products?pageSize=48');
    expect(response.ok()).toBe(true);
    const { data, meta } = await response.json();
    expect(meta.totalItems).toBe(24);
    expect(data.items.reduce((sum, product) => sum + product.variantCount, 0)).toBe(154);
    expect(new Set(data.items.map((product) => product.image?.url)).size).toBe(24);
    expect(
      data.items.every((product) =>
        product.image?.url?.startsWith(PHOTOGRAPHY_ORIGIN + '/media/catalogue/'),
      ),
    ).toBe(true);
  });

  for (const [id, name] of Object.entries(products)) {
    test(
      name + ' renders its ordered gallery, fullscreen and responsive controls',
      async ({ page, baseURL, browserName }, info) => {
        await page.route(PHOTOGRAPHY_ORIGIN + '/media/catalogue/**', async (route) => {
          const url = new URL(route.request().url());
          const local = await route.fetch({ url: baseURL + url.pathname });
          await route.fulfill({ response: local });
        });
        const response = await page.request.get('/api/v1/products/' + id);
        expect(response.ok()).toBe(true);
        const {
          data: { product },
        } = await response.json();
        expect(product.images.map(({ role }) => role)).toEqual([
          'primary',
          'alternate',
          'detail',
          'scale',
        ]);
        await page.goto('/products/' + id);
        await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
        const gallery = page.getByTestId('product-gallery');
        const slides = gallery.locator('[aria-roledescription="slide"]');
        const markup = gallery.getByTestId('gallery-track').locator('img');
        await expect(markup).toHaveCount(4);
        await expect(markup.first()).toHaveAttribute('loading', 'eager');
        await expect(markup.last()).toHaveAttribute('loading', 'lazy');
        for (const [index, image] of product.images.entries()) {
          await expect(markup.nth(index)).toHaveAttribute('src', image.url);
          await expect(markup.nth(index)).toHaveAttribute('alt', image.alt);
        }
        await expect
          .poll(() =>
            markup
              .first()
              .evaluate(
                (img) => img.naturalWidth > 0 && img.naturalWidth * 4 === img.naturalHeight * 3,
              ),
          )
          .toBe(true);
        const widths = info.project.name === 'live-desktop' ? [1440, 768] : [390];
        for (const width of widths) {
          await page.setViewportSize({ width, height: 900 });
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
          ).toBe(true);
          await page.screenshot({
            path: info.outputPath(id + '-' + width + '.png'),
            animations: 'disabled',
          });
        }
        await page.setViewportSize({ width: widths[0], height: 900 });
        const desktop = widths[0] >= 768;
        if (desktop) {
          const thumbs = gallery.getByTestId('gallery-thumbnails').getByRole('button');
          await expect(thumbs).toHaveCount(4);
          await thumbs.nth(1).click();
          await expect(thumbs.nth(1)).toHaveAttribute('aria-current', 'true');
          await thumbs.first().click();
        } else if (browserName === 'chromium') {
          const track = gallery.getByTestId('gallery-track');
          await track.scrollIntoViewIfNeeded();
          const bounds = await track.boundingBox();
          const y = Math.round(bounds.y + bounds.height / 2);
          const x = Math.round(bounds.x + bounds.width * 0.8);
          const cdp = await page.context().newCDPSession(page);
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [{ x, y }],
          });
          for (let step = 1; step <= 8; step++)
            await cdp.send('Input.dispatchTouchEvent', {
              type: 'touchMove',
              touchPoints: [{ x: x - step * 29, y }],
            });
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchEnd',
            touchPoints: [],
          });
          await expect(slides.nth(1)).not.toHaveAttribute('inert', '');
          await page.reload();
        }
        await page.getByRole('button', { name: /Open image 1 of 4 in full screen/ }).click();
        const viewer = page.getByTestId('image-viewer').getByRole('dialog');
        await expect(viewer.getByText('Image 1 of 4')).toBeVisible();
        if (desktop)
          await expect(viewer.getByRole('button', { name: /zoom to full/i })).toHaveCount(0);
        await page.keyboard.press('ArrowRight');
        await expect(viewer.getByText('Image 2 of 4')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(viewer).toHaveCount(0);
      },
    );
  }
});
