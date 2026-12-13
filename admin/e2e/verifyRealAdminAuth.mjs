import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { chromium } from '../../node_modules/playwright-core/index.mjs';

const BACKEND_ROOT = '/Users/venkatesh/Jwellery/backend';
const ADMIN_DIST = '/Users/venkatesh/Jwellery/frontend/admin/dist';
const ARTIFACT_DIR = '/Users/venkatesh/Jwellery/frontend/admin/artifacts/phase18a';
const MONGOD_BIN = '/Users/venkatesh/.cache/mongodb-binaries/mongod-arm64-darwin-8.2.6';

const MONGO_PORT = 29788;
const API_PORT = 5085;
const ADMIN_PORT = 5185;
const ADMIN_ORIGIN = `http://127.0.0.1:${ADMIN_PORT}`;
const CLIENT_ORIGIN = 'http://127.0.0.1:5183';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
};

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

async function main() {
  await fs.mkdir(ARTIFACT_DIR, { recursive: true });
  const mongoDir = await fs.mkdtemp('/tmp/ayra-p18a-mongo-');

  const mongod = spawn(
    MONGOD_BIN,
    ['--port', String(MONGO_PORT), '--bind_ip', '127.0.0.1', '--dbpath', mongoDir, '--quiet'],
    { stdio: 'ignore' },
  );

  // Dynamically load verified Phase 15 backend modules (read-only zero edits)
  const [
    { createApp },
    { createDatabase },
    { AuthSession },
    { User },
    { sealAdminTotp, totpCode },
    { createAuthService },
    { hashPassword },
    { silentLogger },
  ] = await Promise.all([
    import(`${BACKEND_ROOT}/src/app.js`),
    import(`${BACKEND_ROOT}/src/config/database.js`),
    import(`${BACKEND_ROOT}/src/models/AuthSession.js`),
    import(`${BACKEND_ROOT}/src/models/User.js`),
    import(`${BACKEND_ROOT}/src/services/auth/adminMfa.js`),
    import(`${BACKEND_ROOT}/src/services/auth/authService.js`),
    import(`${BACKEND_ROOT}/src/services/auth/password.js`),
    import(`${BACKEND_ROOT}/src/tests/helpers.js`),
  ]);

  let database;
  let apiServer;
  let proxyServer;
  let browser;

  try {
    const dbUri = `mongodb://127.0.0.1:${MONGO_PORT}/ayra_p18a_${randomUUID().replaceAll('-', '').slice(0, 12)}_test`;

    database = createDatabase({
      uri: dbUri,
      directConnection: true,
      serverSelectionTimeoutMS: 5000,
      maxPoolSize: 5,
      logger: silentLogger,
    });

    // Wait up to 8s for mongod readiness
    for (let i = 0; i < 40; i++) {
      try {
        await database.connect();
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 200));
      }
    }

    await Promise.all([User.createIndexes(), AuthSession.createIndexes()]);

    const adminTotpKey = randomBytes(32);
    const totpSeed = randomBytes(20);
    const adminPublicId = `adm-${randomUUID().slice(0, 8)}`;
    const runtimeSecret = randomBytes(16).toString('hex'); // ephemeral per-run password
    const passwordHash = await hashPassword(runtimeSecret);

    // Out-of-band provisioned admin + customer accounts (disposable isolated DB only)
    const adminDoc = await User.create({
      publicId: adminPublicId,
      fullName: 'E2E Operations Lead',
      email: 'ops-e2e@ayra.test',
      passwordHash,
      role: 'admin',
      status: 'active',
      emailVerifiedAt: new Date(),
      adminMfaSecret: sealAdminTotp(totpSeed, adminTotpKey, adminPublicId),
    });

    await User.create({
      publicId: `cust-${randomUUID().slice(0, 8)}`,
      fullName: 'Storefront Customer',
      email: 'cust-e2e@ayra.test',
      passwordHash,
      role: 'customer',
      status: 'active',
      emailVerifiedAt: new Date(),
    });

    let fakeOffsetMs = 0;
    const authService = createAuthService({
      now: () => Date.now() + fakeOffsetMs,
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
      rateLimit: { windowMs: 60_000, max: 300 },
      catalogue: { mediaOrigins: ['https://cdn.example.invalid'] },
      auth: {
        adminOrigin: ADMIN_ORIGIN,
        clientOrigin: CLIENT_ORIGIN,
        rateLimit: { windowMs: 60_000, max: 100 },
        sessionTtlSeconds: { customer: 86_400, admin: 14_400 },
        adminTotpKey: adminTotpKey.toString('base64url'),
      },
    };

    const app = createApp({
      config: appConfig,
      readinessCheck: async () => true,
      authService,
      catalogueWrites: false,
      logger: silentLogger,
    });

    apiServer = http.createServer(app);
    await new Promise((resolve) => apiServer.listen(API_PORT, '127.0.0.1', resolve));
    await waitForPort(`http://127.0.0.1:${API_PORT}/api/v1/health`);

    proxyServer = await startStaticAndApiProxyServer();

    // Direct CSRF & cross-role API contract checks
    const csrfRejectRes = await fetch(`${ADMIN_ORIGIN}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { Origin: 'http://untrusted-site.invalid' },
    });
    const unauthAdminRes = await fetch(`${ADMIN_ORIGIN}/api/v1/admin/products`);

    // Launch real Chromium against the compiled Production Bundle (`dist/`) + real Phase 15 backend
    browser = await chromium.launch();
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      recordVideo: { dir: ARTIFACT_DIR, size: { width: 1280, height: 720 } },
    });
    const page = await ctx.newPage();

    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    // 1. Unauthenticated access redirects fail-closed to /login (and no dev preview button exists in prod bundle!)
    await page.goto(`${ADMIN_ORIGIN}/catalog/products`, { waitUntil: 'networkidle' });
    const unauthRedirectPath = new URL(page.url()).pathname;
    const previewBtnsCount = await page
      .locator('button:has-text("Enter Development Preview Workspace")')
      .count();

    // 2. Customer account rejection on Admin origin
    await page.fill('#admin-email', 'cust-e2e@ayra.test');
    await page.fill('#admin-password', runtimeSecret);
    await page.click('button:has-text("Log in")');
    await page.waitForSelector('[role="alert"]');
    const customerRejectText = await page.locator('[role="alert"]').textContent();

    // 3. Invalid TOTP rejection for Admin
    await page.fill('#admin-email', 'ops-e2e@ayra.test');
    await page.fill('#admin-password', runtimeSecret);
    await page.fill('#admin-mfa', '000000');
    await page.click('button:has-text("Log in")');
    await page.waitForSelector('[role="alert"]');
    const invalidMfaText = await page.locator('[role="alert"]').textContent();

    // 4. Valid Administrator login -> preserves safe deep-link back to /catalog/products + sets 4h HttpOnly cookie
    const validTotp = totpCode(totpSeed, Math.floor(Date.now() / 30_000));
    await page.fill('#admin-mfa', validTotp);
    await page.click('button:has-text("Log in")');
    await page.waitForSelector('h1:has-text("Product Management")');

    const cookies = await ctx.cookies();
    const sessionCookie = cookies.find((c) => c.name === 'ayra_session');
    const storageCounts = await page.evaluate(() => ({
      localStorageKeys: window.localStorage.length,
      sessionStorageKeys: window.sessionStorage.length,
    }));

    // Verify 4-hour TTL (~14400s) and HttpOnly flag
    const cookieMaxAgeSec = sessionCookie
      ? Math.round(sessionCookie.expires - Date.now() / 1000)
      : 0;
    const isHttpOnly = Boolean(sessionCookie?.httpOnly);

    // 5. Refresh persistence: page.reload() keeps administrator authenticated!
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('h1:has-text("Product Management")');
    const persistedAfterReload = await page.locator('text=E2E Operations Lead').isVisible();

    // 6. Confirm /api/v1/admin/products returns 200 for signed-in admin via same-origin cookie
    const adminApiStatus = await page.evaluate(async () => {
      const res = await fetch('/api/v1/admin/products', { credentials: 'same-origin' });
      return res.status;
    });

    // 7. Logout & MongoDB session revocation
    await page.click('button[aria-label="Sign out"]');
    await page.waitForSelector('button:has-text("Log in")');
    const sessionsLeftAfterLogout = await AuthSession.countDocuments({ userId: adminDoc._id });

    // Confirm reload stays unauthenticated cleanly
    await page.goto(`${ADMIN_ORIGIN}/catalog/inventory`, { waitUntil: 'networkidle' });
    const postLogoutRedirectPath = new URL(page.url()).pathname;

    // 8. 4-hour Admin Session Expiry verification (issue session -> advance backend clock 4h + 10s -> reload fails closed)
    fakeOffsetMs = 61_000;
    const secondTotp = totpCode(totpSeed, Math.floor((Date.now() + fakeOffsetMs) / 30_000));
    await page.fill('#admin-email', 'ops-e2e@ayra.test');
    await page.fill('#admin-password', runtimeSecret);
    await page.fill('#admin-mfa', secondTotp);
    await page.click('button:has-text("Log in")');
    await page.waitForSelector('h1:has-text("Inventory & Stock Ledger")');

    // Fast-forward server clock 4 hours + 10 seconds -> session expires immediately
    fakeOffsetMs += 14_410_000;
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('button:has-text("Log in")');
    const expiredRedirectPath = new URL(page.url()).pathname;

    const video = page.video();
    await ctx.close();
    const recPath = video ? await video.path() : null;
    if (recPath) {
      await fs.rename(recPath, path.join(ARTIFACT_DIR, 'phase18a-real-admin-auth-flow.webm'));
    }

    console.log(
      JSON.stringify(
        {
          pageErrors,
          csrfRejectStatus: csrfRejectRes.status,
          unauthAdminApiStatus: unauthAdminRes.status,
          unauthRedirectPath,
          previewBtnsCountInProd: previewBtnsCount,
          customerRejectText: customerRejectText?.trim(),
          invalidMfaText: invalidMfaText?.trim(),
          cookieName: sessionCookie?.name,
          isHttpOnly,
          cookieTtlSecondsApprox: cookieMaxAgeSec,
          storageCounts,
          persistedAfterReload,
          adminApiStatus,
          sessionsLeftAfterLogout,
          postLogoutRedirectPath,
          expiredRedirectPath,
        },
        null,
        2,
      ),
    );
  } finally {
    if (browser) await browser.close();
    if (proxyServer) proxyServer.close();
    if (apiServer) apiServer.close();
    await database?.disconnect().catch(() => {});
    mongod.kill('SIGTERM');
    await fs.rm(mongoDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
