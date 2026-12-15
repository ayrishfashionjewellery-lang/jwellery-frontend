import { expect, test } from './fixtures.js';

const RING = {
  productId: 'demo-ring-01',
  variantId: 'demo-ring-01--yellow-gold--12',
  options: { metal: 'yellow-gold', size: '12' },
  quantity: 1,
  addedAt: 1,
};

async function seed(page, lines) {
  await page.addInitScript((stored) => {
    localStorage.setItem('ayra:bag:v2', JSON.stringify({ version: 2, lines: stored }));
  }, lines);
}

test.describe('sticky View Bag bar', () => {
  test('shows the count and subtotal on shopping pages and opens the bag', async ({ page }) => {
    await seed(page, [RING]);
    await page.goto('/');
    const bar = page.getByTestId('sticky-view-bag');
    await expect(bar).toBeVisible();
    await expect(bar).toHaveAttribute('aria-label', 'View Bag, 1 piece, ₹1,85,000');
    await expect(bar).toHaveCSS('overflow', 'visible');
    const box = await bar.boundingBox();
    const viewport = page.viewportSize();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
    await bar.click();
    await expect(page).toHaveURL(/\/bag$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Shopping Bag' })).toBeVisible();
    await expect(page.getByTestId('sticky-view-bag')).toHaveCount(0);
  });

  test('appears after a successful add, updates the count, and hides when empty', async ({
    page,
  }) => {
    await page.goto('/products/demo-earrings-01');
    await expect(page.getByTestId('sticky-view-bag')).toHaveCount(0);
    await page.getByTestId('add-to-bag').click();
    const bar = page.getByTestId('sticky-view-bag');
    await expect(bar).toBeVisible();
    await expect(bar).toContainText('1 piece');
    await expect(page).toHaveURL(/\/products\/demo-earrings-01/);
    await page.goto('/shop/earrings');
    await expect(page.getByTestId('sticky-view-bag')).toBeVisible();
    await page.goto('/bag');
    await expect(page.getByTestId('sticky-view-bag')).toHaveCount(0);
    await page.getByRole('button', { name: 'Remove: Lumière Drop Earrings' }).click();
    await page.goto('/wishlist');
    await expect(page.getByTestId('sticky-view-bag')).toHaveCount(0);
  });

  test('stays off checkout and account pages', async ({ page }) => {
    await seed(page, [RING]);
    await page.goto('/checkout');
    await expect(page.getByTestId('sticky-view-bag')).toHaveCount(0);
    await page.goto('/account/sign-in');
    await expect(page.getByTestId('sticky-view-bag')).toHaveCount(0);
  });
});
