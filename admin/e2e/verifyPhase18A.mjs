import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '../../node_modules/playwright-core/index.mjs';
import AxeBuilder from '../../node_modules/@axe-core/playwright/dist/index.mjs';

const ADMIN_DIR = '/Users/venkatesh/Jwellery/frontend/admin';
const ARTIFACT_DIR = path.join(ADMIN_DIR, 'artifacts/phase18a');
const DEV_PORT = 5184;
const PREVIEW_PORT = 4184;
const DEV_URL = `http://127.0.0.1:${DEV_PORT}`;
const PREVIEW_URL = `http://127.0.0.1:${PREVIEW_PORT}`;

async function waitForHttp(url, timeoutMs = 15000) {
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

function startServer(args) {
  return spawn('npx', args, {
    cwd: ADMIN_DIR,
    stdio: 'ignore',
    detached: false,
  });
}

async function main() {
  await fs.mkdir(ARTIFACT_DIR, { recursive: true });

  const devProc = startServer([
    'vite',
    '--port',
    String(DEV_PORT),
    '--strictPort',
    '--host',
    '127.0.0.1',
  ]);
  const previewProc = startServer([
    'vite',
    'preview',
    '--port',
    String(PREVIEW_PORT),
    '--strictPort',
    '--host',
    '127.0.0.1',
  ]);

  let browser;
  try {
    await Promise.all([waitForHttp(DEV_URL), waitForHttp(PREVIEW_URL)]);

    browser = await chromium.launch();
    const pageErrors = [];
    const consoleErrors = [];

    // 1. Verify PRODUCTION build fails closed on unauthenticated `/`
    const prodCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const prodPage = await prodCtx.newPage();
    await prodPage.route('**/api/v1/auth/session', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { customer: null }, requestId: 'prod-check' }),
      }),
    );
    await prodPage.goto(`${PREVIEW_URL}/catalog/products`, { waitUntil: 'networkidle' });
    const prodRedirectUrl = new URL(prodPage.url()).pathname;
    const prodPreviewBypassPresent = await prodPage
      .locator('button:has-text("Enter Development Preview Workspace")')
      .count();
    await prodCtx.close();

    // 2. Full Dev Preview Verification + Visual Captures + Axe + Responsive + Workflow Recording
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      recordVideo: { dir: ARTIFACT_DIR, size: { width: 1280, height: 720 } },
    });
    const page = await ctx.newPage();
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    // Mock phase 14 health probes cleanly
    await page.route('**/api/v1/health', (r) =>
      r.fulfill({ json: { success: true, data: { status: 'healthy' }, requestId: 'e2e' } }),
    );
    await page.route('**/api/v1/ready', (r) =>
      r.fulfill({ json: { success: true, data: { status: 'ready' }, requestId: 'e2e' } }),
    );

    // Visit protected root -> redirects to /login fail-closed initially
    await page.goto(DEV_URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('button:has-text("Log in")');
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '01-login-signin.png') });

    const axeResults = {};
    const scanAxe = async (label) => {
      const res = await new AxeBuilder({ page }).analyze();
      axeResults[label] = res.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.length,
      }));
    };

    await scanAxe('login');

    // Enter Dev Preview Session cleanly & capture Overview
    await page.click('button:has-text("Enter Development Preview Workspace")');
    await page.waitForSelector('h1:has-text("AYRA Catalogue & Operations Overview")');
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '02-overview.png') });
    await scanAxe('overview');

    // Navigate to Products & test search/empty/listing
    await page.click('nav a[href="/catalog/products"]');
    await page.waitForSelector('h1:has-text("Product Management")');
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '03-products-listing.png') });
    await scanAxe('products');

    await page.fill('input[aria-label="Search products"]', 'zzz-missing-sku');
    await page.waitForSelector('text=No products match these filters');
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '04-products-empty.png') });
    await page.click('button:has-text("Clear Filters")');
    await page.waitForSelector('text=Aurelia Solitaire Ring');

    // Open Product Editor (existing) -> switch tabs -> New Draft validation workflow
    await page.click('a[href="/catalog/products/demo-ring-04"]');
    await page.waitForSelector('h1:has-text("Lia Contoured Band")');
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '05-product-editor.png') });

    await page.click('a[href="/catalog/products/new"]');
    await page.waitForSelector('h1:has-text("New Jewellery Piece")');
    await page.click('button:has-text("Save Draft")');
    await page.waitForSelector('text=Validation failed');
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '06-product-editor-validation.png') });
    await scanAxe('editor_validation');

    // Complete product creation preview flow for recording
    await page.fill('#ed-name', 'Sora Sculpted Cuff');
    await page.click('button:has-text("Auto-fill")');
    await page.fill('#ed-description', 'Sculpted smooth satin cuff bracelet in warm gold tone.');
    await page.click('button:has-text("Save Draft")');
    await page.waitForSelector('text=Preview Action');

    // Variants Matrix (client-side nav preserves in-memory preview session cleanly)
    await page.click('nav a[href="/catalog/products"]');
    await page.waitForSelector('h1:has-text("Product Management")');
    await page.click('a[href="/catalog/products/demo-ring-01/variants"]');
    await page.waitForSelector('h1:has-text("Variants")');
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '07-variants-matrix.png') });

    // Inventory
    await page.click('nav a[href="/catalog/inventory"]');
    await page.waitForSelector('h1:has-text("Inventory & Stock Ledger")');
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '08-inventory.png') });
    await scanAxe('inventory');

    // Categories
    await page.click('nav a[href="/catalog/categories"]');
    await page.waitForSelector('h1:has-text("Categories & Subcategories")');
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '09-categories.png') });

    // Collections
    await page.click('nav a[href="/catalog/collections"]');
    await page.waitForSelector('h1:has-text("Collections")');
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '10-collections.png') });

    // Media Library
    await page.click('nav a[href="/media"]');
    await page.waitForSelector('h1:has-text("Media Library")');
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '11-media-library.png') });

    // Responsive horizontal overflow checks across 320, 390, 768, 1024, 1280, 1440, 1920
    await page.click('nav a[href="/catalog/products"]');
    await page.waitForSelector('h1:has-text("Product Management")');
    const responsiveChecks = {};
    for (const width of [320, 390, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(80);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      responsiveChecks[`width_${width}`] = overflow;

      if (width === 768) {
        await page.click('button[aria-label="Open navigation menu"]');
        await page.waitForSelector('aside[aria-label="Admin primary navigation"]');
        await page.waitForTimeout(220);
        await page.screenshot({ path: path.join(ARTIFACT_DIR, '12-tablet-navigation-768.png') });
        await page.keyboard.press('Escape');
      }
    }

    // Check keyboard navigation across shell links
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.keyboard.press('Tab');
    const focusedTag = await page.evaluate(() => document.activeElement?.tagName || '');

    const video = page.video();
    await ctx.close();
    const recordedVideoPath = video ? await video.path() : null;
    if (recordedVideoPath) {
      const finalVideo = path.join(ARTIFACT_DIR, 'phase18a-product-creation-workflow.webm');
      await fs.rename(recordedVideoPath, finalVideo);
    }

    console.log(
      JSON.stringify(
        {
          prodRedirectUrl,
          prodPreviewBypassPresent,
          pageErrors,
          consoleErrors,
          responsiveChecks,
          focusedTag,
          axeResults,
        },
        null,
        2,
      ),
    );
  } finally {
    if (browser) await browser.close();
    devProc.kill('SIGTERM');
    previewProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
