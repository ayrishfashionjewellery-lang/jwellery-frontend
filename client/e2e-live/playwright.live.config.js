import { createServer } from 'node:net';
import process from 'node:process';

import { defineConfig, devices } from '@playwright/test';

/**
 * Phase 19A LIVE backend integration tests (not mocked). Separate from the UI regression suite:
 * own ports, own disposable MongoDB, own build and output directory. Paths are relative to this file. Run from frontend/client:
 *   npx playwright test -c e2e-live/playwright.live.config.js
 */
/**
 * Every run gets its own free ports (client, API, control, MongoDB), so concurrent agents running
 * this suite never collide. They are chosen once in the runner and passed down through the
 * environment, which workers and the web servers inherit (so the config resolves identically there).
 */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}
for (const name of ['CLIENT', 'API', 'CONTROL', 'MONGO']) {
  const key = `AYRA_LIVE_${name}_PORT`;
  if (!process.env[key]) process.env[key] = String(await freePort());
}
const PORT = {
  client: process.env.AYRA_LIVE_CLIENT_PORT,
  api: process.env.AYRA_LIVE_API_PORT,
  control: process.env.AYRA_LIVE_CONTROL_PORT,
};
const CLIENT = `http://localhost:${PORT.client}`;
// Under `dist/` so git, ESLint and Prettier ignore it; one folder per run, removed by teardown.
const DIST = `e2e-live/dist/run-${PORT.client}`;
process.env.AYRA_LIVE_DIST = DIST;
const PHOTOGRAPHY = process.env.AYRA_PHASE22B_PHOTOGRAPHY === '1';
const CAPTURE = process.env.PHASE19A_CAPTURE === '1';
// PHASE19C_CAPTURE=1: Phase 19C commerce screenshots, recordings and local timings.
const CAPTURE_19C = process.env.PHASE19C_CAPTURE === '1';
const OUTPUT =
  process.env.PHASE19A_LIVE_OUTPUT ??
  (CAPTURE_19C
    ? '../../artifacts/phase19c/recordings'
    : CAPTURE
      ? '../../artifacts/phase19a/recordings'
      : '../../artifacts/phase19a/live-results');

export default defineConfig({
  testDir: '.',
  globalTeardown: './teardown.js',
  // PHASE19A_CAPTURE=1 records the review screenshots/videos instead of running the assertions.
  testIgnore: PHOTOGRAPHY ? [] : ['photography.live.spec.js'],
  testMatch: PHOTOGRAPHY
    ? 'photography.live.spec.js'
    : CAPTURE_19C
      ? 'capture19c.spec.js'
      : CAPTURE
        ? 'capture.spec.js'
        : '*.live.spec.js',
  outputDir: OUTPUT,
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  timeout: 60_000,
  use: {
    baseURL: CLIENT,
    trace: 'off',
    screenshot: 'off',
    video: CAPTURE || CAPTURE_19C ? 'on' : 'off',
  },
  projects: [
    {
      name: 'live-desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'live-mobile',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        hasTouch: true,
      },
    },
  ],
  webServer: [
    {
      command: 'node harness.mjs',
      url: `http://127.0.0.1:${PORT.control}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    },
    {
      // --bypass-lock: Vite 8 allows one preview per project; other agents may hold that lock.
      // This run uses its own output folder and port, so it never touches their process.
      command: `npx vite build --bypass-lock --outDir ${DIST} --emptyOutDir --logLevel warn && npx vite preview --bypass-lock --outDir ${DIST} --port ${PORT.client} --strictPort`,
      url: CLIENT,
      reuseExistingServer: false,
      timeout: 120_000,
      cwd: '..',
      env: { API_PROXY_TARGET: `http://127.0.0.1:${PORT.api}` },
    },
  ],
});
