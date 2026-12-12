import AxeBuilder from '@axe-core/playwright';

import { fileURLToPath } from 'node:url';

import { addScrollRoom, ADMIN_URL, expect, test } from './fixtures.js';

/*
 * Automated accessibility checks (axe-core) for the storefront header (Phase 02) and the
 * Phase 01 design system.
 * Rules are never disabled to make a run pass: a failure is a real defect to fix.
 * axe covers roughly a third of WCAG; keyboard and focus behaviour is asserted directly below.
 */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

function summarise(violations) {
  return violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    targets: v.nodes.slice(0, 5).map((n) => n.target.join(' ')),
    detail: v.nodes[0]?.failureSummary?.split('\n').slice(0, 3).join(' '),
  }));
}

async function expectNoViolations(page, { include } = {}) {
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
  if (include) builder = builder.include(include);
  const { violations } = await builder.analyze();
  expect(summarise(violations)).toEqual([]);
}

async function openDesignSystem(page) {
  await page.goto('/design-system');
  await expect(page.getByRole('heading', { level: 1, name: 'Design system' })).toBeVisible();
}

/** Scroll every section into view so reveal animations settle before scanning. */
async function settleReveals(page) {
  await page.evaluate(async () => {
    const step = window.innerHeight * 0.8;
    for (let y = 0; y < document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(1200);
}

async function openSettledHomepage(page) {
  await page.goto('/');
  // These scans measure the page after the copy's entrance, at its final opacity.
  await expect(page.getByTestId('cinematic-hero')).toHaveAttribute(
    'data-entrance-complete',
    'true',
    { timeout: 6000 },
  );
}

test.describe('axe: pages', () => {
  test('storefront homepage with header', async ({ page }) => {
    await openSettledHomepage(page);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoViolations(page);
  });

  test('storefront homepage, compact sticky header', async ({ page }) => {
    await openSettledHomepage(page);
    await addScrollRoom(page);
    await page.mouse.wheel(0, 500);
    await expect(page.getByTestId('site-header')).toHaveAttribute('data-compact', 'true');
    await expectNoViolations(page);
  });

  test('homepage hero: entrance complete, synthetic test video playing, and failed media', async ({
    page,
  }) => {
    const media = fileURLToPath(new URL('../fixtures/media/', import.meta.url));
    await page.route('**/__hero-test-media/*', (route) => {
      const name = route.request().url().split('/').pop();
      return name === 'missing.webm'
        ? route.fulfill({ status: 200, contentType: 'video/webm', body: 'not a video' })
        : route.fulfill({ path: `${media}${name}`, contentType: 'video/webm' });
    });
    const hero = page.getByTestId('cinematic-hero');

    await page.goto('/?hero-media=test');
    await expect(hero).toHaveAttribute('data-entrance-complete', 'true', { timeout: 6000 });
    await expect(page.getByRole('button', { name: 'Pause campaign video' })).toBeVisible();
    await expectNoViolations(page);
    await page.getByRole('button', { name: 'Pause campaign video' }).click();
    await expectNoViolations(page);

    await page.goto('/?hero-media=broken');
    await expect(page.getByTestId('hero-media')).toHaveAttribute('data-status', 'error');
    await expect(hero).toHaveAttribute('data-entrance-complete', 'true', { timeout: 6000 });
    await expectNoViolations(page);
  });

  test('preview destination page', async ({ page }) => {
    await page.goto('/shop/rings');
    await expect(page.getByRole('heading', { level: 1, name: 'Rings' })).toBeVisible();
    await expectNoViolations(page);
  });

  test('admin foundation page', async ({ page }) => {
    await page.goto(ADMIN_URL);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoViolations(page);
  });

  test('design system page, full motion, after reveals settle', async ({ page }) => {
    test.setTimeout(60_000);
    await openDesignSystem(page);
    await settleReveals(page);
    await expectNoViolations(page);
  });

  test('design system page with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDesignSystem(page);
    await expect(page.getByTestId('motion-state')).toContainText('effective: reduced');
    await expectNoViolations(page);
  });
});

test.describe('axe: interactive states', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDesignSystem(page);
  });

  test('modal open', async ({ page }) => {
    await page.getByRole('button', { name: 'Open modal' }).click();
    await expect(page.getByRole('dialog', { name: 'Size guide' })).toBeVisible();
    await expectNoViolations(page);
  });

  test('confirmation dialog open', async ({ page }) => {
    await page.locator('#overlays').getByRole('button', { name: 'Remove item' }).click();
    await expect(page.getByRole('alertdialog', { name: 'Remove this item?' })).toBeVisible();
    await expectNoViolations(page);
  });

  test('drawer open', async ({ page }) => {
    await page.getByRole('button', { name: 'Open drawer' }).click();
    await expect(page.getByRole('dialog', { name: 'Your bag' })).toBeVisible();
    await expectNoViolations(page);
  });

  test('form error states', async ({ page }) => {
    const forms = page.locator('#forms');
    await forms.getByRole('textbox', { name: 'Email' }).fill('not-an-email');
    await forms.getByRole('textbox', { name: 'Email' }).blur();
    await expect(forms.getByRole('alert').first()).toBeVisible();
    await expectNoViolations(page, { include: '#forms' });
  });

  test('product cards, wishlist pressed and quick view', async ({ page }, info) => {
    const section = page.locator('#product-cards');
    await section.getByRole('button', { name: 'Add Aurelia Solitaire Ring to wishlist' }).click();
    await expectNoViolations(page, { include: '#product-cards' });
    if (info.project.name === 'desktop-1440') {
      await section.getByRole('article').first().hover();
      await section.getByRole('button', { name: 'Quick view: Aurelia Solitaire Ring' }).click();
      await expect(page.getByRole('dialog', { name: 'Aurelia Solitaire Ring' })).toBeVisible();
      await expectNoViolations(page);
    }
  });
});

test.describe('axe: header states', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('mega menu open', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-1440', 'Desktop navigation only.');
    for (const name of ['Rings', 'Collections']) {
      await page.getByRole('button', { name, exact: true }).click();
      await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      await page.waitForTimeout(700); // let the reveal finish so contrast is measured at rest
      await expectNoViolations(page);
    }
  });

  test('search overlay: suggestions, results and empty state', async ({ page }) => {
    await page
      .getByRole('button', { name: 'Search', exact: true })
      .filter({ visible: true })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Search' });
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(500);
    await expectNoViolations(page);
    await dialog.getByRole('searchbox').fill('gold');
    await expect(dialog.getByTestId('search-results')).toBeVisible();
    await expectNoViolations(page);
    await dialog.getByRole('searchbox').fill('qqq');
    await expect(dialog.getByTestId('search-empty')).toBeVisible();
    await expectNoViolations(page);
  });

  test('mobile drawer with an expanded category', async ({ page }, info) => {
    test.skip(info.project.name === 'desktop-1440', 'Drawer is the mobile and tablet navigation.');
    await page.getByRole('button', { name: 'Menu' }).click();
    const drawer = page.getByRole('dialog', { name: 'Menu' });
    await drawer.getByRole('button', { name: 'Rings', exact: true }).click();
    await page.waitForTimeout(800);
    await expectNoViolations(page);
  });
});

test.describe('keyboard and focus', () => {
  test('storefront: every Tab stop shows a focus indicator, and nothing hidden is focusable', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const stops = [];
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const hasRing = (style) =>
          (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2) ||
          style.boxShadow !== 'none';
        return {
          key: el.getAttribute('aria-label') || el.textContent.trim().slice(0, 40),
          ring: hasRing(getComputedStyle(el)) || hasRing(getComputedStyle(el, '::after')),
          visible: el.checkVisibility() && el.getBoundingClientRect().width > 0,
        };
      });
      if (!info || (stops.length && info.key === stops[0].key)) break;
      stops.push(info);
    }
    expect(stops.map((s) => s.key)).toContain('Ayra Artificial Jewellery, home');
    expect(stops.filter((s) => !s.ring).map((s) => s.key)).toEqual([]);
    // Skip link is visually hidden until focused; every other stop is on screen.
    expect(stops.filter((s) => !s.visible).map((s) => s.key)).toEqual([]);
  });

  test('every focus stop on the design system page shows a visible focus indicator', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDesignSystem(page);
    await page.locator('body').click({ position: { x: 1, y: 1 } });

    const stops = [];
    for (let i = 0; i < 400; i += 1) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        // The ring may be drawn on the element or, for stretched card links, on its ::after.
        const hasRing = (style) =>
          (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2) ||
          style.boxShadow !== 'none';
        const ring = hasRing(getComputedStyle(el)) || hasRing(getComputedStyle(el, '::after'));
        const name =
          el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 40) || el.tagName;
        return { key: `${el.tagName}#${el.id}|${name}`, name, ring, tag: el.tagName };
      });
      if (!info) break;
      if (stops.length && info.key === stops[0].key) break; // wrapped around
      stops.push(info);
    }

    expect(stops.length).toBeGreaterThan(40);
    const withoutRing = stops.filter((s) => !s.ring).map((s) => `${s.tag} ${s.name}`);
    expect(withoutRing).toEqual([]);
  });

  test('modal: Tab cycles inside, Shift+Tab wraps, Escape returns focus to the trigger', async ({
    page,
  }) => {
    await openDesignSystem(page);
    const trigger = page.getByRole('button', { name: 'Open modal' });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Size guide' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');

    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press(i % 3 === 2 ? 'Shift+Tab' : 'Tab');
      expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('accordion and wishlist toggle respond to the keyboard', async ({ page }) => {
    await openDesignSystem(page);
    const wishlist = page
      .locator('#product-cards')
      .getByRole('button', { name: 'Add Aurelia Solitaire Ring to wishlist' });
    await wishlist.focus();
    await page.keyboard.press('Enter');
    const pressed = page
      .locator('#product-cards')
      .getByRole('button', { name: 'Remove Aurelia Solitaire Ring from wishlist' });
    await expect(pressed).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Space');
    await expect(wishlist).toHaveAttribute('aria-pressed', 'false');

    const accordionButton = page.getByRole('button', { name: 'Delivery and returns' });
    await accordionButton.focus();
    const before = await accordionButton.getAttribute('aria-expanded');
    await page.keyboard.press('Enter');
    await expect(accordionButton).toHaveAttribute(
      'aria-expanded',
      before === 'true' ? 'false' : 'true',
    );
  });
});
