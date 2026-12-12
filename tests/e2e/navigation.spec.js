import { addScrollRoom, expect, hasHorizontalOverflow, test } from './fixtures.js';

/*
 * Phase 02 header and navigation, measured in a real browser.
 * Layout checks read rendered boxes, not CSS. The desktop project runs the width matrix and
 * the desktop interactions; mobile and tablet projects run the drawer.
 */
const WIDTHS = [320, 390, 480, 768, 1024, 1280, 1440, 1920];
const isDesktop = (info) => info.project.name === 'desktop-1440';

/** Visible interactive controls in the header's active row, with their boxes. */
async function headerControls(page) {
  return page.evaluate(() => {
    const header = document.querySelector('[data-testid="site-header"]');
    return [...header.querySelectorAll('a, button')]
      .filter((el) => el.checkVisibility() && !el.closest('nav'))
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          name: el.getAttribute('aria-label') || el.textContent.trim(),
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
        };
      });
  });
}

function overlaps(a, b) {
  return (
    a.x < b.x + b.width - 0.5 &&
    b.x < a.x + a.width - 0.5 &&
    a.y < b.y + b.height - 0.5 &&
    b.y < a.y + a.height - 0.5
  );
}

test.describe('header layout across widths', () => {
  test('centred wordmark, no overlap, 44px targets, no overflow, correct layout', async ({
    page,
  }, info) => {
    test.skip(!isDesktop(info), 'Width matrix runs once, in the desktop project.');
    test.setTimeout(90_000);
    await page.goto('/');
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      expect(await hasHorizontalOverflow(page), `overflow at ${width}`).toBe(false);

      const wordmark = page
        .getByRole('link', { name: 'Ayra Artificial Jewellery, home' })
        .filter({ visible: true });
      await expect(wordmark).toHaveCount(1);
      const box = await wordmark.boundingBox();
      // Glyph box minus the trailing tracking compensation: centred within 2px of the viewport.
      const centre = await wordmark.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const r = range.getBoundingClientRect();
        return r.x + r.width / 2;
      });
      expect(Math.abs(centre - width / 2), `wordmark centre at ${width}`).toBeLessThan(
        Math.max(2, box.width * 0.04),
      );

      const controls = await headerControls(page);
      for (const control of controls) {
        if (control.name === 'Ayra Artificial Jewellery, home') continue;
        expect(
          Math.min(control.width, control.height),
          `${control.name} target at ${width}`,
        ).toBeGreaterThanOrEqual(44);
      }
      for (let i = 0; i < controls.length; i += 1) {
        for (let j = i + 1; j < controls.length; j += 1) {
          expect(
            overlaps(controls[i], controls[j]),
            `${controls[i].name} × ${controls[j].name} at ${width}`,
          ).toBe(false);
        }
      }

      const desktopNav = page.getByRole('navigation', { name: 'Main' }).filter({ visible: true });
      if (width >= 1024) {
        await expect(desktopNav).toHaveCount(1);
        await expect(page.getByRole('button', { name: 'Menu' })).toBeHidden();
        // No clipped labels in the category row.
        const clipped = await desktopNav.evaluate((nav) =>
          [...nav.querySelectorAll('a, button')]
            .filter((el) => el.scrollWidth > el.clientWidth + 1)
            .map((el) => el.textContent),
        );
        expect(clipped, `clipped labels at ${width}`).toEqual([]);
      } else {
        await expect(desktopNav).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible();
        await expect(
          page.getByRole('link', { name: 'Account' }).filter({ visible: true }),
        ).toHaveCount(0);
      }
    }
  });

  test('header compacts cleanly on scroll without shifting the page', async ({ page }, info) => {
    await page.goto('/');
    await addScrollRoom(page);
    await expect(page.getByTestId('announcement-bar')).toHaveCount(0);
    const header = page.getByTestId('site-header');
    const before = await header.boundingBox();
    const heroBefore = await page
      .getByRole('heading', { level: 1 })
      .evaluate((el) => el.getBoundingClientRect().top + window.scrollY);

    await page.mouse.wheel(0, 500);
    await expect(header).toHaveAttribute('data-compact', 'true');
    await page.waitForTimeout(500);
    const after = await header.boundingBox();
    const heroAfter = await page
      .getByRole('heading', { level: 1 })
      .evaluate((el) => el.getBoundingClientRect().top + window.scrollY);

    if (isDesktop(info)) {
      expect(before.height).toBeGreaterThanOrEqual(105);
      expect(before.height).toBeLessThanOrEqual(125);
      expect(after.height).toBeLessThan(before.height);
    } else {
      expect(before.height).toBeGreaterThanOrEqual(60);
      expect(before.height).toBeLessThanOrEqual(72);
      expect(after.height).toBe(before.height);
    }
    expect(after.y).toBe(0);
    expect(heroAfter).toBe(heroBefore);

    await page.mouse.wheel(0, -1000);
    await expect(header).toHaveAttribute('data-compact', 'false');
    await page.waitForTimeout(500);
    expect((await header.boundingBox()).height).toBe(before.height);
  });
});

test.describe('desktop mega menu', () => {
  test.skip(() => !isDesktop(test.info()), 'Desktop navigation only.');

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('hover intent opens, travel into the panel keeps it open, leaving closes it', async ({
    page,
  }) => {
    const rings = page.getByRole('button', { name: 'Rings', exact: true });
    await rings.hover();
    await expect(rings).toHaveAttribute('aria-expanded', 'true');
    const panel = page.getByTestId('mega-menu-rings');
    await expect(panel).toBeVisible();

    // Move down into the panel through the row: it must stay open.
    const box = await rings.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height + 60, { steps: 8 });
    await page.waitForTimeout(400);
    await expect(rings).toHaveAttribute('aria-expanded', 'true');

    // Sideways to another category switches immediately; only one panel stays.
    await page.getByRole('button', { name: 'Necklaces', exact: true }).hover();
    await expect(page.getByTestId('mega-menu-necklaces')).toBeVisible();
    await expect(rings).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('mega-menu-rings')).toHaveCount(0);

    await page.mouse.move(700, 850, { steps: 6 });
    await expect(page.getByTestId('mega-menu-necklaces')).toHaveCount(0);
  });

  test('opening a menu causes no layout shift; imagery loads only on demand and is not broken', async ({
    page,
  }) => {
    const editorialRequests = [];
    page.on('request', (request) => {
      // Images only: in development Vite also serves each SVG import as a tiny JS module.
      if (request.resourceType() === 'image' && /assets\/editorial\//.test(request.url())) {
        editorialRequests.push(request.url());
      }
    });
    await page.reload();
    await page.waitForLoadState('networkidle');
    expect(editorialRequests, 'no mega menu imagery on initial load').toEqual([]);
    await expect(page.locator('img[src*="assets/editorial"]')).toHaveCount(0);

    const hero = page.getByRole('heading', { level: 1 });
    const before = await hero.boundingBox();
    await page.getByRole('button', { name: 'Rings', exact: true }).click();
    const panel = page.getByTestId('mega-menu-rings');
    await expect(panel).toBeVisible();
    expect(await hero.boundingBox()).toEqual(before);

    const images = panel.locator('img');
    await expect(images).toHaveCount(2);
    await expect
      .poll(() =>
        images.evaluateAll((imgs) => imgs.every((img) => img.complete && img.naturalWidth > 0)),
      )
      .toBe(true);
  });

  test('keyboard: Enter opens, Tab enters the panel, Escape closes and restores focus', async ({
    page,
  }) => {
    const rings = page.getByRole('button', { name: 'Rings', exact: true });
    await rings.focus();
    await page.keyboard.press('Enter');
    await expect(rings).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'All Rings' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(rings).toHaveAttribute('aria-expanded', 'false');
    await expect(rings).toBeFocused();
  });

  test('focus leaving the navigation and outside clicks close the menu', async ({ page }) => {
    const collections = page.getByRole('button', { name: 'Collections', exact: true });
    await collections.click();
    await expect(collections).toHaveAttribute('aria-expanded', 'true');
    await page.mouse.click(700, 860);
    await expect(collections).toHaveAttribute('aria-expanded', 'false');

    await collections.click();
    await page.getByRole('link', { name: 'Gifting' }).first().focus();
    await page
      .getByRole('link', { name: 'Ayra Artificial Jewellery, home' })
      .filter({ visible: true })
      .focus();
    await expect(collections).toHaveAttribute('aria-expanded', 'false');
  });

  test('following a menu link navigates to the matching listing page and deferred pages keep honest preview', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Earrings', exact: true }).click();
    await page.getByRole('link', { name: 'Hoop Earrings' }).click();
    await expect(page).toHaveURL('/shop/earrings/hoop');
    await expect(page.getByRole('heading', { level: 1, name: 'Hoop Earrings' })).toBeVisible();
    await expect(page.getByTestId('product-listing-page')).toBeVisible();
    await expect(page.getByTestId('mega-menu-earrings')).toHaveCount(0);

    // Phase 13: client-care pages are real supporting pages (no "Coming soon" placeholders).
    await page.goto('/care');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Quality, Materials & Care' }),
    ).toBeVisible();
    await expect(page.getByText('Coming soon')).toHaveCount(0);
  });
});

test.describe('search overlay', () => {
  test('search, keyboard through results, open one, and focus/scroll are managed', async ({
    page,
  }) => {
    await page.goto('/');
    const trigger = page
      .getByRole('button', { name: 'Search', exact: true })
      .filter({ visible: true });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Search' });
    await expect(dialog).toBeVisible();
    const input = dialog.getByRole('searchbox');
    await expect(input).toBeFocused();
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe('hidden');

    await input.fill('necklace');
    await expect(dialog.getByTestId('search-results')).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await expect(dialog.getByRole('link', { name: /Celeste Pendant Necklace/ })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe('hidden');

    await trigger.click();
    await dialog.getByRole('searchbox').fill('zzz');
    await expect(dialog.getByTestId('search-empty')).toBeVisible();
    await dialog.getByRole('searchbox').fill('signature');
    await dialog
      .getByRole('link', { name: /Signature Collection/ })
      .first()
      .click();
    await expect(page).toHaveURL('/collections/signature');
    await expect(dialog).toBeHidden();
  });
});

test.describe('mobile navigation drawer', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(isDesktop(info), 'Drawer runs on mobile and tablet.');
    await page.goto('/');
  });

  test('opens with focus inside, fits the viewport, scrolls internally, and restores focus', async ({
    page,
  }) => {
    const menu = page.getByRole('button', { name: 'Menu' });
    await menu.click();
    const drawer = page.getByRole('dialog', { name: 'Menu' });
    await expect(drawer).toBeVisible();
    expect(await drawer.evaluate((d) => d.contains(document.activeElement))).toBe(true);

    const viewport = page.viewportSize();
    await expect.poll(async () => (await drawer.boundingBox()).x).toBe(0); // entrance finished
    const box = await drawer.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.width).toBeLessThanOrEqual(viewport.width * 0.9);
    expect(box.height).toBeCloseTo(viewport.height, 0);

    for (const name of ['Rings', 'Earrings', 'Necklaces']) {
      await drawer.getByRole('button', { name, exact: true }).click();
    }
    await expect(drawer.getByRole('button', { name: 'Necklaces', exact: true })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    const scroller = drawer.locator('nav').locator('xpath=..');
    expect(await scroller.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await drawer.getByRole('link', { name: 'Layering Necklaces' }).scrollIntoViewIfNeeded();
    await expect(drawer.getByRole('link', { name: 'Layering Necklaces' })).toBeInViewport();

    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(menu).toBeFocused();
  });

  test('closes when the viewport grows to desktop', async ({ page }) => {
    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByRole('dialog', { name: 'Menu' })).toBeHidden();
    await expect(
      page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }),
    ).toHaveCount(1);
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('menus, drawer and search appear in their final state immediately', async ({
    page,
  }, info) => {
    await page.goto('/');
    if (isDesktop(info)) {
      await page.getByRole('button', { name: 'Rings', exact: true }).click();
      const panel = page.getByTestId('mega-menu-rings');
      await expect(panel).toHaveCSS('opacity', '1', { timeout: 200 });
      expect(await panel.evaluate((el) => getComputedStyle(el).transitionDuration)).toMatch(
        /^(0s|1e-05s)/,
      );
      await page.keyboard.press('Escape');
    } else {
      await page.getByRole('button', { name: 'Menu' }).click();
      const first = page.getByRole('dialog', { name: 'Menu' }).locator('li').first();
      // 0s from the zeroed tokens, or 0.01ms from the global reduced-motion safety net.
      await expect(first).toHaveCSS('transition-duration', /^(0s|1e-05s)/);
      await expect(first).toHaveCSS('opacity', '1', { timeout: 200 });
      await page.keyboard.press('Escape');
    }
    const header = page.getByTestId('site-header');
    await expect(page.getByRole('dialog')).toHaveCount(0); // scroll lock released
    await addScrollRoom(page);
    await page.evaluate(() => window.scrollTo(0, 500));
    await expect(header).toHaveAttribute('data-compact', 'true');
  });
});
