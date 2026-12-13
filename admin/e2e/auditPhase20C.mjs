import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import zlib from 'node:zlib';
import mongoose from '../../../backend/node_modules/mongoose/index.js';
import AxeBuilder from '../../node_modules/@axe-core/playwright/dist/index.mjs';
import { chromium } from '../../node_modules/playwright-core/index.mjs';

const BACKEND_ROOT = '/Users/venkatesh/Jwellery/backend';
const ADMIN_DIST = '/Users/venkatesh/Jwellery/frontend/admin/dist';
const ARTIFACT_DIR = '/Users/venkatesh/Jwellery/frontend/admin/artifacts/phase20c';
const MONGOD_BIN = '/Users/venkatesh/.cache/mongodb-binaries/mongod-arm64-darwin-8.2.6';

const PHASE_ARG = process.argv.find((a) => a.startsWith('--phase='))?.split('=')[1] || 'after';
const CAPTURE_VISUALS = PHASE_ARG === 'after';

const MONGO_PORT = 29922;
const API_PORT = 5098;
const ADMIN_PORT = 5198;
const REPLSET_NAME = 'ayra-p20c-rs';
const ADMIN_ORIGIN = `http://127.0.0.1:${ADMIN_PORT}`;
const CLIENT_ORIGIN = 'http://127.0.0.1:5194';
const MEDIA_ORIGIN = 'https://cdn.ayra.test';
const VIEWPORT_WIDTHS = [320, 390, 480, 768, 1024, 1280, 1440, 1920];
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag22aa'];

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
  <text x="300" y="640" font-family="serif" font-size="22" text-anchor="middle" fill="#302A24">AYRA AUDIT</text>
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
        { method: req.method, headers: forwardHeaders, body },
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

async function collectBundleInventory() {
  const assetsDir = path.join(ADMIN_DIST, 'assets');
  const files = await fs.readdir(assetsDir);
  const jsChunks = [];
  let sourceMapCount = 0;

  for (const name of files.sort()) {
    if (name.endsWith('.map')) {
      sourceMapCount += 1;
      continue;
    }
    if (name.endsWith('.js')) {
      const buf = await fs.readFile(path.join(assetsDir, name));
      const gz = zlib.gzipSync(buf);
      jsChunks.push({
        file: name,
        isEntry: /^index-.*\.js$/.test(name),
        rawBytes: buf.length,
        gzipBytes: gz.length,
      });
    }
  }
  const entry = jsChunks.find((c) => c.isEntry) || null;
  return {
    entry,
    lazyJsCount: jsChunks.filter((c) => !c.isEntry).length,
    sourceMapCount,
    jsChunks,
  };
}

async function main() {
  process.env.NODE_ENV = 'test';
  await fs.mkdir(ARTIFACT_DIR, { recursive: true });
  const mongoDir = await fs.mkdtemp('/tmp/ayra-p20c-mongo-');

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

  try {
    const bundle = await collectBundleInventory();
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

    assert(await checkCatalogueWriteStorage(), 'Catalogue write storage must be ready');
    assert(await checkCommerceStorage(), 'Commerce storage must be ready');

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

    await User.create({
      publicId: adminPublicId,
      fullName: 'Phase 20C Audit Ops',
      email: 'ops-p20c@ayra.test',
      passwordHash,
      role: 'admin',
      status: 'active',
      emailVerifiedAt: new Date(),
      adminMfaSecret: sealAdminTotp(totpSeed, adminTotpKey, adminPublicId),
    });

    const custId = `cust-${randomUUID().slice(0, 8)}`;
    await User.create({
      publicId: custId,
      fullName: 'Confidential Audit Buyer',
      email: 'buyer-p20c@ayra.test',
      passwordHash,
      role: 'customer',
      status: 'active',
      emailVerifiedAt: new Date(),
    });

    // Seed representative catalogue taxonomy + products + variants + inventory
    const ringsCat = await Category.create({
      slug: 'rings',
      name: 'Rings',
      parentId: null,
      status: 'active',
      sortOrder: 1,
      images: [{ url: `${MEDIA_ORIGIN}/cat-rings.webp`, alt: 'Rings category', role: 'primary' }],
    });
    await Category.create([
      {
        slug: 'necklaces',
        name: 'Necklaces',
        parentId: null,
        status: 'active',
        sortOrder: 2,
        images: [
          { url: `${MEDIA_ORIGIN}/cat-neck.webp`, alt: 'Necklaces category', role: 'primary' },
        ],
      },
      {
        slug: 'earrings',
        name: 'Earrings',
        parentId: null,
        status: 'active',
        sortOrder: 3,
      },
      {
        slug: 'bracelets',
        name: 'Bracelets',
        parentId: null,
        status: 'active',
        sortOrder: 4,
      },
      {
        slug: 'solitaires',
        name: 'Solitaires',
        parentId: ringsCat._id,
        status: 'active',
        sortOrder: 1,
      },
    ]);
    const sigCol = await Collection.create({
      slug: 'signature',
      name: 'Signature Edit',
      status: 'active',
      images: [{ url: `${MEDIA_ORIGIN}/col-sig.webp`, alt: 'Signature edit', role: 'primary' }],
    });

    const sampleProductId = `prod-${randomUUID().slice(0, 8)}`;
    const sampleProductDoc = await Product.create({
      publicId: sampleProductId,
      slug: 'celeste-halo-ring',
      name: 'Celeste Halo Ring',
      description: 'Sculptural champagne-tone artificial jewellery ring.',
      categoryId: ringsCat._id,
      collectionIds: [sigCol._id],
      baseMaterial: 'Brass alloy',
      finish: 'Polished',
      plating: 'Champagne gold-tone',
      specificationsVerified: true,
      bestsellerRank: 1,
      featured: true,
      newArrival: true,
      status: 'active',
      publishedAt: new Date(),
      images: [
        { url: `${MEDIA_ORIGIN}/ring-p20c.webp`, alt: 'Celeste Halo Ring', role: 'primary' },
      ],
    });

    const sampleVariantId = `var-${randomUUID().slice(0, 8)}`;
    const sampleVariantDoc = await ProductVariant.create({
      publicId: sampleVariantId,
      productId: sampleProductDoc._id,
      sku: 'AYR-P20C-001',
      options: { finish: 'champagne', size: '6' },
      pricePaise: 420_000,
      currency: 'INR',
      saleEnabled: true,
      status: 'active',
    });
    await Inventory.create({
      variantId: sampleVariantDoc._id,
      availableStock: 20,
      reservedStock: 0,
    });

    const authService = createAuthService({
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

    const app = createApp({
      config: appConfig,
      readinessCheck: async () => ({ database: mongoose.connection.readyState === 1 }),
      authService,
      catalogueWrites: true,
      commerceWrites: true,
      commerceSandbox: sandboxPolicy,
      logger: silentLogger,
    });

    apiServer = http.createServer(app);
    await new Promise((resolve) => apiServer.listen(API_PORT, '127.0.0.1', resolve));
    await waitForPort(`http://127.0.0.1:${API_PORT}/api/v1/health`);
    proxyServer = await startStaticAndApiProxyServer();

    // Seed 6 orders (5 normal + 1 reconciliation flagged) cleanly via storefront customer session
    const custLogin = await apiJson('/auth/login', {
      method: 'POST',
      origin: CLIENT_ORIGIN,
      body: { email: 'buyer-p20c@ayra.test', password: runtimeSecret },
    });
    const custCookie = (custLogin.headers.getSetCookie?.() || [])
      .map((c) => c.split(';')[0])
      .join('; ');
    const orderIds = [];
    for (let i = 0; i < 6; i++) {
      const q = await apiJson('/checkout/quote', {
        method: 'POST',
        cookie: custCookie,
        origin: CLIENT_ORIGIN,
        body: {
          version: 1,
          lines: [{ productId: sampleProductId, variantId: sampleVariantId, quantity: 1 }],
          contact: {
            fullName: 'Confidential Audit Buyer',
            email: 'buyer-p20c@ayra.test',
            mobile: '9876543210',
          },
          deliveryAddress: {
            line1: '100 Secret St',
            city: 'Bengaluru',
            state: 'Karnataka',
            pinCode: '560001',
            country: 'IN',
          },
        },
      });
      assert(q.status === 200, `Quote creation expected 200, got ${q.status}`);
      const o = await apiJson('/orders', {
        method: 'POST',
        cookie: custCookie,
        origin: CLIENT_ORIGIN,
        headers: { 'Idempotency-Key': `p20c-ord-${i}-${randomUUID()}` },
        body: { quoteId: q.json.data.quote.quoteId },
      });
      assert(o.status === 201, `Order creation expected 201, got ${o.status}`);
      orderIds.push(o.json.data.order.id);
    }

    // Trigger 1 reconciliation mismatch on the 6th order via sandbox webhook
    const payInit = await apiJson(`/orders/${orderIds[5]}/payment`, {
      method: 'POST',
      origin: CLIENT_ORIGIN,
      cookie: custCookie,
    });
    const mismatchPayload = JSON.stringify({
      eventId: `evt-p20c-${randomUUID()}`,
      type: 'paid',
      reference: payInit.json.data.payment.reference,
      amountPaise: 999,
      currency: 'INR',
    });
    const sig = createHmac('sha256', signingKey).update(mismatchPayload).digest('hex');
    await apiJson('/payments/webhooks/sandbox', {
      method: 'POST',
      headers: { 'X-Sandbox-Signature': sig },
      body: mismatchPayload,
    });

    // Launch browser and measure all 10 routes
    browser = await chromium.launch();
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      ...(CAPTURE_VISUALS
        ? { recordVideo: { dir: ARTIFACT_DIR, size: { width: 1280, height: 720 } } }
        : {}),
    });
    await ctx.route(`${MEDIA_ORIGIN}/**`, async (route) => {
      await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: TINY_JEWELLERY_SVG });
    });

    const page = await ctx.newPage();
    await page.addInitScript(() => {
      window.__p20cCls = 0;
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (!entry.hadRecentInput) window.__p20cCls += entry.value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
      } catch {
        // unsupported
      }
    });

    let activeApiCalls = [];
    page.on('request', (req) => {
      const u = new URL(req.url());
      if (u.pathname.startsWith('/api/v1/')) {
        activeApiCalls.push({ method: req.method(), path: `${u.pathname}${u.search}` });
      }
    });

    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const measureRoute = async (name, navigateFn, readySelector) => {
      activeApiCalls = [];
      await page.evaluate(() => {
        window.__p20cCls = 0;
      });
      const t0 = performance.now();
      await navigateFn();
      await page.waitForSelector(readySelector);
      const loadMs = Math.round(performance.now() - t0);
      await page.waitForTimeout(120);
      const cls = Number((await page.evaluate(() => window.__p20cCls)).toFixed(4));
      const duplicateCheck = activeApiCalls.reduce((acc, item) => {
        acc[item.path] = (acc[item.path] || 0) + 1;
        return acc;
      }, {});
      const duplicates = Object.entries(duplicateCheck)
        .filter(([, count]) => count > 1)
        .map(([p, c]) => ({ path: p, count: c }));
      const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      const heap = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? null);
      return {
        route: name,
        loadMs,
        cls,
        apiRequestCount: activeApiCalls.length,
        duplicates,
        axeViolations: axe.violations.length,
        heapBytes: heap,
        requests: activeApiCalls.map((r) => `${r.method} ${r.path}`),
      };
    };

    const routeMetrics = [];

    // 1. Login (unauthenticated)
    await page.goto(`${ADMIN_ORIGIN}/login`, { waitUntil: 'networkidle' });
    const loginCls = Number((await page.evaluate(() => window.__p20cCls)).toFixed(4));
    const loginAxe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    routeMetrics.push({
      route: 'login',
      loadMs: 0,
      cls: loginCls,
      apiRequestCount: activeApiCalls.length,
      duplicates: [],
      axeViolations: loginAxe.violations.length,
    });
    if (CAPTURE_VISUALS) {
      await page.screenshot({ path: path.join(ARTIFACT_DIR, '01-login-audit.png') });
    }

    // Sign in with real admin + current TOTP
    await page.fill('#admin-email', 'ops-p20c@ayra.test');
    await page.fill('#admin-password', runtimeSecret);
    await page.fill('#admin-mfa', totpCode(totpSeed, Math.floor(Date.now() / 30_000)));
    activeApiCalls = [];
    const tLoginStart = performance.now();
    await page.click('button:has-text("Log in")');
    await page.waitForSelector('h1:has-text("AYRA Catalogue & Operations Overview")');
    const overviewLoadMs = Math.round(performance.now() - tLoginStart);
    await page.waitForTimeout(200);
    const overviewAxe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    routeMetrics.push({
      route: 'overview',
      loadMs: overviewLoadMs,
      cls: Number((await page.evaluate(() => window.__p20cCls)).toFixed(4)),
      apiRequestCount: activeApiCalls.length,
      duplicates: [],
      axeViolations: overviewAxe.violations.length,
      requests: activeApiCalls.map((r) => `${r.method} ${r.path}`),
    });
    if (CAPTURE_VISUALS) {
      await page.screenshot({ path: path.join(ARTIFACT_DIR, '02-overview-live.png') });
    }

    // 3. Product Listing
    routeMetrics.push(
      await measureRoute(
        'products',
        () => page.click('a[href="/catalog/products"]'),
        'text="Celeste Halo Ring"',
      ),
    );
    if (CAPTURE_VISUALS) {
      await page.screenshot({ path: path.join(ARTIFACT_DIR, '03-products-live.png') });
    }

    // 4. Product Editor
    routeMetrics.push(
      await measureRoute(
        'product-editor',
        () => page.click(`a[href="/catalog/products/${sampleProductId}"]`),
        'button:has-text("Save Changes")',
      ),
    );
    if (CAPTURE_VISUALS) {
      await page.screenshot({ path: path.join(ARTIFACT_DIR, '04-product-editor-live.png') });
    }

    // 5. Inventory (+ filter interaction latency)
    const invMetric = await measureRoute(
      'inventory',
      () => page.click('a[href="/catalog/inventory"]'),
      `code:has-text("${sampleVariantId}")`,
    );
    activeApiCalls = [];
    const tInvFilter = performance.now();
    await page.selectOption('select[aria-label="Filter inventory by availability"]', 'in_stock');
    await page.waitForSelector(`code:has-text("${sampleVariantId}")`);
    await page.waitForTimeout(100);
    invMetric.filterInteractionMs = Math.round(performance.now() - tInvFilter);
    invMetric.filterApiRequestCount = activeApiCalls.length;
    invMetric.filterRequests = activeApiCalls.map((r) => `${r.method} ${r.path}`);
    routeMetrics.push(invMetric);
    if (CAPTURE_VISUALS) {
      await page.screenshot({ path: path.join(ARTIFACT_DIR, '05-inventory-live.png') });
    }

    // 6. Categories
    routeMetrics.push(
      await measureRoute(
        'categories',
        () => page.click('a[href="/catalog/categories"]'),
        'code:has-text("solitaires")',
      ),
    );

    // 7. Collections
    routeMetrics.push(
      await measureRoute(
        'collections',
        () => page.click('a[href="/catalog/collections"]'),
        'code:has-text("signature")',
      ),
    );

    // 8. Orders
    routeMetrics.push(
      await measureRoute(
        'orders',
        () => page.click('a[href="/orders"]'),
        `code:has-text("${orderIds[0]}")`,
      ),
    );
    if (CAPTURE_VISUALS) {
      await page.screenshot({ path: path.join(ARTIFACT_DIR, '06-orders-live.png') });
    }

    // 9. Order Detail
    routeMetrics.push(
      await measureRoute(
        'order-detail',
        () => page.click(`a[href="/orders/${orderIds[0]}"]`),
        'h2:has-text("Purchased Items")',
      ),
    );
    if (CAPTURE_VISUALS) {
      await page.screenshot({ path: path.join(ARTIFACT_DIR, '07-order-detail-live.png') });
    }

    // 10. Reconciliation
    routeMetrics.push(
      await measureRoute(
        'reconciliation',
        () => page.click('a[href="/orders/reconciliation"]'),
        `code:has-text("${orderIds[5]}")`,
      ),
    );
    if (CAPTURE_VISUALS) {
      await page.screenshot({ path: path.join(ARTIFACT_DIR, '08-reconciliation-live.png') });
    }

    // Responsive 8-width overflow audit on representative pages (Overview, Orders, OrderDetail, ProductEditor)
    const responsiveResults = [];
    for (const [label, targetPath] of [
      ['overview', '/'],
      ['products', '/catalog/products'],
      ['product-editor', `/catalog/products/${sampleProductId}`],
      ['orders', '/orders'],
      ['order-detail', `/orders/${orderIds[0]}`],
    ]) {
      await page.goto(`${ADMIN_ORIGIN}${targetPath}`, { waitUntil: 'networkidle' });
      for (const width of VIEWPORT_WIDTHS) {
        await page.setViewportSize({ width, height: 860 });
        await page.waitForTimeout(50);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        responsiveResults.push({ route: label, width, overflow });
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    if (CAPTURE_VISUALS) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${ADMIN_ORIGIN}/orders`, { waitUntil: 'networkidle' });
      await page.screenshot({ path: path.join(ARTIFACT_DIR, '09-mobile-orders-390.png') });
      await page.setViewportSize({ width: 1280, height: 800 });
    }

    // Memory churn check: cycle across routes 3 times and compare heap
    const heapBeforeLoop = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? null);
    for (let cycle = 0; cycle < 3; cycle++) {
      await page.click('a[href="/catalog/products"]');
      await page.waitForSelector('h1:has-text("Product Management")');
      await page.click('a[href="/orders"]');
      await page.waitForSelector('h1:has-text("Orders Monitoring Queue")');
    }
    const heapAfterLoop = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? null);

    const videoObj = CAPTURE_VISUALS ? page.video() : null;
    await ctx.close();
    if (videoObj) {
      const rec = await videoObj.path();
      if (rec) await fs.rename(rec, path.join(ARTIFACT_DIR, 'phase20c-hardening-audit.webm'));
    }

    const report = {
      phase: PHASE_ARG,
      bundle: {
        entry: bundle.entry,
        lazyJsCount: bundle.lazyJsCount,
        sourceMapCount: bundle.sourceMapCount,
      },
      routeMetrics,
      responsiveCheckCount: responsiveResults.length,
      responsiveOverflowFailures: responsiveResults.filter((r) => r.overflow),
      heapBeforeLoop,
      heapAfterLoop,
      pageErrors,
    };

    await fs.writeFile(
      path.join(ARTIFACT_DIR, `metrics-${PHASE_ARG}.json`),
      JSON.stringify(report, null, 2),
    );
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await browser?.close().catch(() => {});
    await proxyServer?.close?.();
    await new Promise((r) => (apiServer ? apiServer.close(r) : r()));
    await database?.disconnect().catch(() => {});
    mongod.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    await fs.rm(mongoDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
