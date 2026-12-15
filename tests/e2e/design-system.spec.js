import { expect, getLoadedFontFaces, hasHorizontalOverflow, test } from './fixtures.js';

const WIDTHS = [320, 390, 480, 768, 1024, 1280, 1440, 1920];

async function openDesignSystem(page) {
  await page.goto('/design-system');
  await expect(page.getByRole('heading', { level: 1, name: 'Design system' })).toBeVisible();
}

test.describe('design system route', () => {
  test('renders 27 sections with no overflow at every reference width', async ({ page }, info) => {
    test.skip(
      info.project.name !== 'desktop-1440',
      'Width matrix runs once, in the desktop project.',
    );
    test.setTimeout(90_000);
    await openDesignSystem(page);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.locator('[data-ds-section]')).toHaveCount(27);
      expect(await hasHorizontalOverflow(page), `horizontal overflow at ${width}px`).toBe(false);
    }
  });

  test('is not linked from the storefront and is excluded from indexing', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('a[href*="design-system"]')).toHaveCount(0);
    await openDesignSystem(page);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });

  test('prices render in Inter; display type in Marcellus without synthetic bold', async ({
    page,
  }) => {
    await openDesignSystem(page);
    const price = page.getByTestId('price-specimen');
    await expect(price).toHaveText('₹1,85,000');
    const priceFont = await price.evaluate((el) => getComputedStyle(el).fontFamily);
    expect(priceFont.split(',')[0].replaceAll('"', '').trim()).toBe('Inter');

    const heading = page.getByRole('heading', { level: 1, name: 'Design system' });
    const style = await heading.evaluate((el) => {
      const s = getComputedStyle(el);
      return { family: s.fontFamily, weight: s.fontWeight, synthesis: s.fontSynthesis };
    });
    expect(style.family).toMatch(/^"?Marcellus/);
    expect(style.weight).toBe('400');
    expect(style.synthesis).toBe('none');

    const faces = await getLoadedFontFaces(page);
    expect(faces.some((f) => f.family === 'Inter' && f.status === 'loaded')).toBe(true);
    expect(faces.some((f) => f.family === 'Marcellus' && f.status === 'loaded')).toBe(true);
  });

  test('typography specimen renders in the genuine Marcellus and Inter faces', async ({ page }) => {
    await openDesignSystem(page);
    const specimen = page.getByTestId('type-specimen');
    await specimen.scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready);

    const families = await specimen.evaluate((root) => {
      const first = (el) =>
        getComputedStyle(el).fontFamily.split(',')[0].replaceAll('"', '').trim();
      const pick = (sel) => root.querySelector(sel);
      return {
        wordmark: first(root.firstElementChild),
        headline: first(pick('.text-display')),
        heading: first(pick('h3')),
        product: first(pick('.text-product-title')),
        body: first(pick('.text-body-lg')),
        price: first(root.querySelector('[data-testid="specimen-price"]')),
      };
    });
    expect(families).toEqual({
      wordmark: 'Marcellus',
      headline: 'Marcellus',
      heading: 'Marcellus',
      product: 'Marcellus',
      body: 'Inter',
      price: 'Inter',
    });

    // document.fonts.check is true only when the real face for those glyphs is loaded.
    const loaded = await page.evaluate(() => ({
      marcellus: document.fonts.check('400 32px Marcellus', 'AYRISH JEWELS'),
      inter400: document.fonts.check('400 16px Inter', 'Each piece is cast'),
      inter500: document.fonts.check('500 16px Inter', 'Add to bag'),
      inter600: document.fonts.check('600 16px Inter', 'Payment'),
      rupee: document.fonts.check('400 18px Inter', '₹1,85,000'),
    }));
    expect(loaded).toEqual({
      marcellus: true,
      inter400: true,
      inter500: true,
      inter600: true,
      rupee: true,
    });
    await expect(page.getByTestId('specimen-price')).toHaveText('₹1,85,000');
  });

  test('modal traps focus, closes on Escape, restores focus and makes the page inert', async ({
    page,
  }) => {
    await openDesignSystem(page);
    const trigger = page.getByRole('button', { name: 'Open modal' });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Size guide' });
    await expect(dialog).toBeVisible();
    await expect(page.locator('#root')).toHaveAttribute('inert', '');
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');

    // Tab many times: focus never leaves the dialog.
    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  });

  test('confirmation dialog focuses Cancel and requires an explicit choice', async ({ page }) => {
    await openDesignSystem(page);
    await page.locator('#overlays').getByRole('button', { name: 'Remove item' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Remove this item?' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await dialog.getByRole('button', { name: 'Remove' }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.locator('#overlays').getByRole('button', { name: 'Item removed' }),
    ).toBeDisabled();
  });

  test('drawer opens from the side and closes with its close button', async ({ page }) => {
    await openDesignSystem(page);
    await page.getByRole('button', { name: 'Open drawer' }).click();
    const drawer = page.getByRole('dialog', { name: 'Your bag' });
    await expect(drawer).toBeVisible();
    await drawer.getByRole('button', { name: 'Close' }).click();
    await expect(drawer).toBeHidden();
  });

  test('product card: wishlist toggle, quick view and secondary image on hover', async ({
    page,
  }, info) => {
    await openDesignSystem(page);
    const section = page.locator('#product-cards');
    const wishlist = section.getByRole('button', {
      name: 'Add Aurelia Solitaire Ring to wishlist',
    });
    await wishlist.click();
    await expect(
      section.getByRole('button', { name: 'Remove Aurelia Solitaire Ring from wishlist' }),
    ).toHaveAttribute('aria-pressed', 'true');

    if (info.project.name === 'desktop-1440') {
      const card = section.getByRole('article').first();
      await card.scrollIntoViewIfNeeded();
      await card.locator('h3').hover();
      const secondary = card.locator('img').nth(1);
      await expect
        .poll(() => secondary.evaluate((el) => Number(getComputedStyle(el).opacity)))
        .toBeGreaterThan(0.9);
    }

    // Quick view is omitted on narrow (2-up) cards by design; exercise it where it is shown.
    const quickView = section.getByRole('button', { name: 'Quick view: Aurelia Solitaire Ring' });
    if (info.project.name === 'desktop-1440') {
      await quickView.click();
      await expect(page.getByRole('dialog', { name: 'Aurelia Solitaire Ring' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
    } else {
      await expect(quickView).toBeHidden();
    }
  });

  test('forms announce validation errors and link descriptions', async ({ page }) => {
    await openDesignSystem(page);
    const email = page.locator('#forms').getByRole('textbox', { name: 'Email' });
    await email.fill('not-an-email');
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(
      page.locator('#forms').getByRole('alert').filter({ hasText: 'Enter an email address' }),
    ).toBeVisible();
    await email.fill('guest@example.com');
    await expect(email).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('toasts render inside a live region', async ({ page }) => {
    await openDesignSystem(page);
    await page.getByRole('button', { name: 'Success toast' }).click();
    const region = page.getByRole('status').filter({ hasText: 'Added to your bag.' });
    await expect(region).toHaveAttribute('aria-live', 'polite');
  });

  test('text reveal completes once scrolled into view', async ({ page }) => {
    await openDesignSystem(page);
    const reveal = page.locator('#text-reveal [data-revealed]').first();
    await reveal.scrollIntoViewIfNeeded();
    await expect(reveal).toHaveAttribute('data-revealed', 'true');
  });

  test('video without footage shows the poster fallback, never a broken player', async ({
    page,
  }) => {
    await openDesignSystem(page);
    const video = page.locator('#video');
    await video.scrollIntoViewIfNeeded();
    await expect(video.getByText('Test state').first()).toBeVisible();
    await expect(
      video.getByRole('status').filter({ hasText: 'Video unavailable' }).first(),
    ).toBeVisible();
    await expect(
      video.getByRole('group', { name: 'Editorial video placeholder' }).locator('video'),
    ).toHaveCount(0);
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('system preference zeroes motion tokens and shows final states immediately', async ({
    page,
  }) => {
    await openDesignSystem(page);
    const durations = await page.evaluate(() => {
      const s = getComputedStyle(document.documentElement);
      return ['instant', 'micro', 'standard', 'cinematic'].map((n) =>
        s.getPropertyValue(`--duration-${n}`).trim(),
      );
    });
    expect(durations.every((d) => d === '0ms' || d === '0s')).toBe(true);

    // Reveals are complete without scrolling (no observer needed).
    await expect(page.locator('#text-reveal [data-revealed]').first()).toHaveAttribute(
      'data-revealed',
      'true',
    );
    await expect(page.locator('#parallax [data-parallax]')).toHaveAttribute('data-parallax', 'off');
    await expect(page.getByTestId('motion-state')).toContainText('effective: reduced');
  });

  test('a playable video never autoplays', async ({ page }) => {
    await openDesignSystem(page);
    const paused = await page.evaluate(() =>
      [...document.querySelectorAll('video')].every((v) => v.paused && !v.autoplay),
    );
    expect(paused).toBe(true);
  });
});

test('in-page Reduced switch mirrors to html[data-motion]', async ({ page }) => {
  await openDesignSystem(page);
  await page.getByRole('button', { name: 'Reduced' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  const duration = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--duration-editorial').trim(),
  );
  expect(['0ms', '0s']).toContain(duration);
  await page.getByRole('button', { name: /^(Full|System)/ }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-motion', 'reduced');
});
