/* global fetch, document -- Node 22 test runner and browser-evaluated callbacks */
import { randomUUID } from 'node:crypto';

import process from 'node:process';

import { expect, test as base } from '@playwright/test';

import { serveSyntheticMedia } from './syntheticMedia.js';

/**
 * Phase 19A LIVE integration tests: the built storefront (vite preview) talks through its proxy
 * to the real Phase 15 backend and a disposable MongoDB (`harness.mjs`). No API mocks.
 * Link tokens are read from the harness's test-only delivery adapter (in place of an inbox).
 */
const CONTROL = `http://127.0.0.1:${process.env.AYRA_LIVE_CONTROL_PORT}`;
const PASSWORD = 'live fixture passphrase 1';
const NEW_PASSWORD = 'replacement passphrase 22';

/** Expected API rejections (401/400) appear as Chrome "Failed to load resource" console lines. */
const test = base.extend({
  browserErrors: [
    async ({ page }, use) => {
      // Phase 19B: pages now show the synthetic live catalogue; its images are served locally.
      await serveSyntheticMedia(page.context());
      const errors = [];
      page.on('console', (message) => {
        if (message.type() !== 'error') return;
        const text = message.text();
        if (/Failed to load resource: the server responded with a status of (400|401)/.test(text)) {
          return;
        }
        errors.push(text);
      });
      page.on('pageerror', (error) => errors.push(error.message));
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

const uniqueEmail = (label) => `p19a-${label}-${randomUUID().slice(0, 8)}@example.test`;

async function linkToken(email, kind) {
  await expect
    .poll(async () => (await fetch(`${CONTROL}/token?email=${email}&kind=${kind}`)).status)
    .toBe(200);
  return (await (await fetch(`${CONTROL}/token?email=${email}&kind=${kind}`)).json()).token;
}

async function setClock(offsetMs) {
  await fetch(`${CONTROL}/clock?offsetMs=${offsetMs}`, { method: 'POST' });
}

async function register(page, email, fullName = 'Live Customer') {
  await page.goto('/account/register');
  await page.getByRole('textbox', { name: /Full name/ }).fill(fullName);
  await page.getByRole('textbox', { name: /Email/ }).fill(email);
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByLabel(/^Confirm password/).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create Account' }).click();
  await expect(page.getByTestId('verification-required')).toBeVisible();
}

async function verify(page, email) {
  const token = await linkToken(email, 'verification');
  await page.goto(`/account/verify-email#token=${token}`);
  await expect(page).toHaveURL(/\/account\/verify-email$/);
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByRole('button', { name: 'Verify Email' }).click();
  await expect(page.getByTestId('verified')).toBeVisible();
}

async function signIn(page, email, password = PASSWORD) {
  await page.getByRole('textbox', { name: /Email/ }).fill(email);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
}

async function sessionCookie(page) {
  return (await page.context().cookies()).find((cookie) => cookie.name === 'ayra_session');
}

test.afterEach(async () => setClock(0));

test.describe('LIVE: registration, verification and sign in', () => {
  test('register → verify → sign in → profile → sign out', async ({ page }) => {
    const email = uniqueEmail('journey');
    await register(page, email);
    expect(await sessionCookie(page)).toBeUndefined();

    // Unverified: sign-in is refused with the generic message.
    await page.goto('/account/sign-in');
    await signIn(page, email);
    await expect(page.getByTestId('signIn-error')).toContainText('has not been verified yet');
    expect(await sessionCookie(page)).toBeUndefined();

    await verify(page, email);
    await page.getByRole('link', { name: 'Sign In' }).click();
    await signIn(page, email);
    await expect(page.getByRole('heading', { level: 1, name: 'Your Account.' })).toBeVisible();
    await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
    const cookie = await sessionCookie(page);
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });
    expect(await page.evaluate(() => document.cookie)).not.toContain('ayra_session');

    // Profile: only fullName/mobile are sent; persisted on the server across reloads.
    await page
      .getByRole('navigation', { name: 'Account' })
      .getByRole('link', { name: 'Profile' })
      .click();
    await expect(page.getByRole('textbox', { name: /Email/ })).toHaveValue(email);
    await page.getByRole('textbox', { name: /Mobile/ }).fill('98765 43210');
    await page.getByRole('button', { name: 'Save Profile' }).click();
    await expect(page.getByTestId('profile-saved')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('textbox', { name: /Mobile/ })).toHaveValue('9876543210');

    // Sign out revokes the server session.
    await page.getByRole('button', { name: 'Sign Out' }).click();
    await expect(page.getByTestId('signed-out')).toBeVisible();
    expect(await sessionCookie(page)).toBeUndefined();
    await page.goto('/account/profile');
    await expect(page).toHaveURL(/\/account\/sign-in\?returnTo=%2Faccount%2Fprofile$/);
  });

  test('duplicate registration gets the same neutral response', async ({ page }) => {
    const email = uniqueEmail('dup');
    await register(page, email);
    await register(page, email);
    await expect(page.getByTestId('verification-required')).not.toContainText(/already/i);
  });

  test('a used verification link is rejected and a new link can be requested', async ({ page }) => {
    const email = uniqueEmail('used');
    await register(page, email);
    const token = await linkToken(email, 'verification');
    await verify(page, email);
    // Open the old link in a fresh document (a hash-only change would keep the page mounted).
    await page.goto('/account/sign-in');
    await page.goto(`/account/verify-email#token=${token}`);
    await page.getByLabel(/^Password/).fill(PASSWORD);
    await page.getByRole('button', { name: 'Verify Email' }).click();
    await expect(page.getByTestId('verifyEmail-error')).toContainText('already been used');
  });
});

test.describe('LIVE: sessions', () => {
  async function verifiedCustomer(page, label) {
    const email = uniqueEmail(label);
    await register(page, email);
    await verify(page, email);
    return email;
  }

  test('returnTo is honoured after sign in and the session survives a reload', async ({ page }) => {
    const email = await verifiedCustomer(page, 'return');
    await page.goto('/account/orders');
    await expect(page).toHaveURL(/returnTo=%2Faccount%2Forders/);
    await signIn(page, email);
    await expect(page.getByTestId('orders-empty')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('orders-empty')).toBeVisible();
  });

  test('an expired session asks the customer to sign in again', async ({ page }) => {
    const email = await verifiedCustomer(page, 'expiry');
    await page.goto('/account/sign-in?returnTo=/account/profile');
    await signIn(page, email);
    await expect(page.getByRole('textbox', { name: /Full name/ })).toBeVisible();
    await setClock(25 * 60 * 60 * 1000); // customer session: 24 h absolute
    await page.getByRole('textbox', { name: /Full name/ }).fill('Renamed Customer');
    await page.getByRole('button', { name: 'Save Profile' }).click();
    await expect(page.getByTestId('session-expired')).toBeVisible();
    await expect(page).toHaveURL(/reason=expired/);
  });

  test('signing out in one tab signs out the other', async ({ page, context }) => {
    const email = await verifiedCustomer(page, 'tabs');
    await page.goto('/account/sign-in');
    await signIn(page, email);
    await expect(page.getByRole('heading', { level: 1, name: 'Your Account.' })).toBeVisible();
    const other = await context.newPage();
    await other.goto('/account/profile');
    await expect(other.getByRole('textbox', { name: /Full name/ })).toBeVisible();
    await page.getByRole('button', { name: 'Sign Out' }).click();
    await expect(other).toHaveURL(/\/account\/sign-in/);
  });

  test('password reset ends existing sessions and the new password works', async ({
    page,
    browser,
  }) => {
    const email = await verifiedCustomer(page, 'reset');
    await page.goto('/account/sign-in');
    await signIn(page, email);
    await expect(page.getByRole('heading', { level: 1, name: 'Your Account.' })).toBeVisible();

    const recovery = await browser.newContext();
    const tab = await recovery.newPage();
    await tab.goto('/account/forgot-password');
    await tab.getByRole('textbox', { name: /Email/ }).fill(email);
    await tab.getByRole('button', { name: 'Request Reset Link' }).click();
    await expect(tab.getByTestId('reset-requested')).toBeVisible();
    const token = await linkToken(email, 'recovery');
    await tab.goto(`/account/reset-password#token=${token}`);
    await expect(tab).toHaveURL(/\/account\/reset-password$/);
    await tab.getByLabel(/^New password/).fill(NEW_PASSWORD);
    await tab.getByLabel(/^Confirm new password/).fill(NEW_PASSWORD);
    await tab.getByRole('button', { name: 'Reset Password' }).click();
    await expect(tab.getByTestId('password-changed')).toBeVisible();
    await recovery.close();

    // The first browser's session was revoked by the reset.
    await page.reload();
    await expect(page).toHaveURL(/\/account\/sign-in/);
    await signIn(page, email, PASSWORD);
    await expect(page.getByTestId('signIn-error')).toBeVisible();
    await signIn(page, email, NEW_PASSWORD);
    await expect(page.getByRole('heading', { level: 1, name: 'Your Account.' })).toBeVisible();
  });

  test('forgot password is neutral for unknown emails', async ({ page }) => {
    await page.goto('/account/forgot-password');
    await page.getByRole('textbox', { name: /Email/ }).fill(uniqueEmail('nobody'));
    await page.getByRole('button', { name: 'Request Reset Link' }).click();
    await expect(page.getByTestId('reset-requested')).toContainText('If an account exists');
  });
});

test.describe('LIVE: guest storefront', () => {
  test('guest bag works and checkout asks the customer to sign in', async ({ page }) => {
    // Phase 20B: a seeded piece (an unseeded slug correctly answers 404, which raced this check).
    await page.goto('/products/synthetic-earrings-01');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.goto('/checkout');
    await expect(page).toHaveURL(/\/account\/sign-in\?returnTo=%2Fcheckout/);
  });
});
