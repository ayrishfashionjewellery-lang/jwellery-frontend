import AxeBuilder from '@axe-core/playwright';

import { expect, test as baseTest } from './fixtures.js';

/**
 * Phase 19A storefront authentication UI — MOCKED API (page.route). Layout, accessibility and
 * error presentation only; the real backend is exercised in client/e2e-live (LIVE tests).
 * Expected 4xx API answers produce Chrome "Failed to load resource" console lines, which this
 * file alone tolerates; any other console error still fails the test.
 */
const test = baseTest.extend({
  browserErrors: [
    async ({ page }, use) => {
      const errors = [];
      page.on('console', (message) => {
        if (message.type() !== 'error') return;
        if (
          /Failed to load resource: the server responded with a status of 4\d\d/.test(
            message.text(),
          )
        ) {
          return;
        }
        errors.push(message.text());
      });
      page.on('pageerror', (error) => errors.push(error.message));
      await use(errors);
      expect(errors, 'unexpected browser errors').toEqual([]);
    },
    { auto: true },
  ],
});

const TAGS = ['wcag2a', 'wcag2aa', 'wcag22aa'];
const WIDTHS = [320, 375, 390, 430, 480, 768, 1024, 1280, 1440, 1920];
const CUSTOMER = {
  id: 'c0ffee0000000000000000aa',
  fullName: 'Test Customer',
  email: 'test@example.com',
  mobile: null,
  emailVerified: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};
const envelope = (data) => ({ success: true, data, requestId: 'e2e' });
const failure = (code) => ({ success: false, error: { code, message: 'x' }, requestId: 'e2e' });

async function mockSignedIn(page, customer = CUSTOMER) {
  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({ json: envelope({ customer }) }),
  );
}

async function noHorizontalOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
}

test.describe('Phase 19A auth screens (MOCKED API)', () => {
  test('auth and account screens fit every width without horizontal overflow', async ({
    page,
  }, info) => {
    test.skip(
      info.project.name !== 'desktop-1440',
      'Widths are set explicitly; one run is enough.',
    );
    test.setTimeout(120_000);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ['/account/sign-in', '/account/register', '/account/verify-email']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        expect(await noHorizontalOverflow(page), `${path} at ${width}`).toBe(true);
      }
    }
    await mockSignedIn(page);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/account/profile');
      await expect(page.getByRole('textbox', { name: /Full name/ })).toBeVisible();
      expect(await noHorizontalOverflow(page), `profile at ${width}`).toBe(true);
    }
  });

  test('account overview shows the authenticated name and supports keyboard navigation', async ({
    page,
  }) => {
    const fullName = 'Ananya Rajeshwari ' + 'Viswanathan'.repeat(5);
    await mockSignedIn(page, { ...CUSTOMER, fullName });
    await page.goto('/account');

    const dashboard = page.getByTestId('account-page');
    const heading = dashboard.getByRole('heading', { level: 1, name: fullName });
    await expect(heading).toBeVisible();
    await expect(dashboard.getByText('AV', { exact: true })).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);
    expect(await heading.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true,
    );

    const navigation = dashboard.getByRole('navigation', { name: 'Account' });
    const overview = navigation.getByRole('link', { name: 'Overview' });
    await expect(overview).toHaveAttribute('aria-current', 'page');
    const cards = [
      ['Personal Details', '/account/profile'],
      ['Saved Addresses', '/account/addresses'],
      ['My Orders', '/account/orders'],
      ['Your Wishlist', '/wishlist'],
    ].map(([name, path]) => ({
      link: dashboard.getByRole('link', { name: new RegExp(name) }),
      path,
    }));
    for (const { link, path } of cards) await expect(link).toHaveAttribute('href', path);

    const [first, second] = await Promise.all(
      cards.slice(0, 2).map(({ link }) => link.boundingBox()),
    );
    if (page.viewportSize().width >= 600) {
      expect(first.y).toBe(second.y);
      expect(first.x).toBeLessThan(second.x);
    } else {
      expect(first.x).toBe(second.x);
      expect(first.y).toBeLessThan(second.y);
    }

    const scan = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(scan.violations).toEqual([]);

    const edit = dashboard.getByRole('link', { name: 'Edit Profile' });
    const assistance = dashboard.getByRole('link', { name: /Client Assistance/ });
    await edit.focus();
    for (const control of [
      overview,
      navigation.getByRole('link', { name: 'Profile' }),
      navigation.getByRole('link', { name: 'Addresses' }),
      navigation.getByRole('link', { name: 'Orders' }),
      navigation.getByRole('link', { name: 'Wishlist' }),
      navigation.getByRole('button', { name: 'Sign Out' }),
      ...cards.map(({ link }) => link),
      assistance,
    ]) {
      await page.keyboard.press('Tab');
      await expect(control).toBeFocused();
    }
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/assistance$/);

    await page.goBack();
    await cards[0].link.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
  });

  test('sign-in failure is generic, announced and accessible', async ({ page }) => {
    await page.route('**/api/v1/auth/login', (route) =>
      route.fulfill({ status: 401, json: failure('INVALID_CREDENTIALS') }),
    );
    await page.goto('/account/sign-in');
    await page.getByRole('textbox', { name: /Email/ }).fill('test@example.com');
    await page.getByLabel(/^Password/).fill('wrong-password');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    const error = page.getByTestId('signIn-error');
    await expect(error).toHaveAttribute('role', 'alert');
    await expect(error).toContainText('The email or password is incorrect');
    await expect(page.getByLabel(/^Password/)).toHaveValue('');
    // Let the submit button's loading→idle fade finish before measuring contrast.
    await expect(page.getByRole('button', { name: 'Sign In', exact: true })).not.toHaveAttribute(
      'aria-busy',
    );
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    const scan = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(scan.violations).toEqual([]);
  });

  test('rate limiting is explained without exposing server text', async ({ page }) => {
    await page.route('**/api/v1/auth/login', (route) =>
      route.fulfill({
        status: 429,
        headers: { 'Retry-After': '60' },
        json: failure('RATE_LIMITED'),
      }),
    );
    await page.goto('/account/sign-in');
    await page.getByRole('textbox', { name: /Email/ }).fill('test@example.com');
    await page.getByLabel(/^Password/).fill('any-password');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(page.getByTestId('signIn-error')).toContainText('Too many attempts');
  });

  test('verification-required state after registration is accessible', async ({ page }) => {
    await page.route('**/api/v1/auth/register', (route) =>
      route.fulfill({ status: 202, json: envelope({ accepted: true }) }),
    );
    await page.goto('/account/register');
    await page.getByRole('textbox', { name: /Full name/ }).fill('Test Customer');
    await page.getByRole('textbox', { name: /Email/ }).fill('test@example.com');
    await page.getByLabel(/^Password/).fill('correct horse battery staple');
    await page.getByLabel(/^Confirm password/).fill('correct horse battery staple');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page.getByTestId('verification-required')).toBeFocused();
    const scan = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(scan.violations).toEqual([]);
  });

  test('the verification token leaves the address bar immediately', async ({ page }) => {
    await page.goto(`/account/verify-email#token=${'T'.repeat(43)}`);
    await expect(page.getByLabel(/^Password/)).toBeVisible();
    await expect(page).toHaveURL(/\/account\/verify-email$/);
    expect(await page.evaluate(() => window.location.href)).not.toContain('TTTT');
  });

  test('signed-in header shows the same account control with a session-aware name', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-1440', 'Account control is in the desktop header.');
    await page.goto('/');
    const guest = page.getByRole('link', { name: 'Account' }).filter({ visible: true }).first();
    const guestBox = await guest.boundingBox();
    await mockSignedIn(page);
    await page.reload();
    const member = page
      .getByRole('link', { name: 'Account, signed in' })
      .filter({ visible: true })
      .first();
    await expect(member).toHaveAttribute('href', '/account');
    expect(await member.boundingBox()).toEqual(guestBox);
  });
});
