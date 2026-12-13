import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import mongoose from '../../../backend/node_modules/mongoose/index.js';
import AxeBuilder from '../../node_modules/@axe-core/playwright/dist/index.mjs';
import { chromium } from '../../node_modules/playwright-core/index.mjs';

const BACKEND_ROOT = '/Users/venkatesh/Jwellery/backend';
const ADMIN_DIST = '/Users/venkatesh/Jwellery/frontend/admin/dist';
const ARTIFACT_DIR = '/Users/venkatesh/Jwellery/frontend/admin/artifacts/phase18b';
const MONGOD_BIN = '/Users/venkatesh/.cache/mongodb-binaries/mongod-arm64-darwin-8.2.6';

const MONGO_PORT = 29899;
const API_PORT = 5095;
const ADMIN_PORT = 5195;
const REPLSET_NAME = 'ayra-p18b-rs';
const ADMIN_ORIGIN = `http://127.0.0.1:${ADMIN_PORT}`;
const CLIENT_ORIGIN = 'http://127.0.0.1:5193';
const MEDIA_ORIGIN = 'https://cdn.ayra.test';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
};

const TINY_JEWELLERY_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">
  <rect width="600" height="800" fill="#FAF8F3"/>
  <rect x="30" y="30" width="540" height="740" fill="#E9DFD0" stroke="#B69B69" stroke-width="2"/>
  <circle cx="300" cy="390" r="120" fill="none" stroke="#B69B69" stroke-width="18"/>
  <polygon points="300,220 335,260 300,295 265,260" fill="#FFFFFF" stroke="#74603D" stroke-width="2"/>
  <text x="300" y="640" font-family="serif" font-size="22" text-anchor="middle" fill="#302A24">AYRA REFERENCE</text>
</svg>`;

async function waitForPort(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function initSingleNodeReplicaSet(port, setName) {
  const bootstrapUri = `mongodb://127.0.0.1:${port}/admin?directConnection=true&serverSelectionTimeoutMS=2000`;
  let conn;
  for (let i = 0; i < 40; i++) {
    try {
      conn = await mongoose.createConnection(bootstrapUri).asPromise();
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  if (!conn) throw new Error('Timed out connecting to isolated mongod replica set bootstrap');

  try {
    try {
      await conn.db.admin().command({
        replSetInitiate: { _id: setName, members: [{ _id: 0, host: `127.0.0.1:${port}` }] },
      });
    } catch (err) {
      if (!String(err?.message).includes('already initialized')) throw err;
    }

    for (let i = 0; i < 50; i++) {
      const hello = await conn.db.admin().command({ hello: 1 });
      if (hello.isWritablePrimary) return;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('Replica set node did not become writable primary in time');
  } finally {
    await conn.close();
  }
}

function startStaticAndApiProxyServer() {
  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url, ADMIN_ORIGIN);
    if (reqUrl.pathname.startsWith('/api/')) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const forwardHeaders = { ...req.headers };
      delete forwardHeaders.host;

      const upstream = await fetch(
        `http://127.0.0.1:${API_PORT}${reqUrl.pathname}${reqUrl.search}`,
        {
          method: req.method,
          headers: forwardHeaders,
          body,
        },
      );

      const headers = {};
      upstream.headers.forEach((v, k) => {
        if (k !== 'set-cookie' && k !== 'content-encoding' && k !== 'transfer-encoding') {
          headers[k] = v;
        }
      });
      const cookies = upstream.headers.getSetCookie?.() || [];
      if (cookies.length) headers['set-cookie'] = cookies;

      const buf = Buffer.from(await upstream.arrayBuffer());
      res.writeHead(upstream.status, headers);
      res.end(buf);
      return;
    }

    let filePath = path.join(ADMIN_DIST, reqUrl.pathname === '/' ? 'index.html' : reqUrl.pathname);
    try {
      const st = await fs.stat(filePath);
      if (st.isDirectory()) filePath = path.join(ADMIN_DIST, 'index.html');
    } catch {
      filePath = path.join(ADMIN_DIST, 'index.html');
    }
    const ext = path.extname(filePath);
    const data = await fs.readFile(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });

  return new Promise((resolve) => server.listen(ADMIN_PORT, '127.0.0.1', () => resolve(server)));
}

function assert(cond, message) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${message}`);
}

async function main() {
  await fs.mkdir(ARTIFACT_DIR, { recursive: true });
  const mongoDir = await fs.mkdtemp('/tmp/ayra-p18b-mongo-');

  const mongod = spawn(
    MONGOD_BIN,
    [
      '--port',
      String(MONGO_PORT),
      '--bind_ip',
      '127.0.0.1',
      '--replSet',
      REPLSET_NAME,
      '--dbpath',
      mongoDir,
      '--quiet',
    ],
    { stdio: 'ignore' },
  );

  const [
    { createApp },
    { createDatabase },
    { AuthSession },
    { User },
    { sealAdminTotp, totpCode },
    { createAuthService },
    { hashPassword },
    { catalogueModels, catalogueControlCollection, checkCatalogueWriteStorage },
    { silentLogger },
  ] = await Promise.all([
    import(`${BACKEND_ROOT}/src/app.js`),
    import(`${BACKEND_ROOT}/src/config/database.js`),
    import(`${BACKEND_ROOT}/src/models/AuthSession.js`),
    import(`${BACKEND_ROOT}/src/models/User.js`),
    import(`${BACKEND_ROOT}/src/services/auth/adminMfa.js`),
    import(`${BACKEND_ROOT}/src/services/auth/authService.js`),
    import(`${BACKEND_ROOT}/src/services/auth/password.js`),
    import(`${BACKEND_ROOT}/src/services/catalogue/writeStorage.js`),
    import(`${BACKEND_ROOT}/src/tests/helpers.js`),
  ]);

  let database;
  let apiServer;
  let proxyServer;
  let browser;
  const metrics = {};

  try {
    await initSingleNodeReplicaSet(MONGO_PORT, REPLSET_NAME);

    const dbName = `ayra_p18b_${randomUUID().replaceAll('-', '').slice(0, 12)}_test`;
    const dbUri = `mongodb://127.0.0.1:${MONGO_PORT}/${dbName}?replicaSet=${REPLSET_NAME}&directConnection=true`;

    database = createDatabase({
      uri: dbUri,
      directConnection: true,
      serverSelectionTimeoutMS: 5000,
      maxPoolSize: 10,
      logger: silentLogger,
    });
    await database.connect();

    for (const Model of [...catalogueModels, User, AuthSession]) {
      await Model.createIndexes();
    }
    await mongoose.connection.db
      .collection(catalogueControlCollection)
      .insertOne({ _id: 'catalogue', revision: 0 });

    const writesReady = await checkCatalogueWriteStorage();
    assert(writesReady === true, 'Phase 16 catalogue write storage check must pass on replica set');

    const adminTotpKey = randomBytes(32);
    const totpSeed = randomBytes(20);
    const adminPublicId = `adm-${randomUUID().slice(0, 8)}`;
    const runtimeSecret = randomBytes(16).toString('hex');
    const passwordHash = await hashPassword(runtimeSecret);

    const adminDoc = await User.create({
      publicId: adminPublicId,
      fullName: 'Phase 18B Ops Lead',
      email: 'ops-p18b@ayra.test',
      passwordHash,
      role: 'admin',
      status: 'active',
      emailVerifiedAt: new Date(),
      adminMfaSecret: sealAdminTotp(totpSeed, adminTotpKey, adminPublicId),
    });

    await User.create({
      publicId: `cust-${randomUUID().slice(0, 8)}`,
      fullName: 'Storefront Customer',
      email: 'cust-p18b@ayra.test',
      passwordHash,
      role: 'customer',
      status: 'active',
      emailVerifiedAt: new Date(),
    });

    const authService = createAuthService({
      adminTotpKey,
      sessionTtlSeconds: { customer: 86_400, admin: 14_400 },
      logger: silentLogger,
      deliver: async () => {},
    });

    const appConfig = {
      env: 'test',
      isProduction: false,
      isTest: true,
      port: API_PORT,
      corsOrigins: [CLIENT_ORIGIN, ADMIN_ORIGIN],
      jsonBodyLimit: '100kb',
      trustProxy: 0,
      rateLimit: { windowMs: 60_000, max: 500 },
      catalogue: { mediaOrigins: [MEDIA_ORIGIN] },
      auth: {
        adminOrigin: ADMIN_ORIGIN,
        clientOrigin: CLIENT_ORIGIN,
        rateLimit: { windowMs: 60_000, max: 200 },
        sessionTtlSeconds: { customer: 86_400, admin: 14_400 },
        adminTotpKey: adminTotpKey.toString('base64url'),
      },
    };

    const app = createApp({
      config: appConfig,
      readinessCheck: async () => ({ database: mongoose.connection.readyState === 1 }),
      authService,
      catalogueWrites: writesReady,
      logger: silentLogger,
    });

    apiServer = http.createServer(app);
    await new Promise((resolve) => apiServer.listen(API_PORT, '127.0.0.1', resolve));
    await waitForPort(`http://127.0.0.1:${API_PORT}/api/v1/health`);

    proxyServer = await startStaticAndApiProxyServer();

    browser = await chromium.launch();
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      recordVideo: { dir: ARTIFACT_DIR, size: { width: 1280, height: 720 } },
    });

    // Fulfill visual campaign placeholder requests strictly for CDN image origin without touching API calls
    await ctx.route(`${MEDIA_ORIGIN}/**`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: TINY_JEWELLERY_SVG,
      });
    });

    const page = await ctx.newPage();
    const pageErrors = [];
    const server5xx = [];
    const apiFailures = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', async (res) => {
      if (res.status() >= 400 && res.url().includes('/api/')) {
        const txt = await res.text().catch(() => '');
        apiFailures.push(`${res.status()} ${res.url()} => ${txt}`);
      }
      if (
        res.status() >= 500 &&
        !res.url().includes('/adjustments') &&
        !(res.status() === 503 && res.url().includes('/api/v1/admin/orders'))
      ) {
        server5xx.push(`${res.status()} ${res.url()}`);
      }
    });

    // Step 1-2: Unauthenticated fail-closed + Customer rejection + Real Admin TOTP login
    const t0 = performance.now();
    await page.goto(`${ADMIN_ORIGIN}/catalog/products`, { waitUntil: 'networkidle' });
    metrics.initialLoginLoadMs = Math.round(performance.now() - t0);
    assert(new URL(page.url()).pathname === '/login', 'Must fail-closed to /login');
    assert(
      (await page.locator('button:has-text("Enter Development Preview Workspace")').count()) === 0,
      'Production bundle must never show dev preview button',
    );

    await page.fill('#admin-email', 'cust-p18b@ayra.test');
    await page.fill('#admin-password', runtimeSecret);
    await page.click('button:has-text("Log in")');
    await page.waitForSelector('[role="alert"]');

    const validTotp = totpCode(totpSeed, Math.floor(Date.now() / 30_000));
    await page.fill('#admin-email', 'ops-p18b@ayra.test');
    await page.fill('#admin-password', runtimeSecret);
    await page.fill('#admin-mfa', validTotp);
    await page.click('button:has-text("Log in")');
    await page.waitForSelector('h1:has-text("Product Management")');

    // Step 3-5: Create Root Category & Scoped Subcategory + Conflict Verification
    await page.click('a[href="/catalog/categories"]');
    await page.waitForSelector('h1:has-text("Categories")');
    await page.click('button:has-text("Add Category")');
    await page.fill('#cat-name', 'Rings');
    await page.fill('#cat-order', '1');
    await page.selectOption('#cat-status', 'active');
    await page.fill('#cat-desc', 'Minimal rings and sculpted bands.');
    await page.click('button:has-text("Save Category")');
    await page.waitForSelector('[role="status"]');

    // Subcategory under Rings
    await page.click('button:has-text("Add Category")');
    await page.fill('#cat-name', 'Solitaire Rings');
    await page.selectOption('#cat-parent', 'rings');
    await page.fill('#cat-order', '1');
    await page.selectOption('#cat-status', 'active');
    await page.click('button:has-text("Save Category")');
    await page.waitForSelector('td:has-text("Solitaire Rings")');

    // Verify duplicate slug fails cleanly with server conflict
    await page.click('button:has-text("Add Category")');
    await page.fill('#cat-name', 'Duplicate Rings');
    await page.fill('#cat-slug', 'rings');
    await page.click('button:has-text("Save Category")');
    await page.waitForSelector('[role="alert"]');
    await page.click('button[aria-label="Close dialog"], button:has-text("Cancel")');
    await page.screenshot({ path: `${ARTIFACT_DIR}/02-categories-live.png` });

    // Step 6: Create Collection
    await page.click('a[href="/catalog/collections"]');
    await page.waitForSelector('h1:has-text("Collections")');
    await page.click('button:has-text("Add Collection")');
    await page.fill('#col-name', 'Signature Edit');
    await page.selectOption('#col-status', 'active');
    await page.fill('#col-desc', 'Modern artificial fine jewellery essentials.');
    await page.click('button:has-text("Save Collection")');
    await page.waitForSelector('td:has-text("Signature Edit")');
    await page.screenshot({ path: `${ARTIFACT_DIR}/03-collections-live.png` });

    // Step 7-8: Create Product Draft + Verify hidden from Public Storefront
    await page.click('a[href="/catalog/products"]');
    await page.waitForSelector('h1:has-text("Product Management")');
    await page.click('a[href="/catalog/products/new"]');
    await page.waitForSelector('h1:has-text("New Jewellery Piece")');

    const tEd = performance.now();
    await page.fill('#ed-name', 'Celeste Solitaire Ring');
    await page.click('button:has-text("Auto-fill")');
    await page.selectOption('#ed-category', 'rings');
    await page.selectOption('#ed-subcategory', 'solitaire-rings');
    await page.fill('#ed-tags', 'solitaire, evening, minimal');
    await page.fill(
      '#ed-description',
      'Refined gold-tone plated band with bezel-set decorative cubic zirconia stone.',
    );
    await page.click('label:has-text("Signature Edit") input[type="checkbox"]');

    await page.click('button[role="tab"]:has-text("B. Materials")');
    await page.fill('#ed-baseMaterial', 'Jewellers brass');
    await page.fill('#ed-finish', 'High polish gold-tone');
    await page.fill('#ed-plating', '18k gold-tone finish');
    await page.click('button:has-text("Add Stone Descriptor")');
    await page.fill('input[aria-label="Stone 1 label"]', 'Cubic zirconia');
    await page.fill('input[aria-label="Stone 1 shape"]', 'Round brilliant');
    await page.click('#ed-newArrival');
    await page.click('#ed-specsVerified');

    await page.click('button[role="tab"]:has-text("C. Photography")');
    await page.click('button:has-text("Add Image Reference")');
    await page.fill('#img-url-0', `${MEDIA_ORIGIN}/rings/celeste-solitaire.svg`);
    await page.fill('#img-alt-0', 'Celeste Solitaire gold-tone ring on warm ivory backdrop');

    await page.click('button:has-text("Save Draft")');
    await Promise.race([
      page.waitForSelector('[role="status"]:has-text("draft")', { timeout: 10000 }),
      page.waitForSelector('[role="alert"]', { timeout: 10000 }).then(async (el) => {
        const alertText = await el.textContent();
        throw new Error(
          `Product Save Draft raised UI alert: "${alertText}" | API failures: ${JSON.stringify(apiFailures)}`,
        );
      }),
    ]);
    metrics.productDraftCreateMs = Math.round(performance.now() - tEd);

    const productUrlParts = new URL(page.url()).pathname.split('/');
    const createdProductId = productUrlParts[productUrlParts.length - 1];
    assert(
      createdProductId && createdProductId !== 'new',
      'Product editor navigated to persisted ID',
    );

    // Public Storefront must NOT return draft product
    const draftPublicRes = await fetch(`${ADMIN_ORIGIN}/api/v1/products/celeste-solitaire-ring`);
    assert(draftPublicRes.status === 404, 'Draft product must remain hidden (404) from public API');

    // Step 9-10: Add Explicit Variant + Precision Price + Duplicate Option Guard
    await page.click('button[role="tab"]:has-text("D–F. Variants")');
    await page.click('a:has-text("Manage Variants Matrix")');
    await page.waitForSelector('h1:has-text("Variants")');

    const tVar = performance.now();
    await page.click('button:has-text("Add Configured Variant")');
    await page.fill('#var-sku', 'AYR-CEL-YG-12');
    await page.fill('#var-finish', 'gold-tone');
    await page.fill('#var-size', '12');
    await page.fill('#var-price', '4999.50');
    await page.selectOption('#var-status', 'active');
    await page.click('#var-sale');
    await page.click('button:has-text("Save Variant")');
    await page.waitForSelector('td:has-text("AYR-CEL-YG-12")');
    await page.waitForSelector('td:has-text("499950 paise")');
    metrics.variantSaveMs = Math.round(performance.now() - tVar);

    // Duplicate option combination guard
    await page.click('button:has-text("Add Configured Variant")');
    await page.fill('#var-finish', 'gold-tone');
    await page.fill('#var-size', '12');
    await page.fill('#var-price', '5200');
    await page.click('button:has-text("Save Variant")');
    await page.waitForSelector('[role="alert"]:has-text("Duplicate")');
    await page.click('button[aria-label="Close dialog"], button:has-text("Cancel")');
    await page.screenshot({ path: `${ARTIFACT_DIR}/04-variants-live.png` });

    const createdVariantId = await page.locator('tbody tr td code').first().textContent();
    assert(Boolean(createdVariantId), 'Created variant ID must render in Variants matrix');

    // Step 11-13: Inventory Lookup, Uninitialized State, Atomic +10, Idempotency Replay & Conflict
    await page.click('a[href="/catalog/inventory"]');
    await page.waitForSelector('h1:has-text("Inventory")');
    await page.waitForSelector('text=Missing Inventory (Unavailable)');

    const tInv = performance.now();
    await page.click('button:has-text("Adjust Stock")');
    const idemKeyUI = await page.locator('form#stock-adjust-form code').textContent();
    assert(idemKeyUI && idemKeyUI.startsWith('p18b-'), 'Modal displays generated Idempotency-Key');
    await page.fill('#inv-delta', '10');
    await page.fill('#inv-reason', 'Opening warehouse batch');
    const activeIdemKey = await page.locator('form#stock-adjust-form code').textContent();
    await page.click('button:has-text("Submit Adjustment")');
    await page.waitForSelector('[role="status"]:has-text("10 available units")');
    metrics.inventoryAdjustMs = Math.round(performance.now() - tInv);

    // Negative adjustment via UI (-2 -> 8 units)
    await page.click('button:has-text("Adjust Stock")');
    await page.fill('#inv-delta', '-2');
    await page.fill('#inv-reason', 'Quality control sample');
    await page.click('button:has-text("Submit Adjustment")');
    await page.waitForSelector('[role="status"]:has-text("8 available units")');
    await page.screenshot({ path: `${ARTIFACT_DIR}/05-inventory-live.png` });

    // Direct verified HTTP idempotency replay & conflict checks via authenticated page context
    const idempotencyChecks = await page.evaluate(async (vId) => {
      const sameKey = `p18b-live-replay-${Date.now()}`;
      const call1 = await fetch(`/api/v1/admin/inventory/${vId}/adjustments`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': sameKey },
        body: JSON.stringify({ delta: 5, reason: 'Replay verification batch' }),
      }).then(async (r) => ({ status: r.status, body: await r.json() }));

      const replay = await fetch(`/api/v1/admin/inventory/${vId}/adjustments`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': sameKey },
        body: JSON.stringify({ delta: 5, reason: 'Replay verification batch' }),
      }).then(async (r) => ({ status: r.status, body: await r.json() }));

      const conflictKey = await fetch(`/api/v1/admin/inventory/${vId}/adjustments`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': sameKey },
        body: JSON.stringify({ delta: 99, reason: 'Mismatched payload' }),
      }).then(async (r) => ({ status: r.status, body: await r.json() }));

      const negativeStock = await fetch(`/api/v1/admin/inventory/${vId}/adjustments`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': `p18b-neg-${Date.now()}`,
        },
        body: JSON.stringify({ delta: -500, reason: 'Over-deduction test' }),
      }).then(async (r) => ({ status: r.status, body: await r.json() }));

      return { call1, replay, conflictKey, negativeStock };
    }, createdVariantId.trim());

    assert(idempotencyChecks.call1.status === 200, 'First idempotent adjustment returns 200');
    assert(
      idempotencyChecks.call1.body.data.inventory.availableStock === 13,
      'Stock incremented 8 -> 13',
    );
    assert(idempotencyChecks.replay.status === 200, 'Replay with same Idempotency-Key returns 200');
    assert(
      idempotencyChecks.replay.body.data.inventory.availableStock === 13,
      'Idempotent replay MUST NOT double-count stock (stays 13)',
    );
    assert(
      idempotencyChecks.conflictKey.status === 409 &&
        idempotencyChecks.conflictKey.body.error.code === 'STOCK_CONFLICT',
      'Reusing Idempotency-Key with different payload rejects 409 STOCK_CONFLICT',
    );
    assert(
      idempotencyChecks.negativeStock.status === 409 &&
        idempotencyChecks.negativeStock.body.error.code === 'STOCK_CONFLICT',
      'Over-deduction rejects 409 STOCK_CONFLICT preventing negative inventory',
    );

    // Step 14-17: Publish Product, Verify Storefront Exposure, Edit Active Product & Reload Persistence
    await page.goto(`${ADMIN_ORIGIN}/catalog/products/${createdProductId}`, {
      waitUntil: 'networkidle',
    });
    await page.click('button:has-text("Save & Publish")');
    await page.waitForSelector('[role="status"]:has-text("active")');
    await page.click('button:has-text("Verify Storefront Public API")');
    await page.waitForSelector('text=Live on /api/v1/products/celeste-solitaire-ring');
    await page.screenshot({ path: `${ARTIFACT_DIR}/06-product-published.png` });

    // Edit published product name -> Save Changes -> Check public storefront reflects edit
    await page.fill('#ed-name', 'Celeste Solitaire Ring — Heritage Edition');
    await page.click('button:has-text("Save Changes")');
    await page.waitForSelector('[role="status"]:has-text("Heritage Edition")');

    const livePublicDetail = await fetch(
      `${ADMIN_ORIGIN}/api/v1/products/celeste-solitaire-ring`,
    ).then((r) => r.json());
    assert(
      livePublicDetail.data?.product?.name === 'Celeste Solitaire Ring — Heritage Edition',
      'Public storefront API reflects live published product edit',
    );

    // Reload browser page -> verify MongoDB persistence
    await page.reload({ waitUntil: 'networkidle' });
    assert(
      (await page.inputValue('#ed-name')) === 'Celeste Solitaire Ring — Heritage Edition',
      'Product edits persist across browser reload from MongoDB',
    );

    // Step 15b: Verify bestsellerRank lifecycle (assign 3 -> preserve -> change 5 -> clear null -> reject invalid 400)
    await page.click('button[role="tab"]:has-text("B. Materials")');
    await page.fill('#ed-bestsellerRank', '3');
    await page.click('button:has-text("Save Changes")');
    await page.waitForSelector('[role="status"]:has-text("Heritage Edition")');

    // Reload and edit name only -> omitted bestsellerRank preserves 3
    await page.reload({ waitUntil: 'networkidle' });
    await page.click('button[role="tab"]:has-text("B. Materials")');
    assert(
      (await page.inputValue('#ed-bestsellerRank')) === '3',
      'Assigned bestsellerRank 3 persisted',
    );
    await page.click('button[role="tab"]:has-text("A. Basic Info")');
    await page.fill('#ed-name', 'Celeste Solitaire Ring — Rank Preserved');
    await page.click('button:has-text("Save Changes")');
    await page.waitForSelector('[role="status"]:has-text("Rank Preserved")');

    // Change rank to 5
    await page.click('button[role="tab"]:has-text("B. Materials")');
    assert(
      (await page.inputValue('#ed-bestsellerRank')) === '3',
      'Preserved bestsellerRank 3 after name-only PATCH',
    );
    await page.fill('#ed-bestsellerRank', '5');
    await page.click('button:has-text("Save Changes")');
    await page.waitForSelector('[role="status"]:has-text("Rank Preserved")');

    // Clear rank explicitly via UI Clear Rank button -> MongoDB stores absent, admin detail returns null
    await page.click('button:has-text("Clear Rank")');
    await page.click('button:has-text("Save Changes")');
    await page.waitForSelector('[role="status"]:has-text("Rank Preserved")');
    await page.reload({ waitUntil: 'networkidle' });
    await page.click('button[role="tab"]:has-text("B. Materials")');
    assert(
      (await page.inputValue('#ed-bestsellerRank')) === '',
      'Cleared bestsellerRank persists as unranked across reload',
    );

    // Direct API contract verification for admin bestsellerRank response + 400 validation errors
    const rankApiChecks = await page.evaluate(async (prodId) => {
      const detailAfterClear = await fetch(`/api/v1/admin/products/${prodId}`, {
        credentials: 'same-origin',
      }).then((r) => r.json());
      const invalidResults = {};
      for (const badVal of [0, -1, 1.5]) {
        const res = await fetch(`/api/v1/admin/products/${prodId}`, {
          method: 'PATCH',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bestsellerRank: badVal }),
        });
        invalidResults[String(badVal)] = { status: res.status, body: await res.json() };
      }
      return { rankAfterClear: detailAfterClear.data.product.bestsellerRank, invalidResults };
    }, createdProductId);

    assert(
      rankApiChecks.rankAfterClear === null,
      'Admin detail returns bestsellerRank: null when cleared',
    );
    for (const badVal of ['0', '-1', '1.5']) {
      assert(
        rankApiChecks.invalidResults[badVal].status === 400 &&
          rankApiChecks.invalidResults[badVal].body.error.code === 'VALIDATION_ERROR',
        `Invalid bestsellerRank ${badVal} rejected with 400 VALIDATION_ERROR`,
      );
    }

    // Step 16: Search & Listing via /catalog/products
    await page.click('a[href="/catalog/products"]');
    const tList = performance.now();
    await page.waitForSelector('a:has-text("Celeste Solitaire Ring — Rank Preserved")');
    metrics.productsListLoadMs = Math.round(performance.now() - tList);

    await page.fill('input[aria-label="Search products"]', 'Celeste');
    await page.waitForSelector('text=Storefront active search index');
    await page.waitForSelector('a:has-text("Celeste Solitaire Ring — Rank Preserved")');
    await page.screenshot({ path: `${ARTIFACT_DIR}/07-products-live.png` });
    await page.click('button:has-text("Clear Filters")');

    // Overview & Media screenshots
    await page.click('a[href="/"]');
    await page.waitForSelector('h1:has-text("AYRA Catalogue & Operations Overview")');
    await page.screenshot({ path: `${ARTIFACT_DIR}/01-overview-live.png` });

    await page.click('a[href="/media"]');
    await page.waitForSelector('h1:has-text("Media Library")');
    await page.waitForSelector('text=Celeste Solitaire Ring');
    await page.screenshot({ path: `${ARTIFACT_DIR}/08-media-library-live.png` });

    // Step 18: Archive product -> verify public exclusion + admin archived visibility
    await page.click('a[href="/catalog/products"]');
    await page.waitForSelector('button:has-text("Archive")');
    await page.click('button:has-text("Archive")');
    await page.waitForSelector('[role="dialog"]');
    await page.click('button:has-text("Confirm Archive")');
    await page.waitForSelector('[role="status"]:has-text("Archived")');

    const postArchivePublic = await fetch(`${ADMIN_ORIGIN}/api/v1/products/celeste-solitaire-ring`);
    assert(
      postArchivePublic.status === 404,
      'Archived product must vanish (404) from public storefront',
    );

    await page.selectOption('select[aria-label="Filter by status"]', 'archived');
    await page.waitForSelector('a:has-text("Celeste Solitaire Ring — Rank Preserved")');
    await page.click('a:has-text("Celeste Solitaire Ring — Rank Preserved")');
    await page.waitForSelector('text=Archived Record (Read-Only)');

    // Step 20: Accessibility audit (@axe-core/playwright) across primary workspaces
    const axeRoutes = [
      '/',
      '/catalog/products',
      `/catalog/products/${createdProductId}`,
      `/catalog/products/${createdProductId}/variants`,
      '/catalog/categories',
      '/catalog/collections',
      '/catalog/inventory',
      '/media',
    ];
    const axeResults = [];
    for (const routePath of axeRoutes) {
      await page.goto(`${ADMIN_ORIGIN}${routePath}`, { waitUntil: 'networkidle' });
      const res = await new AxeBuilder({ page }).analyze();
      axeResults.push({ routePath, violations: res.violations.length });
      assert(
        res.violations.length === 0,
        `Axe violations on ${routePath}: ${JSON.stringify(res.violations)}`,
      );
    }

    // Step 21: Responsive overflow check across all 8 required viewport widths
    const widths = [320, 390, 480, 768, 1024, 1280, 1440, 1920];
    const viewportChecks = [];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 840 });
      await page.goto(`${ADMIN_ORIGIN}/catalog/products`, { waitUntil: 'networkidle' });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      viewportChecks.push({ width, overflow });
      assert(!overflow, `Horizontal overflow detected at ${width}px`);
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    // Step 22: Sign out cleanly & verify /api/v1/admin/* rejects 401 + AuthSession revoked
    await page.click('button[aria-label="Sign out"]');
    await page.waitForSelector('button:has-text("Log in")');
    const postLogoutAdminRes = await page.evaluate(() =>
      fetch('/api/v1/admin/products', { credentials: 'same-origin' }).then((r) => r.status),
    );
    assert(postLogoutAdminRes === 401, 'Post-logout /api/v1/admin/products must reject 401');
    const remainingSessions = await AuthSession.countDocuments({ userId: adminDoc._id });
    assert(remainingSessions === 0, 'Session must be revoked from MongoDB on sign-out');

    assert(pageErrors.length === 0, `Page errors detected: ${pageErrors.join(' | ')}`);
    assert(server5xx.length === 0, `Unexpected 5xx responses: ${server5xx.join(' | ')}`);

    const videoObj = page.video();
    await ctx.close();
    const recordedVideoPath = await videoObj?.path();
    const targetVideoPath = `${ARTIFACT_DIR}/phase18b-live-catalogue-workflow.webm`;
    if (recordedVideoPath) {
      await fs.rename(recordedVideoPath, targetVideoPath);
    }

    console.log(
      JSON.stringify(
        {
          status: 'PASSED',
          writesReady,
          metrics,
          idempotencyChecks: {
            call1Status: idempotencyChecks.call1.status,
            call1Stock: idempotencyChecks.call1.body.data.inventory.availableStock,
            replayStatus: idempotencyChecks.replay.status,
            replayStock: idempotencyChecks.replay.body.data.inventory.availableStock,
            conflictStatus: idempotencyChecks.conflictKey.status,
            negativeStockStatus: idempotencyChecks.negativeStock.status,
          },
          axeResults,
          viewportChecks,
          activeIdemKeySample: activeIdemKey,
          postLogoutAdminRes,
          remainingSessions,
          videoArtifact: targetVideoPath,
        },
        null,
        2,
      ),
    );
  } finally {
    await browser?.close();
    if (proxyServer) await new Promise((r) => proxyServer.close(r));
    if (apiServer) await new Promise((r) => apiServer.close(r));
    await database?.disconnect().catch(() => {});
    mongod.kill('SIGTERM');
    await fs.rm(mongoDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
