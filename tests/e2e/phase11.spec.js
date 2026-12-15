import AxeBuilder from '@axe-core/playwright';

import { expect, test } from './fixtures.js';

const RING_12 = {
  productId: 'demo-ring-01',
  variantId: 'demo-ring-01--yellow-gold--12',
  options: { metal: 'yellow-gold', size: '12' },
};
const STUDS = {
  productId: 'demo-earrings-01',
  variantId: 'demo-earrings-01--white-gold',
  options: { metal: 'white-gold' },
};

/** Seed storage once per test (not on every reload, so persistence is real). */
async function seed(page, { lines = [], wishlist = [] } = {}) {
  await page.addInitScript(
    ({ lines, wishlist }) => {
      if (sessionStorage.getItem('p11-seeded')) return;
      sessionStorage.setItem('p11-seeded', '1');
      localStorage.setItem('ayra:bag:v2', JSON.stringify({ version: 2, lines }));
      localStorage.setItem('ayra:wishlist:v2', JSON.stringify({ version: 2, ids: wishlist }));
    },
    { lines, wishlist },
  );
}

const line = (base, quantity = 1) => ({ ...base, quantity, addedAt: 1 });
const headerBag = (page, name) =>
  page.getByRole('button', { name, exact: true }).filter({ visible: true });

async function markDocument(page) {
  await page.evaluate(() => {
    window.__ayraSameDocument = true;
  });
}
async function expectSameDocument(page) {
  expect(await page.evaluate(() => window.__ayraSameDocument === true)).toBe(true);
}

test.describe('Phase 11 bag drawer', () => {
  test('header opens the drawer; totals match the bag page; focus returns', async ({ page }) => {
    await seed(page, { lines: [line(RING_12, 2), line(STUDS)] });
    await page.goto('/shop');
    await markDocument(page);
    const trigger = headerBag(page, 'Bag, 3 items');
    await trigger.click();
    const drawer = page.getByRole('dialog', { name: 'Your Bag' });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByTestId('bag-line')).toHaveCount(2);
    await expect(drawer.getByTestId('bag-subtotal')).toHaveText('₹4,34,250');
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await drawer.getByRole('link', { name: 'View Shopping Bag' }).click();
    await expect(page).toHaveURL(/\/bag$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByTestId('bag-summary').getByTestId('bag-subtotal')).toHaveText(
      '₹4,34,250',
    );
    await expectSameDocument(page);
  });

  test('drawer width: about 30rem on desktop, full width on small screens', async ({
    page,
  }, info) => {
    await seed(page, { lines: [line(STUDS)] });
    await page.goto('/');
    await headerBag(page, 'Bag, 1 items').click();
    const panel = page.getByRole('dialog', { name: 'Your Bag' });
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    const viewport = page.viewportSize();
    if (info.project.name === 'desktop-1440') {
      expect(box.width).toBeGreaterThanOrEqual(440);
      expect(box.width).toBeLessThanOrEqual(520);
      expect(Math.round(box.x + box.width)).toBe(viewport.width);
    } else if (viewport.width < 480) {
      expect(Math.round(box.width)).toBe(viewport.width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
  });

  test('add to bag from the PDP: confirmation, View bag, no repeated overlay', async ({ page }) => {
    await page.goto('/products/demo-earrings-01');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByTestId('add-to-bag').click();
    await expect(page.getByTestId('bag-confirmation')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByTestId('view-bag').click();
    const drawer = page.getByRole('dialog', { name: 'Your Bag' });
    await expect(drawer.getByTestId('bag-line')).toContainText('Lumière Drop Earrings');
    await expect(drawer.getByText('1 piece', { exact: true })).toBeVisible();
  });

  test('quantity steppers, explicit removal and empty state in the drawer', async ({ page }) => {
    await seed(page, { lines: [line(STUDS)] });
    await page.goto('/');
    await headerBag(page, 'Bag, 1 items').click();
    const drawer = page.getByRole('dialog', { name: 'Your Bag' });
    const decrease = drawer.getByRole('button', {
      name: 'Decrease quantity of Lumière Drop Earrings',
    });
    await expect(decrease).toBeDisabled();
    await drawer
      .getByRole('button', { name: 'Increase quantity of Lumière Drop Earrings' })
      .click();
    await expect(drawer.getByTestId('bag-subtotal')).toHaveText('₹1,28,500');
    await expect(headerBag(page, 'Bag, 2 items')).toHaveCount(1);
    await drawer.getByRole('button', { name: 'Remove: Lumière Drop Earrings' }).click();
    await expect(drawer.getByRole('heading', { name: 'Your Bag Awaits.' })).toBeVisible();
  });
});

test.describe('Phase 11 bag page', () => {
  test('persists across reload and other tabs; blocks checkout on unavailable', async ({
    page,
    context,
  }) => {
    await seed(page, { lines: [line(RING_12)] });
    await page.goto('/bag');
    await expect(page.getByRole('heading', { level: 1, name: 'Shopping Bag' })).toBeVisible();
    await page.getByRole('button', { name: 'Increase quantity of Aurelia Solitaire Ring' }).click();
    await page.reload();
    await expect(page.getByTestId('bag-subtotal')).toHaveText('₹3,70,000');

    const other = await context.newPage();
    await other.goto('/bag');
    await other.getByRole('button', { name: 'Remove: Aurelia Solitaire Ring' }).click();
    await expect(other.getByRole('heading', { name: 'Your Bag Awaits.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your Bag Awaits.' })).toBeVisible();
    await other.close();
  });

  test('unavailable and removed lines block checkout with a reason', async ({ page }) => {
    await seed(page, {
      lines: [
        line(STUDS),
        line({ productId: 'demo-ring-01', variantId: 'demo-ring-01--rose-gold--17', options: {} }),
        line({ productId: 'demo-ring-99', variantId: 'demo-ring-99--standard', options: {} }),
      ],
    });
    await page.goto('/bag');
    await expect(page.getByTestId('bag-line-note')).toHaveCount(2);
    await expect(page.getByTestId('bag-blocked-note')).toContainText('2 pieces are unavailable');
    await expect(page.getByRole('button', { name: 'Proceed to Checkout' })).toBeDisabled();
    await expect(page.getByTestId('bag-subtotal')).toHaveText('₹64,250');
  });

  test('corrupted storage starts an empty bag without errors', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('ayra:bag:v2', '{oops'));
    await page.goto('/bag');
    await expect(page.getByRole('heading', { level: 1, name: 'Your Bag Awaits.' })).toBeVisible();
  });

  test('move to wishlist keeps one saved copy and says the variant is not kept', async ({
    page,
  }) => {
    await seed(page, { lines: [line(RING_12)], wishlist: ['demo-ring-01'] });
    await page.goto('/bag');
    await page.getByRole('button', { name: 'Move to Wishlist: Aurelia Solitaire Ring' }).click();
    await expect(page.getByRole('status')).toContainText('Moved Aurelia Solitaire Ring');
    const ids = await page.evaluate(() => JSON.parse(localStorage.getItem('ayra:wishlist:v2')).ids);
    expect(ids).toEqual(['demo-ring-01']);
    await expect(page.getByRole('heading', { name: 'Your Bag Awaits.' })).toBeVisible();
  });

  test('checkout link and continue shopping navigate in-app', async ({ page }) => {
    await seed(page, { lines: [line(STUDS)] });
    await page.goto('/bag');
    await markDocument(page);
    await page.getByRole('button', { name: 'Proceed to Checkout' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Sign in to continue' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Not Now' }).click();
    await expect(page).toHaveURL(/\/bag$/);
    await page.getByRole('link', { name: 'Lumière Drop Earrings' }).first().click();
    await expect(page).toHaveURL(/\/products\/demo-earrings-01\?variant=/);
    await page.goBack();
    await page.getByRole('link', { name: 'Continue Shopping' }).click();
    await expect(page).toHaveURL(/\/shop$/);
    await expectSameDocument(page);
  });

  test('bag page and drawer pass axe', async ({ page }) => {
    await seed(page, { lines: [line(RING_12, 2), line(STUDS)] });
    await page.goto('/bag');
    await expect(page.getByTestId('bag-page')).toBeVisible();
    const pageScan = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    expect(pageScan.violations).toEqual([]);
    await headerBag(page, 'Bag, 3 items').click();
    await expect(page.getByRole('dialog', { name: 'Your Bag' })).toBeVisible();
    await page.waitForTimeout(500);
    const drawerScan = await new AxeBuilder({ page })
      .include('[data-testid="bag-drawer"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    expect(drawerScan.violations).toEqual([]);
  });
});

test.describe('Phase 11 wishlist page', () => {
  test('add from wishlist, select options for sized pieces, remove, empty state', async ({
    page,
  }) => {
    await seed(page, { wishlist: ['demo-earrings-01', 'demo-ring-01'] });
    await page.goto('/wishlist');
    await expect(page.getByRole('heading', { level: 1, name: 'Pieces You Love.' })).toBeVisible();
    await expect(page.getByText('2 saved pieces')).toBeVisible();
    await page
      .getByRole('button', { name: 'Add to Bag: Lumière Drop Earrings, White Gold' })
      .click();
    await expect(page.getByTestId('wishlist-added')).toContainText('Added Lumière Drop Earrings');
    await expect(headerBag(page, 'Bag, 1 items')).toHaveCount(1);
    await expect(page.getByText('2 saved pieces')).toBeVisible();

    await page.getByRole('link', { name: 'Select Options: Aurelia Solitaire Ring' }).click();
    await expect(page).toHaveURL(/\/products\/demo-ring-01/);
    await expect(page.getByTestId('pdp-wishlist')).toHaveAttribute('aria-pressed', 'true');
    await page.goBack();
    await page.reload();
    await expect(page.getByText('2 saved pieces')).toBeVisible();

    for (const name of ['Lumière Drop Earrings', 'Aurelia Solitaire Ring']) {
      await page.getByRole('button', { name: `Remove ${name} from wishlist` }).click();
    }
    await expect(page.getByRole('heading', { level: 1, name: 'Make It Yours.' })).toBeVisible();
  });

  test('wishlist page passes axe', async ({ page }) => {
    await seed(page, { wishlist: ['demo-earrings-01', 'demo-ring-01', 'demo-bracelet-01'] });
    await page.goto('/wishlist');
    await expect(page.getByTestId('wishlist-grid')).toBeVisible();
    const scan = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    expect(scan.violations).toEqual([]);
  });
});
