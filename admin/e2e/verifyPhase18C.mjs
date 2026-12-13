import { createHmac, randomBytes, randomUUID } from 'node:crypto';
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
const ARTIFACT_DIR = '/Users/venkatesh/Jwellery/frontend/admin/artifacts/phase18c';
const MONGOD_BIN = '/Users/venkatesh/.cache/mongodb-binaries/mongod-arm64-darwin-8.2.6';

const MONGO_PORT = 29911;
const API_PORT = 5097;
const ADMIN_PORT = 5197;
const REPLSET_NAME = 'ayra-p18c-rs';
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
  <circle cx="300" cy="390" r="110" fill="none" stroke="#B69B69" stroke-width="16"/>
  <text x="300" y="640" font-family="serif" font-size="22" text-anchor="middle" fill="#302A24">AYRA SNAPSHOT</text>
</svg>`;

function assert(cond, message) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${message}`);
}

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

async function apiJson(
  pathname,
  { method = 'GET', cookie, origin, bearer, headers = {}, body } = {},
) {
  const res = await fetch(`http://127.0.0.1:${API_PORT}/api/v1${pathname}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(origin ? { Origin: origin } : {}),
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...headers,
    },
    body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
  return { status: res.status, headers: res.headers, json: await res.json() };
}

async function main() {
  process.env.NODE_ENV = 'test';
  await fs.mkdir(ARTIFACT_DIR, { recursive: true });
  const mongoDir = await fs.mkdtemp('/tmp/ayra-p18c-mongo-');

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
    { Category },
    { Collection },
    { Product },
    { ProductVariant },
    { Inventory },
    { sealAdminTotp, totpCode },
    { createAuthService },
    { hashPassword },
    { catalogueModels, catalogueControlCollection, checkCatalogueWriteStorage },
    { commerceModels, checkCommerceStorage },
    { createSandboxPaymentAdapter, createSandboxPolicy },
    { silentLogger },
  ] = await Promise.all([
    import(`${BACKEND_ROOT}/src/app.js`),
    import(`${BACKEND_ROOT}/src/config/database.js`),
    import(`${BACKEND_ROOT}/src/models/AuthSession.js`),
    import(`${BACKEND_ROOT}/src/models/User.js`),
    import(`${BACKEND_ROOT}/src/models/Category.js`),
    import(`${BACKEND_ROOT}/src/models/Collection.js`),
    import(`${BACKEND_ROOT}/src/models/Product.js`),
    import(`${BACKEND_ROOT}/src/models/ProductVariant.js`),
    import(`${BACKEND_ROOT}/src/models/Inventory.js`),
    import(`${BACKEND_ROOT}/src/services/auth/adminMfa.js`),
    import(`${BACKEND_ROOT}/src/services/auth/authService.js`),
    import(`${BACKEND_ROOT}/src/services/auth/password.js`),
    import(`${BACKEND_ROOT}/src/services/catalogue/writeStorage.js`),
    import(`${BACKEND_ROOT}/src/services/commerce/storage.js`),
    import(`${BACKEND_ROOT}/src/services/commerce/sandbox.js`),
    import(`${BACKEND_ROOT}/src/tests/helpers.js`),
  ]);

  let database;
  let apiServer;
  let proxyServer;
  let browser;
  const metrics = {};

  try {
    await initSingleNodeReplicaSet(MONGO_PORT, REPLSET_NAME);

    const dbName = `commerce_${randomUUID().replaceAll('-', '')}_test`;
    const dbUri = `mongodb://127.0.0.1:${MONGO_PORT}/${dbName}`;

    database = createDatabase({
      uri: dbUri,
      directConnection: true,
      serverSelectionTimeoutMS: 5000,
      maxPoolSize: 10,
      logger: silentLogger,
    });
    await database.connect();

    for (const Model of [...catalogueModels, ...commerceModels, User, AuthSession]) {
      await Model.createIndexes();
    }
    await mongoose.connection.db
      .collection(catalogueControlCollection)
      .insertOne({ _id: 'catalogue', revision: 0 });

    const catalogueWrites = await checkCatalogueWriteStorage();
    const commerceWrites = await checkCommerceStorage();
    assert(catalogueWrites === true, 'Catalogue replica-set write storage must be ready');
    assert(commerceWrites === true, 'Commerce replica-set storage must be ready');

    const signingKey = randomBytes(32);
    const sandboxPolicy = createSandboxPolicy({
      uri: dbUri,
      quoteTtlMs: 600_000,
      reservationTtlMs: 600_000,
      shippingPaise: 15_000,
      taxPaise: 5_000,
      discountPaise: 0,
      adapter: createSandboxPaymentAdapter({ provider: 'sandbox', signingKey }),
    });

    const adminTotpKey = randomBytes(32);
    const totpSeed = randomBytes(20);
    const adminPublicId = `adm-${randomUUID().slice(0, 8)}`;
    const runtimeSecret = randomBytes(16).toString('hex');
    const passwordHash = await hashPassword(runtimeSecret);

    const adminDoc = await User.create({
      publicId: adminPublicId,
      fullName: 'Phase 18C Ops Lead',
      email: 'ops-p18c@ayra.test',
      passwordHash,
      role: 'admin',
      status: 'active',
      emailVerifiedAt: new Date(),
      adminMfaSecret: sealAdminTotp(totpSeed, adminTotpKey, adminPublicId),
    });

    await User.create({
      publicId: `cust-${randomUUID().slice(0, 8)}`,
      fullName: 'Isolated Shopper',
      email: 'shopper-p18c@ayra.test',
      passwordHash,
      role: 'customer',
      status: 'active',
      emailVerifiedAt: new Date(),
    });

    // Seed clean minimal active catalogue fixture for sandbox quotes/orders
    const cat = await Category.create({
      slug: 'rings',
      name: 'Rings',
      status: 'active',
      sortOrder: 1,
    });
    const col = await Collection.create({ slug: 'signature', name: 'Signature', status: 'active' });
    const prod = await Product.create({
      publicId: 'snapshot-ring-01',
      slug: 'snapshot-ring-01',
      name: 'Nova Solitaire Ring',
      description: 'Sculpted band with bezel cubic zirconia.',
      categoryId: cat._id,
      collectionIds: [col._id],
      baseMaterial: 'Brass',
      plating: '18k gold-tone',
      specificationsVerified: true,
      images: [
        {
          url: `${MEDIA_ORIGIN}/rings/nova.svg`,
          alt: 'Nova solitaire gold-tone ring',
          role: 'primary',
        },
      ],
      status: 'active',
      publishedAt: new Date(),
    });
    const variant = await ProductVariant.create({
      publicId: 'var-nova-12',
      productId: prod._id,
      sku: 'AYR-NOVA-12',
      options: { finish: 'gold-tone', size: '12' },
      pricePaise: 450000,
      currency: 'INR',
      saleEnabled: true,
      status: 'active',
    });
    await Inventory.create({ variantId: variant._id, availableStock: 100, reservedStock: 0 });

    let fakeOffsetMs = 0;
    const nowClock = () => Date.now() + fakeOffsetMs;
    const authService = createAuthService({
      now: nowClock,
      adminTotpKey,
      sessionTtlSeconds: { customer: 86_400, admin: 14_400 },
      logger: silentLogger,
      deliver: async () => {},
    });

    const appConfig = {
      env: 'test',
      nodeEnv: 'test',
      isProduction: false,
      isTest: true,
      port: API_PORT,
      corsOrigins: [CLIENT_ORIGIN, ADMIN_ORIGIN],
      jsonBodyLimit: '100kb',
      trustProxy: 0,
      rateLimit: { windowMs: 60_000, max: 1000 },
      catalogue: { mediaOrigins: [MEDIA_ORIGIN] },
      auth: {
        adminOrigin: ADMIN_ORIGIN,
        clientOrigin: CLIENT_ORIGIN,
        rateLimit: { windowMs: 60_000, max: 500 },
        sessionTtlSeconds: { customer: 86_400, admin: 14_400 },
        adminTotpKey: adminTotpKey.toString('base64url'),
      },
    };

    // Start Mode 1 server with commerceWrites = false to verify unprepared storage (HTTP 503) cleanly
    let runtimeCommerceWrites = false;
    let runtimeSandbox = null;
    const mountApp = () =>
      createApp({
        config: appConfig,
        readinessCheck: async () => ({ database: mongoose.connection.readyState === 1 }),
        authService,
        catalogueWrites,
        commerceWrites: runtimeCommerceWrites,
        commerceSandbox: runtimeSandbox,
        commerceClock: nowClock,
        logger: silentLogger,
      });

    let activeHandler = mountApp();
    apiServer = http.createServer((req, res) => activeHandler(req, res));
    await new Promise((resolve) => apiServer.listen(API_PORT, '127.0.0.1', resolve));
    await waitForPort(`http://127.0.0.1:${API_PORT}/api/v1/health`);

    proxyServer = await startStaticAndApiProxyServer();

    browser = await chromium.launch();
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      recordVideo: { dir: ARTIFACT_DIR, size: { width: 1280, height: 720 } },
    });

    await ctx.route(`${MEDIA_ORIGIN}/**`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: TINY_JEWELLERY_SVG,
      });
    });

    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    // Scenario 3: Unauthenticated order API rejection (401)
    const unauthRes = await apiJson('/admin/orders');
    assert(unauthRes.status === 401, 'Unauthenticated GET /admin/orders rejects 401');

    // Scenario 1 & 2: Customer-session rejection + Real Admin login
    const custLogin = await apiJson('/auth/login', {
      method: 'POST',
      origin: CLIENT_ORIGIN,
      body: { email: 'shopper-p18c@ayra.test', password: runtimeSecret },
    });
    const custCookie = custLogin.headers.getSetCookie()[0].split(';')[0];
    const custAdminOrders = await apiJson('/admin/orders', { cookie: custCookie });
    assert(
      custAdminOrders.status === 403,
      'Customer session rejected with 403 on GET /admin/orders',
    );

    const t0 = performance.now();
    await page.goto(`${ADMIN_ORIGIN}/orders`, { waitUntil: 'networkidle' });
    assert(
      new URL(page.url()).pathname === '/login',
      'Unauthenticated /orders fails closed to /login',
    );

    const validTotp = totpCode(totpSeed, Math.floor(Date.now() / 30_000));
    await page.fill('#admin-email', 'ops-p18c@ayra.test');
    await page.fill('#admin-password', runtimeSecret);
    await page.fill('#admin-mfa', validTotp);
    await page.click('button:has-text("Log in")');
    await page.waitForSelector('h1:has-text("Orders Monitoring Queue")');
    metrics.loginToOrdersMs = Math.round(performance.now() - t0);

    // Scenario 5: Unprepared storage HTTP 503 state (distinct from empty queue)
    await page.waitForSelector('text=Transactional Commerce Storage Unavailable (HTTP 503)');
    assert(
      (await page.locator('text=No recorded orders yet').count()) === 0,
      '503 unavailable must NEVER render empty order queue copy',
    );
    await page.screenshot({ path: `${ARTIFACT_DIR}/10-orders-unavailable-503.png` });

    // Switch backend to prepared storage + isolated sandbox policy to run remaining live scenarios
    runtimeCommerceWrites = true;
    runtimeSandbox = sandboxPolicy;
    activeHandler = mountApp();

    // Verify commercial safety when sandbox is NULL vs active: reload -> empty queue (Scenario 4)
    await page.click('button:has-text("Refresh")');
    await page.waitForSelector('text=No recorded orders yet');
    await page.screenshot({ path: `${ARTIFACT_DIR}/09-orders-empty.png` });

    // Extract admin session cookie from browser for sandbox admin setup transitions
    const browserCookies = await ctx.cookies();
    const adminCookie = `ayra_session=${browserCookies.find((c) => c.name === 'ayra_session')?.value}`;

    // Seed 14 synthetic orders via genuine storefront sandbox quote -> order -> payment -> webhook -> fulfilment
    const contact = {
      fullName: 'Synthetic Patron',
      email: 'patron@synthetic.test',
      mobile: '9876543210',
    };
    const address = {
      line1: '101 Quiet Street',
      city: 'Bengaluru',
      state: 'Karnataka',
      pinCode: '560001',
      country: 'IN',
    };

    const placedOrderIds = [];
    async function createSandboxOrder(qty = 1) {
      const qRes = await apiJson('/checkout/quote', {
        method: 'POST',
        origin: CLIENT_ORIGIN,
        cookie: custCookie,
        body: {
          version: 1,
          lines: [{ productId: 'snapshot-ring-01', variantId: 'var-nova-12', quantity: qty }],
          contact,
          deliveryAddress: address,
        },
      });
      assert(
        qRes.status === 200 && qRes.json.data.quote.status === 'payable',
        'Sandbox quote payable',
      );
      const oRes = await apiJson('/orders', {
        method: 'POST',
        origin: CLIENT_ORIGIN,
        cookie: custCookie,
        headers: { 'Idempotency-Key': `p18c-ord-${randomUUID()}` },
        body: { quoteId: qRes.json.data.quote.quoteId },
      });
      assert(oRes.status === 201, 'Sandbox order created');
      placedOrderIds.push(oRes.json.data.order.id);
      return oRes.json.data.order.id;
    }

    // Order 1: Confirmed -> Paid -> Fulfilled (Prepared -> Shipped -> Delivered), qty 2 (9,00,000 + 20,000 = 9,20,000)
    const deliveredOrderId = await createSandboxOrder(2);
    const p1 = await apiJson(`/orders/${deliveredOrderId}/payment`, {
      method: 'POST',
      origin: CLIENT_ORIGIN,
      cookie: custCookie,
    });
    const wh1Body = JSON.stringify({
      eventId: `ev-paid-${randomUUID()}`,
      type: 'paid',
      reference: p1.json.data.payment.reference,
      amountPaise: 920_000,
      currency: 'INR',
    });
    const wh1Sig = createHmac('sha256', signingKey).update(wh1Body).digest('hex');
    await apiJson('/payments/webhooks/sandbox', {
      method: 'POST',
      headers: { 'X-Sandbox-Signature': wh1Sig },
      body: wh1Body,
    });
    for (const shipAction of [
      { action: 'prepare' },
      { action: 'ship', carrierReference: 'BLUEDART-SANDBOX', trackingReference: 'TRK-AYRA-9001' },
      { action: 'deliver' },
    ]) {
      await apiJson(`/admin/orders/${deliveredOrderId}/fulfilment`, {
        method: 'POST',
        origin: ADMIN_ORIGIN,
        cookie: adminCookie,
        body: shipAction,
      });
    }

    // Order 2: Confirmed + Paid + Refund Requested (sandbox refund intent recorded)
    const refundReqOrderId = await createSandboxOrder(1);
    const p2 = await apiJson(`/orders/${refundReqOrderId}/payment`, {
      method: 'POST',
      origin: CLIENT_ORIGIN,
      cookie: custCookie,
    });
    const wh2Body = JSON.stringify({
      eventId: `ev-paid-${randomUUID()}`,
      type: 'paid',
      reference: p2.json.data.payment.reference,
      amountPaise: 470_000,
      currency: 'INR',
    });
    await apiJson('/payments/webhooks/sandbox', {
      method: 'POST',
      headers: {
        'X-Sandbox-Signature': createHmac('sha256', signingKey).update(wh2Body).digest('hex'),
      },
      body: wh2Body,
    });
    await apiJson(`/admin/orders/${refundReqOrderId}/refund-request`, {
      method: 'POST',
      origin: ADMIN_ORIGIN,
      cookie: adminCookie,
    });

    // Order 3: Reconciliation Required (amount mismatch)
    const reconOrderId = await createSandboxOrder(1);
    const p3 = await apiJson(`/orders/${reconOrderId}/payment`, {
      method: 'POST',
      origin: CLIENT_ORIGIN,
      cookie: custCookie,
    });
    const wh3Body = JSON.stringify({
      eventId: `ev-mismatch-${randomUUID()}`,
      type: 'paid',
      reference: p3.json.data.payment.reference,
      amountPaise: 123_456, // mismatch triggering reconciliationRequired = true
      currency: 'INR',
    });
    await apiJson('/payments/webhooks/sandbox', {
      method: 'POST',
      headers: {
        'X-Sandbox-Signature': createHmac('sha256', signingKey).update(wh3Body).digest('hex'),
      },
      body: wh3Body,
    });

    // Order 4: Cancelled order (reservation released)
    const cancelledOrderId = await createSandboxOrder(1);
    await apiJson(`/admin/orders/${cancelledOrderId}/cancellation`, {
      method: 'POST',
      origin: ADMIN_ORIGIN,
      cookie: adminCookie,
    });

    // Orders 5..14: Awaiting payment orders (held reservations) to trigger server-side page 2 (total = 14)
    for (let i = 0; i < 10; i++) {
      await createSandboxOrder(1);
    }

    // Scenario 15 prerequisite: Mutate live product price & archive live product AFTER orders were placed!
    await ProductVariant.updateOne({ publicId: 'var-nova-12' }, { $set: { pricePaise: 999900 } });
    await Product.updateOne({ publicId: 'snapshot-ring-01' }, { $set: { status: 'archived' } });

    // Scenario 6 & 8: Refresh Orders workspace -> see summary metrics + 12 rows on page 1 + Next to page 2
    const tList = performance.now();
    await page.click('button:has-text("Refresh")');
    await page.waitForSelector('text=Page 1 of 2');
    await page.waitForSelector(`a:has-text("${cancelledOrderId}")`);
    metrics.ordersListLoadMs = Math.round(performance.now() - tList);
    await page.screenshot({ path: `${ARTIFACT_DIR}/01-orders-live.png` });

    // Pagination Page 2 (oldest order deliveredOrderId renders cleanly on page 2)
    await page.click('button:has-text("Next")');
    await page.waitForSelector('text=Page 2 of 2');
    await page.waitForSelector(`a:has-text("${deliveredOrderId}")`);
    await page.click('button:has-text("Previous")');
    await page.waitForSelector('text=Page 1 of 2');

    // Scenario 9-13: Filter combinations
    await page.selectOption('select[aria-label="Filter by order state"]', 'cancelled');
    await page.waitForSelector(`a:has-text("${cancelledOrderId}")`);
    await page.click('button:has-text("Clear Filters")');

    await page.selectOption(
      'select[aria-label="Filter by payment state"]',
      'reconciliation_required',
    );
    await page.waitForSelector(`a:has-text("${reconOrderId}")`);
    await page.selectOption('select[aria-label="Filter by reservation state"]', 'held');
    await page.waitForSelector(`a:has-text("${reconOrderId}")`);
    await page.screenshot({ path: `${ARTIFACT_DIR}/02-orders-filtered.png` });
    await page.click('button:has-text("Clear Filters")');

    await page.selectOption('select[aria-label="Filter by fulfilment state"]', 'delivered');
    await page.waitForSelector(`a:has-text("${deliveredOrderId}")`);
    await page.click('button:has-text("Clear Filters")');

    // Scenario 7: Exact order ID lookup + non-UUID rejection without pretending text search
    await page.fill('input[aria-label="Exact Order UUID lookup"]', 'Synthetic Patron');
    await page.click('button:has-text("Find Order")');
    await page.waitForSelector('[role="alert"]:has-text("valid exact order UUID")');

    await page.fill('input[aria-label="Exact Order UUID lookup"]', deliveredOrderId);
    await page.click('button:has-text("Find Order")');
    await page.waitForSelector(`a:has-text("${deliveredOrderId}")`);

    // Scenario 14, 15, 16, 18, 20: Navigate to Delivered Order Detail & inspect snapshots + audit
    await page.click(`a:has-text("${deliveredOrderId}")`);
    const tDet = performance.now();
    await page.waitForSelector('h2:has-text("Order Overview")');
    metrics.orderDetailLoadMs = Math.round(performance.now() - tDet);

    // Snapshot preserved historical price ₹4,500 unit & ₹9,000 subtotal despite live ₹9,999 update + archive!
    const detailText = await page.locator('main').textContent();
    assert(detailText.includes('Nova Solitaire Ring'), 'Line snapshot product name intact');
    assert(detailText.includes('₹4,500'), 'Historical unit price ₹4,500 preserved immutably');
    assert(detailText.includes('₹9,000'), 'Historical line subtotal ₹9,000 preserved');
    assert(detailText.includes('₹9,200'), 'Payable total ₹9,200 formatted accurately');
    assert(
      !detailText.includes('₹9,999'),
      'Live mutated price must NOT leak into historical order',
    );
    assert(
      detailText.includes('BLUEDART-SANDBOX') && detailText.includes('TRK-AYRA-9001'),
      'Shipment details shown',
    );
    assert(
      !detailText.includes('patron@synthetic.test') && !detailText.includes('101 Quiet Street'),
      'Customer PII excluded from UI',
    );
    assert(
      (await page
        .locator(
          'button:has-text("Mark as paid"), button:has-text("Cancel Order"), button:has-text("Ship")',
        )
        .count()) === 0,
      'Commercial/sandbox mutation buttons strictly absent from production UI',
    );
    await page.screenshot({ path: `${ARTIFACT_DIR}/03-order-detail-live.png` });
    await page.locator('section[aria-labelledby="order-lines-heading"]').screenshot({
      path: `${ARTIFACT_DIR}/04-purchased-items-snapshots.png`,
    });
    await page.locator('section[aria-labelledby="order-financials-heading"]').screenshot({
      path: `${ARTIFACT_DIR}/05-financial-summary.png`,
    });
    await page.locator('section[aria-labelledby="order-audit-heading"]').screenshot({
      path: `${ARTIFACT_DIR}/08-audit-timeline.png`,
    });

    // Check Refund Requested order states "requested (no funds returned)" clearly
    await page.goto(`${ADMIN_ORIGIN}/orders/${refundReqOrderId}`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Refund Request State Recorded Only');

    // Scenario 13 & 19: Reconciliation Workspace -> Inspect Flagged Order & Reason
    await page.click('a[href="/orders/reconciliation"]');
    await page.waitForSelector('h1:has-text("Order Reconciliation Queue")');
    await page.waitForSelector(`a:has-text("${reconOrderId}")`);
    await page.screenshot({ path: `${ARTIFACT_DIR}/07-reconciliation-live.png` });

    await page.click(`a:has-text("${reconOrderId}")`);
    await page.waitForSelector('text=payment-amount-or-currency-mismatch');
    await page.screenshot({ path: `${ARTIFACT_DIR}/06-reconciliation-order-detail.png` });

    // Scenario 21: Missing order UUID returns HTTP 404 cleanly
    await page.goto(`${ADMIN_ORIGIN}/orders/99999999-9999-4999-8999-999999999999`, {
      waitUntil: 'networkidle',
    });
    await page.waitForSelector('[role="alert"]:has-text("Order not found")');

    // Verify commercial actions disabled on unprepared policy (sandbox === null returns 503 with 0 mutations)
    const savedQuoteCount = await mongoose.connection.db
      .collection('checkoutquotes')
      .countDocuments();
    const savedOrderCount = await mongoose.connection.db
      .collection('commerceorders')
      .countDocuments();
    runtimeSandbox = null;
    activeHandler = mountApp();
    const blockedExpire = await apiJson('/admin/orders/reservations/expire', {
      method: 'POST',
      origin: ADMIN_ORIGIN,
      cookie: adminCookie,
    });
    assert(
      blockedExpire.status === 503,
      'Blocked sandbox expire route returns 503 when unapproved',
    );
    assert(
      (await mongoose.connection.db.collection('commerceorders').countDocuments()) ===
        savedOrderCount &&
        (await mongoose.connection.db.collection('checkoutquotes').countDocuments()) ===
          savedQuoteCount,
      'Blocked commercial routes leave orders and quotes untouched',
    );
    // Restore sandbox policy for remaining read checks
    runtimeSandbox = sandboxPolicy;
    activeHandler = mountApp();

    // Overview KPI Check
    await page.goto(`${ADMIN_ORIGIN}/`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=awaiting payment');

    // Accessibility audit (@axe-core/playwright) across transactional routes
    const axeRoutes = ['/orders', '/orders/reconciliation', `/orders/${deliveredOrderId}`, '/'];
    const axeResults = [];
    for (const r of axeRoutes) {
      await page.goto(`${ADMIN_ORIGIN}${r}`, { waitUntil: 'networkidle' });
      const res = await new AxeBuilder({ page }).analyze();
      axeResults.push({ routePath: r, violations: res.violations.length });
      assert(
        res.violations.length === 0,
        `Axe violations on ${r}: ${JSON.stringify(res.violations)}`,
      );
    }

    // Responsive check across all 8 widths (320..1920) on Orders + OrderDetail + Reconciliation
    const widths = [320, 390, 480, 768, 1024, 1280, 1440, 1920];
    const viewportChecks = [];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 840 });
      for (const pathCheck of [
        '/orders',
        `/orders/${deliveredOrderId}`,
        '/orders/reconciliation',
      ]) {
        await page.goto(`${ADMIN_ORIGIN}${pathCheck}`, { waitUntil: 'networkidle' });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        viewportChecks.push({ width, pathCheck, overflow });
        assert(!overflow, `Horizontal overflow at ${width}px on ${pathCheck}`);
      }
      if (width === 390) {
        await page.goto(`${ADMIN_ORIGIN}/orders`, { waitUntil: 'networkidle' });
        await page.screenshot({ path: `${ARTIFACT_DIR}/11-mobile-orders-390.png` });
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    // Scenario 23 & 24: Session expiry + clean Sign Out
    await page.click('button[aria-label="Sign out"]');
    await page.waitForSelector('button:has-text("Log in")');
    const postLogoutOrdersRes = await apiJson('/admin/orders', { cookie: adminCookie });
    assert(postLogoutOrdersRes.status === 401, 'Post-logout GET /admin/orders rejects 401');

    // Advance clock > 4h and verify newly issued expired session fails closed
    const timedSession = await authService.sessions.issue(adminDoc);
    fakeOffsetMs = 14_400_000 + 10_000;
    const expiredSessionCheck = await apiJson('/admin/orders', {
      cookie: `ayra_session=${timedSession.secret}`,
    });
    assert(
      expiredSessionCheck.status === 401,
      'Expired 4h admin session rejected with 401 on orders API',
    );

    assert(pageErrors.length === 0, `Page errors detected: ${pageErrors.join(' | ')}`);

    const videoObj = page.video();
    await ctx.close();
    const recordedPath = await videoObj?.path();
    const finalVideoPath = `${ARTIFACT_DIR}/phase18c-live-orders-monitoring.webm`;
    if (recordedPath) {
      await fs.rename(recordedPath, finalVideoPath);
    }

    console.log(
      JSON.stringify(
        {
          status: 'PASSED',
          ordersSeeded: placedOrderIds.length,
          metrics,
          axeResults,
          viewportCheckCount: viewportChecks.length,
          videoArtifact: finalVideoPath,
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
