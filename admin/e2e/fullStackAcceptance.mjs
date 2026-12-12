import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MongoClient } from '../../../backend/node_modules/mongodb/lib/index.js';
import AxeBuilder from '../../node_modules/@axe-core/playwright/dist/index.mjs';
import { chromium } from '../../node_modules/playwright-core/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(__dirname, '../..');
const BACKEND_ROOT = path.resolve(FRONTEND_ROOT, '../backend');
const ADMIN_USERNAME = 'p23ea-admin';
const ADMIN_PASSWORD = 'Phase23EA-Acceptance-Pass-2026!';
const CLIENT_PORT = 5198;
const API_PORT = 5018;
const CLIENT_ORIGIN = `http://localhost:${CLIENT_PORT}`;
const ADMIN_URL = `${CLIENT_ORIGIN}/admin`;
const API_URL = `http://localhost:${API_PORT}`;
const MONGO_URI = 'mongodb://127.0.0.1:60688/?replicaSet=ayp23ea';
const DB_NAME = 'ayra_phase23ea_test';

const SYNTHETIC_SVG = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800"><rect width="600" height="800" fill="#FAF8F3"/><rect x="30" y="30" width="540" height="740" fill="#E9DFD0" stroke="#B69B69" stroke-width="3"/><circle cx="300" cy="390" r="105" fill="none" stroke="#B69B69" stroke-width="18"/><text x="300" y="640" font-family="serif" font-size="22" text-anchor="middle" fill="#302A24">AYRA ACCEPTANCE</text></svg>`,
);

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function waitForUrl(url, label, timeoutMs = 45_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // ignore until ready
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${label} (${url})`);
}

function startChild(cmd, args, cwd, env, logFile) {
  const child = spawn(cmd, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  const append = (chunk) => {
    logs = (logs + chunk.toString()).slice(-8000);
  };
  child.stdout.on('data', append);
  child.stderr.on('data', append);
  child.on('exit', (code) => {
    if (logFile) {
      fs.writeFile(logFile, logs).catch(() => {});
    }
    if (code !== null && code !== 0) {
      process.stderr.write(`[${path.basename(cwd)}] exited with code ${code}\n${logs}\n`);
    }
  });
  return child;
}

async function main() {
  const runId = Date.now().toString(36);
  const logDir = path.join(FRONTEND_ROOT, 'admin/artifacts/phase23ea/acceptance');
  await fs.mkdir(logDir, { recursive: true });

  const backendProc = startChild(
    'node',
    ['--env-file-if-exists=.env', 'src/server.js'],
    BACKEND_ROOT,
    {
      NODE_ENV: 'development',
      PORT: String(API_PORT),
      CLIENT_ORIGIN,
      ADMIN_ORIGIN: CLIENT_ORIGIN,
      LOG_LEVEL: 'warn',
      MONGODB_URI: MONGO_URI,
      MONGODB_DB_NAME: DB_NAME,
    },
    path.join(logDir, 'backend.log'),
  );

  const clientProc = startChild(
    'npm',
    [
      'run',
      'dev',
      '--workspace',
      '@jewellery/client',
      '--',
      '--port',
      String(CLIENT_PORT),
      '--bypass-lock',
    ],
    FRONTEND_ROOT,
    {
      API_PROXY_TARGET: API_URL,
    },
    path.join(logDir, 'client.log'),
  );

  const mongo = new MongoClient(MONGO_URI);
  let browser;
  const results = {};

  try {
    await waitForUrl(`${API_URL}/api/v1/health`, 'isolated backend');
    await waitForUrl(`${API_URL}/api/v1/ready`, 'isolated backend DB readiness');
    await waitForUrl(CLIENT_ORIGIN, 'isolated unified frontend');
    await mongo.connect();
    const db = mongo.db(DB_NAME);

    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    const apiResponses = [];
    const unexpectedErrors = [];
    page.on('pageerror', (err) => unexpectedErrors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Deliberate 404 image test or temporary 503 error-recovery test
        if (!text.includes('404 (Not Found)') && !text.includes('503 (Service Unavailable)')) {
          unexpectedErrors.push(`console: ${text}`);
        }
      }
    });
    page.on('response', (res) => {
      const url = res.url();
      if (url.startsWith(`${CLIENT_ORIGIN}/api/v1/`)) {
        apiResponses.push({
          path: new URL(url).pathname,
          method: res.request().method(),
          status: res.status(),
        });
      }
    });

    // External image bytes handler only (never touching /api/v1/)
    await page.route('https://res.cloudinary.com/ayra-synthetic/**', (route) => {
      if (route.request().url().includes('missing-404')) {
        return route.fulfill({ status: 404, body: 'Not Found' });
      }
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: SYNTHETIC_SVG });
    });

    // 1. Protected routes redirect fail-closed when unauthenticated
    for (const p of [
      '/products',
      '/categories',
      '/collections',
      '/inventory',
      '/orders',
      '/media',
      '',
    ]) {
      await page.goto(`${ADMIN_URL}${p}`, { waitUntil: 'networkidle' });
      assert(
        page.url().includes('/admin/login'),
        `Expected fail-closed redirect for ${p}, got ${page.url()}`,
      );
    }
    results.protectedRoutesFailClosed = true;

    // 2. Real administrator login + overview + session restoration on reload
    await page.getByLabel('Username').fill(ADMIN_USERNAME);
    await page.getByLabel('Password', { exact: true }).fill(ADMIN_PASSWORD);
    await page.getByRole('button', { name: 'Sign In to Operations' }).click();
    await page.waitForURL(new RegExp(`^${ADMIN_URL}/?$`));
    await page
      .getByRole('heading', { level: 1, name: 'AYRA Catalogue & Operations Overview' })
      .waitFor();
    await page.getByText('GET /api/v1/ready').waitFor();
    const readyRow = page.locator('div', { hasText: 'GET /api/v1/ready' }).first();
    assert(await readyRow.isVisible(), 'Expected runtime probe /ready visible');

    await page.reload({ waitUntil: 'networkidle' });
    await page
      .getByRole('heading', { level: 1, name: 'AYRA Catalogue & Operations Overview' })
      .waitFor();
    results.loginAndSessionRestoration = true;

    // Verify quick action links work
    await page.getByRole('link', { name: 'Manage Inventory' }).click();
    await page.waitForURL(`${ADMIN_URL}/inventory`);
    results.quickActionNavigation = true;

    // 3. Create Category via live backend API
    const catSlug = `p23ea-rings-${runId}`;
    const catName = `P23EA Rings ${runId}`;
    await page.getByRole('link', { name: 'Categories' }).click();
    await page.waitForURL(`${ADMIN_URL}/categories`);
    await page.getByRole('button', { name: 'Add Category' }).click();
    await page.locator('#cat-name').fill(catName);
    await page.locator('#cat-slug').fill(catSlug);
    await page.locator('#cat-status').selectOption('active');
    await page.getByRole('button', { name: 'Save Category' }).click();
    await page.getByText(catName).first().waitFor();
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByText(catName).first().waitFor();
    results.categoriesLiveCrud = true;

    // 4. Create Collection via live backend API
    const colSlug = `p23ea-atelier-${runId}`;
    const colName = `P23EA Atelier ${runId}`;
    await page.getByRole('link', { name: 'Collections' }).click();
    await page.waitForURL(`${ADMIN_URL}/collections`);
    await page.getByRole('button', { name: 'Add Collection' }).click();
    await page.locator('#col-name').fill(colName);
    await page.locator('#col-slug').fill(colSlug);
    await page.locator('#col-status').selectOption('active');
    await page.getByRole('button', { name: 'Save Collection' }).click();
    await page.getByText(colName).first().waitFor();
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByText(colName).first().waitFor();
    results.collectionsLiveCrud = true;

    // 5. Create Product + keyboard nav across tabs + photography preview + Edit & Persist
    const prodSlug = `p23ea-band-${runId}`;
    const prodName = `Solitaire Brass Band ${runId}`;
    await page.getByRole('link', { name: 'Products' }).click();
    await page.waitForURL(`${ADMIN_URL}/products`);
    await page.getByRole('link', { name: 'Create Product' }).click();
    await page.waitForURL(`${ADMIN_URL}/products/new`);
    await page.locator('#ed-name').fill(prodName);
    await page.locator('#ed-slug').fill(prodSlug);
    await page.locator('#ed-category').selectOption({ label: catName });
    await page
      .locator('#ed-description')
      .fill('Hand-finished brass band created during Phase 23E-A full-stack acceptance.');
    await page.getByLabel(colName).check();

    // Keyboard tab navigation check
    const basicTab = page.getByRole('tab', { name: /A\. Basic Info/i });
    await basicTab.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    const activeTabId = await page.evaluate(() => document.activeElement?.id);
    assert(
      activeTabId === 'ed-tab-media',
      `Expected keyboard ArrowRight twice to focus ed-tab-media, got ${activeTabId}`,
    );
    results.keyboardTabNavigation = true;

    await page.getByRole('button', { name: 'Add Image Reference' }).click();
    await page
      .locator('#img-url-0')
      .fill(`https://res.cloudinary.com/ayra-synthetic/image/upload/v1/ring-${runId}.webp`);
    await page.locator('#img-role-0').selectOption('primary');
    await page.locator('#img-alt-0').fill(`Primary angle of ${prodName}`);

    await page.getByRole('button', { name: 'Add Image Reference' }).click();
    await page
      .locator('#img-url-1')
      .fill(`https://res.cloudinary.com/ayra-synthetic/image/upload/v1/missing-404-${runId}.webp`);
    await page.locator('#img-role-1').selectOption('alternate');
    await page.locator('#img-alt-1').fill(`Broken angle ${runId}`);

    // Verify broken image fallback notice on ProductEditor Photography tab
    await page.getByText('Preview failed to load from external origin').waitFor();
    results.editorPhotoFallback = true;

    await page.getByRole('button', { name: 'Save Draft' }).click();
    await page.waitForURL(new RegExp(`/admin/products/(?!new)[^/]+$`));
    const createdProductId = page.url().split('/').pop();

    await page.reload({ waitUntil: 'networkidle' });
    assert(
      (await page.locator('#ed-name').inputValue()) === prodName,
      'Expected persisted product name after reload',
    );
    await page
      .locator('#ed-description')
      .fill('Updated hand-finished brass band description persisted in MongoDB.');
    await page.getByRole('button', { name: 'Save Draft' }).click();
    await page.getByText(/Saved "/i).waitFor();
    results.productCreateAndEdit = true;

    // Verify Products list renders new product & broken-image fallback check
    await page.getByRole('link', { name: 'Products', exact: true }).click();
    await page.waitForURL(`${ADMIN_URL}/products`);
    const prodRow = page.locator('tr', { hasText: prodName }).first();
    await prodRow.waitFor();
    results.productsListLive = true;

    // 6. Variant creation & persistence
    await prodRow.getByRole('link', { name: 'Check variants' }).click();
    await page.waitForURL(`${ADMIN_URL}/products/${createdProductId}/variants`);
    const sku = `AYR-P23EA-${runId.toUpperCase()}`;
    await page.getByRole('button', { name: 'Add Variant' }).click();
    await page.locator('#var-sku').fill(sku);
    await page.locator('#var-finish').fill('champagne-tone');
    await page.locator('#var-size').fill('12');
    await page.locator('#var-price').fill('2450');
    await page.locator('#var-status').selectOption('active');
    await page.locator('#var-sale').check();
    await page.getByRole('button', { name: 'Save Variant' }).click();
    await page.getByText(sku).waitFor();
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByText(sku).waitFor();
    const createdVariantDoc = await db.collection('productvariants').findOne({ sku });
    assert(Boolean(createdVariantDoc), 'Expected variant in MongoDB');
    results.variantManagement = true;

    // 7. Inventory adjustments, data scope clarity, & Idempotency-Key verification
    const variantId = createdVariantDoc.publicId;
    await page.getByRole('link', { name: 'Inventory', exact: true }).click();
    await page.waitForURL(`${ADMIN_URL}/inventory`);
    await page.getByText(variantId).first().waitFor();
    await page.getByText(/Current view scope: all \d+ loaded variants\./i).waitFor();
    const targetRow = page.locator('tr', { hasText: variantId }).first();
    await targetRow.getByText('Missing Inventory (Unavailable)').waitFor();

    await targetRow.getByRole('button', { name: 'Adjust Stock' }).click();
    await page.locator('#inv-delta').fill('12');
    await page.locator('#inv-reason').fill('Acceptance restock batch');
    await page.getByRole('button', { name: 'Submit Adjustment' }).click();
    await page.getByText(/Stock updated to 12 available units/i).waitFor();
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('tr', { hasText: variantId }).first().getByText('in_stock').waitFor();

    // Direct idempotency replay check against real backend with same Idempotency-Key
    const replayKey = `accept-idem-${runId}`;
    const replayStatus = await page.evaluate(
      async ({ variantId, key }) => {
        const send = () =>
          fetch(`/api/v1/admin/inventory/${encodeURIComponent(variantId)}/adjustments`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Ayra-Session': 'admin',
              'Idempotency-Key': key,
            },
            body: JSON.stringify({ delta: 3, reason: 'Replay idempotency test' }),
          }).then(async (r) => ({ status: r.status, body: await r.json() }));
        const first = await send();
        const second = await send();
        return { first, second };
      },
      { variantId: createdVariantDoc.publicId, key: replayKey },
    );
    assert(
      replayStatus.first.status === 200 &&
        replayStatus.second.status === 200 &&
        replayStatus.first.body?.data?.inventory?.availableStock === 15 &&
        replayStatus.second.body?.data?.inventory?.availableStock === 15,
      `Expected 200 and availableStock=15 on idempotent replay, got ${JSON.stringify(replayStatus)}`,
    );
    const invDoc = await db.collection('inventories').findOne({ variantId: createdVariantDoc._id });
    assert(
      invDoc?.availableStock === 15,
      `Expected availableStock=15 after idempotent replay (12+3 once), got ${invDoc?.availableStock}`,
    );
    results.inventoryAdjustAndIdempotency = true;

    // 8. Order monitoring & reconciliation (seed valid synthetic CommerceOrder linked to real variant in disposable DB)
    const orderPublicId = crypto.randomUUID();
    const now = new Date();
    await db.collection('commerceorders').insertOne({
      publicId: orderPublicId,
      quoteId: `quote-${runId}`,
      ownerKey: `guest:${runId}`,
      requestKey: `req-${runId}`,
      lines: [
        {
          productId: createdProductId,
          variantId: createdVariantDoc.publicId,
          variantRef: createdVariantDoc._id,
          quantity: 1,
          productName: prodName,
          slug: prodSlug,
          sku,
          options: { finish: 'champagne-tone', size: '12' },
          image: {
            url: `https://res.cloudinary.com/ayra-synthetic/image/upload/v1/missing-404-${runId}.webp`,
            alt: `Broken thumb ${runId}`,
            role: 'primary',
          },
          unitPricePaise: 245000,
          lineSubtotalPaise: 245000,
        },
      ],
      contact: {
        fullName: 'Acceptance Customer',
        email: `accept-${runId}@example.invalid`,
        mobile: '+919900112233',
      },
      deliveryAddress: {
        line1: '101 Ivory Court',
        city: 'Bengaluru',
        state: 'Karnataka',
        pinCode: '560001',
        country: 'IN',
      },
      totals: {
        merchandiseSubtotalPaise: 245000,
        discountPaise: 0,
        shippingPaise: 0,
        taxPaise: 0,
        payablePaise: 245000,
        currency: 'INR',
      },
      placedAt: now,
      sandbox: true,
      orderState: 'awaiting_payment',
      fulfilmentState: 'unfulfilled',
      paymentState: 'reconciliation_required',
      refundState: 'none',
      reconciliationRequired: true,
      reconciliationReason: 'delayed_webhook_verification',
      reservation: {
        id: `res-${runId}`,
        state: 'held',
        expiresAt: new Date(now.getTime() + 900_000),
        changedAt: now,
      },
      audit: [{ event: 'order_created', actor: 'acceptance', at: now }],
    });

    await page.getByRole('link', { name: /Orders/i }).click();
    await page.waitForURL(`${ADMIN_URL}/orders`);
    await page.getByText(orderPublicId).waitFor();
    await page.locator('tr', { hasText: orderPublicId }).locator('a').first().click();
    await page.waitForURL(`${ADMIN_URL}/orders/${orderPublicId}`);
    await page.getByText('Order Overview').waitFor();
    await page.getByText(prodName).waitFor();

    // Also test mobile 390px overflow on live Order Detail + mobile drawer Focus Trap / Escape
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    assert(!mobileOverflow, 'Unexpected mobile 390px horizontal overflow on OrderDetail');
    const menuBtn = page.getByRole('button', { name: 'Open navigation menu' });
    await menuBtn.click();
    await page.keyboard.press('Escape');
    const restoredId = await page.evaluate(() =>
      document.activeElement?.getAttribute('aria-label'),
    );
    assert(
      restoredId === 'Open navigation menu',
      `Expected Escape focus return to menu button, got ${restoredId}`,
    );
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.getByRole('link', { name: 'Reconciliation' }).click();
    await page.waitForURL(`${ADMIN_URL}/reconciliation`);
    await page.locator('tr', { hasText: orderPublicId }).first().waitFor();
    results.orderMonitoringAndReconciliation = true;

    // 9. Media library live projection + broken fallback + filter + Clear Filters
    await page.getByRole('link', { name: 'Media Library' }).click();
    await page.waitForURL(`${ADMIN_URL}/media`);
    await page.getByText(`Broken angle ${runId}`).waitFor();
    await page.getByText('Preview unavailable').first().waitFor();
    await page.getByLabel('Filter by provenance').selectOption('external_ref');
    await page.getByRole('button', { name: 'Clear Filters' }).click();
    assert(
      (await page.getByLabel('Filter by provenance').inputValue()) === '',
      'Expected Clear Filters to reset provenance',
    );
    results.mediaLibraryAndFallback = true;

    // 10. Error & Loading states recovery against live backend
    await page.route('**/api/v1/admin/orders**', async (route) => {
      await new Promise((r) => setTimeout(r, 200));
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          error: { code: 'SERVICE_UNAVAILABLE', message: 'Temporary 503 test' },
        }),
      });
    });
    await page.getByRole('link', { name: /Orders/i }).click();
    await page.waitForURL(`${ADMIN_URL}/orders`);
    await page.getByRole('status', { name: 'Loading orders ledger…' }).waitFor();
    await page.getByRole('button', { name: /Retry/i }).waitFor();
    await page.unroute('**/api/v1/admin/orders**');
    await page.getByRole('button', { name: /Retry/i }).click();
    await page.locator('tr', { hasText: orderPublicId }).first().waitFor();
    results.loadingAndErrorRecovery = true;

    // Accessibility check on live populated Inventory page
    await page.getByRole('link', { name: 'Inventory', exact: true }).click();
    await page.waitForURL(`${ADMIN_URL}/inventory`);
    await page.getByText(variantId).first().waitFor();
    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    assert(
      axe.violations.length === 0,
      `Expected 0 axe violations on live InventoryPage, got ${axe.violations.length}`,
    );
    results.liveAxeViolations = 0;

    // 11. Logout & verify session cleared across reload
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL(`${ADMIN_URL}/login`);
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Sign In to Operations' }).waitFor();
    results.logout = true;

    assert(
      unexpectedErrors.length === 0,
      `Unexpected browser errors: ${unexpectedErrors.join('; ')}`,
    );
    results.apiCallsObserved = apiResponses.length;
    results.unexpectedErrors = 0;

    await fs.writeFile(
      path.join(logDir, 'fullstack-report.json'),
      JSON.stringify(results, null, 2),
      'utf8',
    );
    console.log('FULL_STACK_ACCEPTANCE_PASSED', JSON.stringify(results));
  } finally {
    if (browser) await browser.close().catch(() => {});
    await mongo.close().catch(() => {});
    clientProc.kill('SIGTERM');
    backendProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('FULL_STACK_ACCEPTANCE_FAILED', err);
  process.exitCode = 1;
});
