import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium, expect } from '@playwright/test';

const [loginFile, evidence] = process.argv.slice(2);
const { signInUrl, username, password, customerLogin } = JSON.parse(
  await readFile(loginFile, 'utf8'),
);
const { origin, hostname, protocol } = new URL(signInUrl);
assert.equal(protocol, 'http:');
assert.equal(hostname, '127.0.0.1');
assert.equal(username, 'adm03.preview');
assert.equal(customerLogin?.email, 'acceptance-customer@example.test');
await mkdir(evidence, { recursive: true });

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  await context.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
  const page = await context.newPage();
  const errors = [];
  const failures = [];
  const violations = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400)
      failures.push([new URL(response.url()).pathname, response.status()]);
  });
  const goto = (path) => page.goto(origin + '/admin/' + path);
  const heading = (name) => page.getByRole('heading', { name, exact: true, level: 1 });
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
  const req = (path, options = {}) =>
    context.request.fetch(origin + '/api/v1' + path, {
      ...options,
      headers: { Origin: origin, 'X-Ayra-Session': 'admin', ...options.headers },
    });
  const json = async (path, options, status = 200) => {
    const response = await req(path, options);
    assert.equal(response.status(), status, path);
    return response.json();
  };
  const cid = 'adm03-acceptance-customer';
  const suffix = Date.now().toString(36).toUpperCase();
  const percentageCode = 'ACCEPT-10-' + suffix;
  const fixedCode = 'ACCEPT-FIXED-' + suffix;
  const customers = '/admin/customers';
  const discounts = '/admin/discounts';
  const assertNoSecrets = (result) =>
    assert.doesNotMatch(
      JSON.stringify(result),
      /"(?:passwordHash|googleUid|authVersion|adminMfaSecret|sessionDigest|recovery|verification|_id)"/,
    );

  await goto('customers');
  await expect(page).toHaveURL(signInUrl);
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await button('Log in').click();
  await expect(page).not.toHaveURL(signInUrl);
  await goto('customers');
  await expect(heading('Customers')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Staff & Access', exact: true })).toBeVisible();
  await expect(page.getByText(/of 27 customers/i)).toBeVisible();
  await button('Next').click();
  await expect(page.getByText('Page 2 of 3', { exact: true })).toBeVisible();
  const search = page.getByPlaceholder(/Search name, email or phone/i);
  await search.fill('No synthetic match');
  await expect(page.getByText(/No matching customers/i)).toBeVisible();
  await search.fill('Acceptance Customer');
  await expect(page.getByRole('link', { name: 'Acceptance Customer', exact: true })).toBeVisible();
  await page.getByLabel('Registration date').selectOption('7d');
  await page.getByLabel('Sort customers').selectOption('name:asc');
  await page.getByRole('link', { name: 'Acceptance Customer', exact: true }).click();
  await expect(heading('Acceptance Customer')).toBeVisible();
  await expect(page.getByText('Saved addresses are unavailable.')).toBeVisible();
  await expect(page.getByText('Sandbox', { exact: true })).toBeVisible();

  const guest = await browser.newContext();
  assert.equal((await guest.request.get(origin + '/api/v1' + customers)).status(), 401);
  const logIn = () =>
    guest.request.post(origin + '/api/v1/auth/login', {
      headers: { Origin: origin },
      data: customerLogin,
    });
  assert.equal((await logIn()).status(), 200);
  assert.equal((await guest.request.get(origin + '/api/v1' + customers)).status(), 401);
  const authCookie = (await guest.cookies()).find((c) => c.name === 'ayra_session');
  assert(authCookie);
  const swapped = await guest.request.get(origin + '/api/v1' + customers, {
    headers: { Cookie: 'ayra_admin_session=' + authCookie.value, 'X-Ayra-Session': 'admin' },
  });
  assert.equal(swapped.status(), 401);

  await page
    .getByLabel('Internal customer notes')
    .fill('Acceptance note stored on the isolated API');
  await button('Save notes').click();
  await expect(
    page
      .getByRole('region', { name: 'Customer Notes' })
      .getByText('Acceptance note stored on the isolated API', { exact: true }),
  ).toBeVisible();
  await button('Deactivate account').click();
  let dialog = page.getByRole('dialog');
  await expect(button('Deactivate account', dialog)).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await button('Deactivate account').click();
  await dialog.getByLabel('Reason').fill('Isolated session revocation check');
  await button('Deactivate account', dialog).click();
  await expect(button('Activate account')).toBeVisible();
  const oldSession = await guest.request.get(origin + '/api/v1/auth/session');
  assert.equal((await oldSession.json()).data.customer, null);
  await button('Activate account').click();
  await dialog.getByLabel('Reason').fill('Isolated account reactivation check');
  await button('Activate account', dialog).click();
  await expect(button('Deactivate account')).toBeVisible();
  assert.equal((await logIn()).status(), 200);
  await guest.close();
  const record = await json(customers + '/' + cid);
  assert.equal(record.data.customer.totalSpentPaise, null);
  assert.equal(record.data.customer.ordersCount, null);
  assert.equal(record.data.customer.addresses, null);
  assertNoSecrets(record);
  await json(customers + '?q%5B%24ne%5D=x', {}, 400);
  await json(
    customers + '/' + cid + '/notes',
    {
      method: 'POST',
      headers: { Origin: 'https://untrusted.example.test' },
      data: { body: 'Blocked origin' },
    },
    403,
  );
  await json(
    customers + '/' + cid + '/notes',
    { method: 'POST', data: { body: 'x', actorId: 'unexpected' } },
    400,
  );

  await goto('discounts');
  await expect(heading('Discounts & Coupons')).toBeVisible();
  const create = page.getByRole('link', { name: /Create discount/i });
  await create.click();
  await expect(heading('Create Discount')).toBeVisible();
  await page.locator('#disc-name').fill('Acceptance Percentage');
  await page.locator('#disc-code').fill(percentageCode);
  await page.locator('#disc-amount').fill('10.25');
  await page.locator('#disc-cap').fill('20.15');
  await page.locator('#disc-min').fill('50.25');
  await page.locator('#disc-scope-select').selectOption('categories');
  await page.getByRole('checkbox', { name: 'Acceptance Rings' }).check();
  await page.locator('#disc-elig-select').selectOption('selected_customers');
  await page.getByRole('checkbox', { name: /Acceptance Customer/ }).check();
  await page.locator('#disc-total-limit').fill('20');
  await page.locator('#disc-per-cust').fill('1');
  await page.locator('#disc-start').fill('2020-01-01T09:00');
  await button('Create discount').click();
  await expect(heading('Acceptance Percentage')).toBeVisible();
  const id = new URL(page.url()).pathname.split('/').at(-1);
  const percent = (await json(discounts + '/' + id)).data.discount;
  assert.deepEqual(
    [
      percent.discountValue,
      percent.maxDiscountPaise,
      percent.minPurchasePaise,
      percent.revision,
      percent.startsAt,
    ],
    [10.25, 2015, 5025, 0, '2020-01-01T09:00:00.000Z'],
  );
  await page.locator('#disc-name').fill('Acceptance Percentage Edited');
  await button('Save changes').click();
  await expect(
    page.getByText('Saved promotion ' + percentageCode + '.', { exact: true }),
  ).toBeVisible();
  assert.equal((await json(discounts + '/' + id)).data.discount.revision, 1);
  await json(
    discounts + '/' + id,
    { method: 'PATCH', data: { name: 'Stale write', revision: 0 } },
    409,
  );
  const race = await Promise.all(
    ['A', 'B'].map((name) =>
      req(discounts + '/' + id, {
        method: 'PATCH',
        data: { description: 'Concurrent ' + name, revision: 1 },
      }),
    ),
  );
  assert.deepEqual(race.map((r) => r.status()).sort(), [200, 409]);
  await goto('discounts');
  const row = page.getByRole('row').filter({ hasText: percentageCode });
  await button('Enable', row).click();
  await expect(button('Disable', row)).toBeVisible();
  const preview = (
    await json(discounts + '/' + id + '/preview', {
      method: 'POST',
      data: {
        customerId: cid,
        items: [{ productId: 'adm03-acceptance-ring', subtotalPaise: 30000 }],
      },
    })
  ).data.preview;
  assert.deepEqual(
    [preview.eligible, preview.discountPaise, preview.applied, preview.redemptionReserved],
    [true, 2015, false, false],
  );
  await button('Disable', row).click();
  await expect(button('Enable', row)).toBeVisible();
  const {
    createdAt,
    updatedAt,
    archivedAt,
    id: unused,
    status,
    isActive,
    revision,
    redemptionCount,
    checkoutApplied,
    redemptionTelemetryAvailable,
    ...duplicate
  } = percent;
  const duplicateResult = await json(discounts, { method: 'POST', data: duplicate }, 409);
  assert.equal(duplicateResult.error.code, 'COUPON_CODE_CONFLICT');
  await json(
    discounts,
    {
      method: 'POST',
      data: {
        ...duplicate,
        code: 'INVALID-FIXED-' + suffix,
        discountType: 'fixed',
        discountValue: 1.5,
        maxDiscountPaise: null,
      },
    },
    400,
  );
  await button('Archive', row).click();
  await button('Archive promotion', page.getByRole('dialog')).click();
  await expect(row.getByText('Archived', { exact: true })).toBeVisible();

  await create.click();
  await page.locator('#disc-name').fill('Acceptance Fixed');
  await page.locator('#disc-code').fill(fixedCode);
  await page.locator('input[value="fixed"]').check();
  await page.locator('#disc-amount').fill('125.50');
  await page.locator('#disc-start').fill('2035-01-01T10:00');
  await page.locator('#disc-end').fill('2035-01-31T10:00');
  await page.locator('#disc-scope-select').selectOption('collections');
  await page.getByRole('checkbox', { name: 'Acceptance Edit' }).check();
  await button('Create discount').click();
  await expect(heading('Acceptance Fixed')).toBeVisible();
  const fixedId = new URL(page.url()).pathname.split('/').at(-1);
  assert.equal((await json(discounts + '/' + fixedId)).data.discount.discountValue, 12550);
  await goto('discounts');
  const fixedRow = page.getByRole('row').filter({ hasText: fixedCode });
  await button('Enable', fixedRow).click();
  await expect(fixedRow.getByText('Scheduled', { exact: true })).toBeVisible();

  // Verify uncapped percentage discount + clearing caps & optional usage limits via UI edit
  const uncappedCode = 'ACCEPT-OPEN-' + suffix;
  await create.click();
  await expect(heading('Create Discount')).toBeVisible();
  await page.locator('#disc-name').fill('Acceptance Uncapped Percentage');
  await page.locator('#disc-code').fill(uncappedCode);
  await page.locator('#disc-amount').fill('15');
  await page.locator('#disc-cap').fill('40');
  await page.locator('#disc-total-limit').fill('25');
  await page.locator('#disc-start').fill('2026-01-01T09:00');
  await button('Create discount').click();
  await expect(heading('Acceptance Uncapped Percentage')).toBeVisible();
  const uncappedId = new URL(page.url()).pathname.split('/').at(-1);
  await page.locator('#disc-cap').fill('');
  await page.locator('#disc-total-limit').fill('');
  await button('Save changes').click();
  await expect(
    page.getByText('Saved promotion ' + uncappedCode + '.', { exact: true }),
  ).toBeVisible();
  const clearedDiscount = (await json(discounts + '/' + uncappedId)).data.discount;
  assert.deepEqual(
    [clearedDiscount.discountValue, clearedDiscount.maxDiscountPaise, clearedDiscount.usageLimits],
    [15, null, { totalLimit: null, perCustomerLimit: null }],
  );

  await goto('access');
  await expect(heading('Staff & Access')).toBeVisible();
  await expect(page.getByText('Legacy administrator', { exact: true }).first()).toBeVisible();
  const access = (await json('/admin/access')).data;
  assertNoSecrets(access);
  assert.equal(access.capabilities.proposedRolesActive, false);
  const owner = access.staff.find((staff) => staff.username === username);
  await json(
    '/admin/access/staff/' + owner.id + '/status',
    { method: 'PATCH', data: { status: 'disabled' } },
    503,
  );
  await json(
    '/admin/access/staff/' + owner.id + '/role',
    { method: 'PATCH', data: { role: 'store_owner' } },
    503,
  );
  await json(
    '/admin/access/invitations',
    { method: 'POST', data: { email: 'unapproved@example.test', role: 'store_owner' } },
    503,
  );
  await page.getByRole('tab', { name: /Roles/ }).click();
  const matrix = page.getByRole('region', { name: 'Permission matrix table' });
  await expect(matrix).toBeVisible();
  assert.equal(access.roleMatrix.order_manager.includes('inventory:write'), false);
  await page.getByRole('tab', { name: /Access History/ }).click();
  await expect(page.getByText('customer.note_created', { exact: true }).first()).toBeVisible();
  const audit = await json('/admin/access/audit');
  assertNoSecrets(audit);
  assert.doesNotMatch(
    JSON.stringify(audit),
    /Acceptance note stored|Isolated session revocation check/,
  );

  for (const width of [320, 390, 768, 1440, 1920]) {
    await page.setViewportSize({ width, height: 960 });
    for (const [path, title, key] of [
      ['customers', 'Customers', 'customers'],
      ['customers/' + cid, 'Acceptance Customer', 'customer-profile'],
      ['discounts', 'Discounts & Coupons', 'discounts'],
      ['discounts/' + fixedId, 'Acceptance Fixed', 'discount-editor'],
      ['access', 'Staff & Access', 'access'],
    ]) {
      await goto(path);
      await expect(heading(title)).toBeVisible();
      const dimensions = await page.evaluate(() => ({
        viewport: innerWidth,
        content: document.documentElement.scrollWidth,
      }));
      assert(
        dimensions.content <= dimensions.viewport + 1,
        key + ' overflows at ' + width + ': ' + JSON.stringify(dimensions),
      );
      if (width === 1440) {
        const auditResult = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
          .analyze();
        violations.push(
          ...auditResult.violations.map((v) => ({
            key,
            id: v.id,
            impact: v.impact,
            nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })),
          })),
        );
      }
      if ([390, 1440].includes(width))
        await page.screenshot({
          path: join(evidence, key + '-' + width + '.png'),
          fullPage: true,
          animations: 'disabled',
        });
    }
  }
  // Verify ADM-01 and ADM-02 workspaces remain unaffected in live authenticated session
  for (const [admPath, admTitle, expectedText] of [
    ['', 'Overview', null],
    ['products', 'Product studio', 'Acceptance Ring'],
    ['categories', 'Categories', 'Acceptance Rings'],
    ['collections', 'Collections', 'Acceptance Edit'],
    ['inventory', 'Inventory.', null],
    ['media', 'Media Library', null],
    ['orders', 'Orders.', null],
    ['settings', 'Settings', null],
  ]) {
    await goto(admPath);
    await expect(heading(admTitle)).toBeVisible();
    if (expectedText) {
      await expect(page.getByText(expectedText, { exact: true }).first()).toBeVisible();
    }
  }

  const settings = (await json('/admin/settings')).data.settings;
  assert.deepEqual(
    [
      settings.commercialPurchasingEnabled,
      settings.codEnabled,
      settings.readiness.cloudinaryUploads,
    ],
    [false, false, 'unavailable'],
  );
  const result = {
    browserErrors: errors,
    unexpectedHttpFailures: failures,
    axeViolations: violations,
    viewports: [320, 390, 768, 1440, 1920],
  };
  await writeFile(join(evidence, 'acceptance-results.json'), JSON.stringify(result, null, 2));
  assert.deepEqual(errors, []);
  assert.deepEqual(failures, []);
  assert.deepEqual(violations, []);
  process.stdout.write(
    JSON.stringify({
      axeViolations: violations.map((v) => [v.key, v.id, v.nodes.length]),
      result: 'Browser workflows and API checks passed',
    }) + '\n',
  );
} finally {
  await browser.close();
}
