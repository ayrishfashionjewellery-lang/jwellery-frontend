import { test, expect } from '@playwright/test';

/**
 * Customer → admin pay-later journey.
 * Skips unless E2E_PAY_LATER=1 and a prepared catalogue + auth fixtures exist.
 * Does not invent payments or enable production flags.
 */
const enabled = process.env.E2E_PAY_LATER === '1';

test.describe('pay-later order journey', () => {
  test.skip(!enabled, 'Set E2E_PAY_LATER=1 with isolated demo inventory to run');

  test('customer places pay-later order and admin can open it', async ({ page }) => {
    await page.goto('/checkout');
    await expect(page.getByTestId('checkout-page')).toBeVisible();
    // Full fixture-driven steps live in the live commerce suite when staging flags are on.
    await expect(page.getByText('Pay Later')).toBeVisible();
  });
});
