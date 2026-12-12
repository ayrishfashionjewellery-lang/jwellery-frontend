import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

import AxeBuilder from '../../node_modules/@axe-core/playwright/dist/index.mjs';
import { chromium } from '../../node_modules/playwright-core/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_ROOT = path.resolve(__dirname, '..');
const ADMIN_DIST = path.join(ADMIN_ROOT, 'dist');
const ARTIFACT_ROOT = path.join(ADMIN_ROOT, 'artifacts', 'phase23ea');

const PHASE = process.argv.find((a) => a.startsWith('--phase='))?.split('=')[1] || 'before';
const OUT_DIR = path.join(ARTIFACT_ROOT, PHASE);
const PORT = 5195;
const ORIGIN = `http://127.0.0.1:${PORT}`;

const VIEWPORT_WIDTHS = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920];
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag22aa'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
};

const SYNTHETIC_IMG = 'https://res.cloudinary.com/ayra-synthetic/image/upload/v1/ring-primary.webp';
const BROKEN_IMG = 'https://res.cloudinary.com/ayra-synthetic/image/upload/v1/missing-404.webp';

const SYNTHETIC_SVG_BYTES = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800"><rect width="600" height="800" fill="#FAF8F3"/><rect x="40" y="40" width="520" height="720" fill="#E9DFD0" stroke="#B69B69" stroke-width="3"/><circle cx="300" cy="390" r="105" fill="none" stroke="#B69B69" stroke-width="18"/><text x="300" y="640" font-family="serif" font-size="22" text-anchor="middle" fill="#302A24">AYRA SYNTHETIC</text></svg>`,
);

const CATEGORIES = [
  {
    slug: 'rings',
    name: 'Rings',
    status: 'active',
    sortOrder: 1,
    description: 'Sculpted bands and solitaires.',
    images: [{ url: SYNTHETIC_IMG, alt: 'Rings category', role: 'primary' }],
    subcategories: [
      {
        slug: 'solitaire',
        name: 'Solitaire',
        status: 'active',
        sortOrder: 1,
        description: 'Prong solitaire settings.',
      },
    ],
  },
  {
    slug: 'earrings',
    name: 'Earrings',
    status: 'active',
    sortOrder: 2,
    description: 'Studs and articulated drops.',
    images: [],
    subcategories: [],
  },
];

const COLLECTIONS = [
  {
    slug: 'signature-heirloom',
    name: 'Signature Heirloom',
    status: 'active',
    description: 'Warm champagne-toned statement forms.',
    images: [{ url: SYNTHETIC_IMG, alt: 'Signature Heirloom', role: 'primary' }],
    memberCount: 2,
  },
  {
    slug: 'archive-draft',
    name: 'Seasonal Preview',
    status: 'draft',
    description: 'Upcoming capsule draft.',
    images: [],
    memberCount: 0,
  },
];

const PRODUCTS = [
  {
    id: 'prod-ring-solitaire-01',
    publicId: 'prod-ring-solitaire-01',
    slug: 'solitaire-champagne-ring',
    name: 'Solitaire Champagne Band Ring',
    description: 'Hand-finished brass band with bezel-set solitaire cubic zirconia.',
    category: { slug: 'rings', name: 'Rings' },
    subcategory: { slug: 'solitaire', name: 'Solitaire' },
    collections: [{ slug: 'signature-heirloom', name: 'Signature Heirloom' }],
    tags: ['solitaire', 'ring'],
    baseMaterial: 'Brass',
    finish: 'High polish',
    plating: '18k champagne gold tone',
    decorativeStones: [
      { label: 'Cubic Zirconia', color: 'Clear', shape: 'Round', setting: 'Bezel' },
    ],
    images: [
      { url: SYNTHETIC_IMG, alt: 'Solitaire Champagne Band Ring front view', role: 'primary' },
      { url: BROKEN_IMG, alt: 'Solitaire Champagne Band Ring detail', role: 'detail' },
    ],
    status: 'active',
    featured: true,
    newArrival: true,
    bestsellerRank: 1,
    specificationsVerified: true,
    minPricePaise: 450000,
    maxPricePaise: 520000,
    variantCount: 2,
  },
  {
    id: 'prod-earring-drop-02',
    publicId: 'prod-earring-drop-02',
    slug: 'crescent-drop-earrings',
    name: 'Crescent Drop Earrings',
    description: 'Lightweight sculptural crescent drops for evening wear.',
    category: { slug: 'earrings', name: 'Earrings' },
    subcategory: null,
    collections: [],
    tags: ['earrings'],
    baseMaterial: '',
    finish: 'Satin brushed',
    plating: '',
    decorativeStones: [],
    images: [],
    status: 'draft',
    featured: false,
    newArrival: false,
    bestsellerRank: null,
    specificationsVerified: false,
    minPricePaise: 320000,
    maxPricePaise: 320000,
    variantCount: 1,
  },
];

const VARIANTS_BY_PRODUCT = {
  'prod-ring-solitaire-01': [
    {
      id: 'var-ring-01-s12',
      publicId: 'var-ring-01-s12',
      productId: 'prod-ring-solitaire-01',
      sku: 'AYR-RNG-001-12',
      options: { finish: 'champagne', size: '12' },
      pricePaise: 450000,
      currency: 'INR',
      saleEnabled: true,
      status: 'active',
      images: [{ url: SYNTHETIC_IMG, alt: 'Size 12 variant', role: 'primary' }],
    },
    {
      id: 'var-ring-01-s14',
      publicId: 'var-ring-01-s14',
      productId: 'prod-ring-solitaire-01',
      sku: 'AYR-RNG-001-14',
      options: { finish: 'champagne', size: '14' },
      pricePaise: 520000,
      currency: 'INR',
      saleEnabled: false,
      status: 'active',
      images: [],
    },
  ],
  'prod-earring-drop-02': [
    {
      id: 'var-ear-02-std',
      publicId: 'var-ear-02-std',
      productId: 'prod-earring-drop-02',
      sku: 'AYR-EAR-002',
      options: { finish: 'brushed gold' },
      pricePaise: 320000,
      currency: 'INR',
      saleEnabled: false,
      status: 'draft',
      images: [],
    },
  ],
};

const INVENTORY = [
  {
    variantId: 'var-ring-01-s12',
    productId: 'prod-ring-solitaire-01',
    sku: 'AYR-RNG-001-12',
    productName: 'Solitaire Champagne Band Ring',
    categoryName: 'Rings',
    productStatus: 'active',
    variantStatus: 'active',
    saleEnabled: true,
    initialized: true,
    availableStock: 14,
    reservedStock: 2,
    totalStock: 16,
    stockStatus: 'in_stock',
    updatedAt: '2026-12-12T10:00:00.000Z',
    lastAdjustment: {
      delta: 10,
      reason: 'Restock batch',
      previousAvailable: 4,
      nextAvailable: 14,
      at: '2026-12-12T10:00:00.000Z',
    },
  },
  {
    variantId: 'var-ring-01-s14',
    productId: 'prod-ring-solitaire-01',
    sku: 'AYR-RNG-001-14',
    productName: 'Solitaire Champagne Band Ring',
    categoryName: 'Rings',
    productStatus: 'active',
    variantStatus: 'active',
    saleEnabled: false,
    initialized: true,
    availableStock: 0,
    reservedStock: 1,
    totalStock: 1,
    stockStatus: 'out_of_stock',
    updatedAt: '2026-12-12T09:00:00.000Z',
  },
  {
    variantId: 'var-ear-02-std',
    productId: 'prod-earring-drop-02',
    sku: 'AYR-EAR-002',
    productName: 'Crescent Drop Earrings',
    categoryName: 'Earrings',
    productStatus: 'draft',
    variantStatus: 'draft',
    saleEnabled: false,
    initialized: false,
    availableStock: 0,
    reservedStock: 0,
    totalStock: 0,
    stockStatus: 'missing',
  },
];

const ORDERS = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    placedAt: '2026-12-11T14:20:00.000Z',
    orderState: 'confirmed',
    paymentState: 'reconciliation_required',
    fulfilmentState: 'unfulfilled',
    reservationState: 'held',
    reconciliationRequired: true,
    reconciliationReason: 'payment-amount-or-currency-mismatch',
    refundState: 'none',
    sandbox: false,
    paymentProvider: 'synthetic-gateway',
    paymentReference: 'PAY_SYNTH_9012',
    deliveryRegion: { city: 'Bengaluru', state: 'Karnataka', country: 'IN' },
    totals: {
      currency: 'INR',
      merchandiseSubtotalPaise: 900000,
      shippingPaise: null,
      taxPaise: null,
      discountPaise: null,
      payablePaise: 900000,
    },
    reservation: {
      id: '22222222-2222-4222-8222-222222222222',
      state: 'held',
      expiresAt: '2026-12-11T15:00:00.000Z',
      changedAt: '2026-12-11T14:20:00.000Z',
    },
    shipment: {},
    lines: [
      {
        productId: 'prod-ring-solitaire-01',
        variantId: 'var-ring-01-s12',
        slug: 'solitaire-champagne-ring',
        productName: 'Solitaire Champagne Band Ring',
        sku: 'AYR-RNG-001-12',
        options: { finish: 'champagne', size: '12' },
        quantity: 2,
        unitPricePaise: 450000,
        lineSubtotalPaise: 900000,
        image: { url: SYNTHETIC_IMG, alt: 'Solitaire Champagne Band Ring' },
      },
    ],
    audit: [
      { at: '2026-12-11T14:20:00.000Z', event: 'order.created', actor: 'customer' },
      {
        at: '2026-12-11T14:21:00.000Z',
        event: 'payment.reconciliation_flagged',
        actor: 'system',
      },
    ],
  },
];

function startStaticServer() {
  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url, ORIGIN);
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
  return new Promise((resolve) => server.listen(PORT, '127.0.0.1', () => resolve(server)));
}

async function collectBundleInventory() {
  const assetsDir = path.join(ADMIN_DIST, 'assets');
  const files = await fs.readdir(assetsDir);
  let jsBytes = 0;
  let jsGzipBytes = 0;
  let cssBytes = 0;
  let entryJs = null;
  for (const name of files) {
    if (name.endsWith('.js') || name.endsWith('.css')) {
      const buf = await fs.readFile(path.join(assetsDir, name));
      const gz = zlib.gzipSync(buf).length;
      if (name.endsWith('.js')) {
        jsBytes += buf.length;
        jsGzipBytes += gz;
        if (/^index-.*\.js$/.test(name)) entryJs = { file: name, bytes: buf.length, gzipBytes: gz };
      } else {
        cssBytes += buf.length;
      }
    }
  }
  return { entryJs, totalJsBytes: jsBytes, totalJsGzipBytes: jsGzipBytes, totalCssBytes: cssBytes };
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const server = await startStaticServer();
  const browser = await chromium.launch({ headless: true });

  const report = {
    phase: PHASE,
    bundle: await collectBundleInventory(),
    consoleErrors: [],
    pageErrors: [],
    axeIssues: [],
    viewportIssues: [],
    routes: {},
    interactions: {},
  };

  let authenticated = false;
  let apiRequestCount = 0;

  const installMockRoutes = async (page) => {
    await page.route('https://res.cloudinary.com/ayra-synthetic/**', (route) => {
      if (route.request().url().includes('missing-404')) {
        return route.fulfill({ status: 404, body: 'Not found' });
      }
      return route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: SYNTHETIC_SVG_BYTES,
      });
    });

    await page.route('**/api/v1/**', (route) => {
      apiRequestCount += 1;
      const url = new URL(route.request().url());
      const pathname = url.pathname.replace(/^\/api\/v1/, '');
      const ok = (data, meta) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data,
            ...(meta ? { meta } : {}),
            requestId: 'req-audit',
          }),
        });

      if (pathname === '/health') return ok({ status: 'healthy', service: 'jewellery-api' });
      if (pathname === '/ready') return ok({ status: 'ready', checks: { database: 'up' } });
      if (pathname === '/auth/session') {
        return ok(
          authenticated
            ? {
                administrator: {
                  id: 'admin-1',
                  username: 'opsadmin',
                  fullName: 'AYRA Operations',
                  role: 'admin',
                },
              }
            : { administrator: null },
        );
      }
      if (pathname === '/auth/login' && route.request().method() === 'POST') {
        authenticated = true;
        return ok({
          administrator: {
            id: 'admin-1',
            username: 'opsadmin',
            fullName: 'AYRA Operations',
            role: 'admin',
          },
        });
      }
      if (pathname === '/admin/products') {
        const status = url.searchParams.get('status') || '';
        const filtered = status ? PRODUCTS.filter((p) => p.status === status) : PRODUCTS;
        return ok(
          { items: filtered },
          { page: 1, pageSize: 8, totalItems: filtered.length, totalPages: 1, hasNextPage: false },
        );
      }
      if (pathname.startsWith('/admin/products/') && pathname.endsWith('/variants')) {
        const pid = pathname.split('/')[3];
        return ok({ items: VARIANTS_BY_PRODUCT[pid] || [] });
      }
      if (pathname.startsWith('/admin/products/')) {
        const pid = pathname.split('/')[3];
        const product = PRODUCTS.find((p) => p.publicId === pid) || PRODUCTS[0];
        return ok({ product });
      }
      if (pathname === '/admin/categories') return ok({ items: CATEGORIES });
      if (pathname === '/admin/collections') return ok({ items: COLLECTIONS });
      if (pathname === '/admin/inventory') return ok({ items: INVENTORY });
      if (pathname === '/admin/orders') {
        const recon = url.searchParams.get('reconciliationRequired');
        const filtered = recon === 'true' ? ORDERS.filter((o) => o.reconciliationRequired) : ORDERS;
        return ok(
          { items: filtered },
          { page: 1, pageSize: 12, totalItems: filtered.length, totalPages: 1, hasNextPage: false },
        );
      }
      if (pathname.startsWith('/admin/orders/')) {
        return ok({ order: ORDERS[0] });
      }
      return route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Not found' },
        }),
      });
    });
  };

  try {
    const routesToAudit = [
      { key: 'login', path: '/login', auth: false },
      { key: 'overview', path: '/', auth: true },
      { key: 'products', path: '/products', auth: true },
      { key: 'product-new', path: '/products/new', auth: true },
      { key: 'product-edit', path: '/products/prod-ring-solitaire-01', auth: true },
      { key: 'variants', path: '/products/prod-ring-solitaire-01/variants', auth: true },
      { key: 'categories', path: '/categories', auth: true },
      { key: 'collections', path: '/collections', auth: true },
      { key: 'inventory', path: '/inventory', auth: true },
      { key: 'orders', path: '/orders', auth: true },
      { key: 'order-detail', path: '/orders/11111111-1111-4111-8111-111111111111', auth: true },
      { key: 'reconciliation', path: '/reconciliation', auth: true },
      { key: 'media', path: '/media', auth: true },
      { key: 'customers', path: '/customers', auth: true },
      { key: 'customer-detail', path: '/customers/preview-boundary', auth: true },
      { key: 'settings', path: '/settings', auth: true },
    ];

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') report.consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => report.pageErrors.push(e.message));
    await installMockRoutes(page);

    for (const r of routesToAudit) {
      authenticated = r.auth;
      const beforeRequests = apiRequestCount;
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.addInitScript(() => {
        window.__cls = 0;
        if ('PerformanceObserver' in window) {
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (!entry.hadRecentInput) window.__cls += entry.value;
            }
          }).observe({ type: 'layout-shift', buffered: true });
        }
      });
      await page.goto(ORIGIN + r.path, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);

      const desktopMetrics = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        cls: window.__cls || 0,
      }));
      const desktopAxe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      await page.screenshot({
        path: path.join(OUT_DIR, `${r.key}-desktop-1440.png`),
        fullPage: true,
        animations: 'disabled',
      });

      const viewportResults = {};
      for (const width of VIEWPORT_WIDTHS) {
        await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
        await page.waitForTimeout(50);
        const vp = await page.evaluate(() => {
          const doc = document.documentElement;
          const overflow = doc.scrollWidth > doc.clientWidth;
          const smallTargets = [];
          for (const el of document.querySelectorAll(
            'button, a[href], input, select, [role="tab"]',
          )) {
            const targetEl =
              el.tagName === 'INPUT' && el.type === 'checkbox' && el.closest('label')
                ? el.closest('label')
                : el;
            const rect = targetEl.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            if (rect.width < 24 || rect.height < 24) {
              smallTargets.push({
                tag: el.tagName,
                text: (el.innerText || el.getAttribute('aria-label') || '').slice(0, 30),
                w: Math.round(rect.width),
                h: Math.round(rect.height),
              });
            }
          }
          return {
            overflow,
            scrollWidth: doc.scrollWidth,
            clientWidth: doc.clientWidth,
            smallTargets,
          };
        });
        viewportResults[width] = vp;
        if (vp.overflow) {
          report.viewportIssues.push({
            route: r.key,
            width,
            scrollWidth: vp.scrollWidth,
            clientWidth: vp.clientWidth,
          });
        }
      }

      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(50);
      const mobileAxe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      await page.screenshot({
        path: path.join(OUT_DIR, `${r.key}-mobile-390.png`),
        fullPage: true,
        animations: 'disabled',
      });

      for (const [label, axeRes] of [
        ['desktop-1440', desktopAxe],
        ['mobile-390', mobileAxe],
      ]) {
        if (axeRes.violations.length > 0) {
          report.axeIssues.push({
            route: r.key,
            viewport: label,
            violations: axeRes.violations.map((v) => ({
              id: v.id,
              impact: v.impact,
              nodes: v.nodes.length,
              help: v.help,
              targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
            })),
          });
        }
      }

      report.routes[r.key] = {
        path: r.path,
        apiRequests: apiRequestCount - beforeRequests,
        cls: Number(desktopMetrics.cls.toFixed(4)),
        desktopAxeViolations: desktopAxe.violations.length,
        mobileAxeViolations: mobileAxe.violations.length,
        viewportOverflowWidths: VIEWPORT_WIDTHS.filter((w) => viewportResults[w].overflow),
        smallTargetsAt390: viewportResults[390].smallTargets.length,
      };
    }

    // Keyboard & modal checks on Inventory + Overview mobile drawer
    authenticated = true;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(ORIGIN + '/', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await page.keyboard.press('Escape');
    report.interactions.drawerFocusReturned = await page.evaluate(
      () => document.activeElement?.getAttribute('aria-label') === 'Open navigation menu',
    );

    await page.goto(ORIGIN + '/inventory', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Adjust Stock' }).first().click();
    const modalVisible = await page.getByRole('dialog').isVisible();
    await page.keyboard.press('Escape');
    const modalClosed = !(await page
      .getByRole('dialog')
      .isVisible()
      .catch(() => false));
    report.interactions.modalEscapeAndReturn = modalVisible && modalClosed;

    await context.close();
  } finally {
    await browser.close();
    server.close();
  }

  await fs.writeFile(path.join(OUT_DIR, 'audit-report.json'), JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify(
      {
        phase: report.phase,
        bundle: report.bundle,
        axeCount: report.axeIssues.length,
        viewportIssues: report.viewportIssues,
        consoleErrors: report.consoleErrors.length,
        pageErrors: report.pageErrors.length,
        routes: report.routes,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
