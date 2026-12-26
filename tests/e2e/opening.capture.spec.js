/**
 * Opening experience review recordings and key frames (not assertions). Runs only with CAPTURE=1:
 *   CAPTURE=1 PW_REUSE_SERVERS=1 npx playwright test opening.capture --project=desktop-1440
 * Output: artifacts/opening/ (git-ignored).
 *
 * Recordings are true 60fps: Chrome DevTools screencast frames (captured as Chrome presents
 * them) resampled onto a 60fps grid and encoded to VP9 WebM with Playwright's bundled ffmpeg.
 * The supplied reference folder is served from disk with its CDN GSAP answered by the locally
 * installed gsap@3.14.1 — no external request. Recordings use the installed Google Chrome
 * (headless, temporary profile) because Playwright's bundled Chromium cannot decode H.264.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { test } from './fixtures.js';

const OUT = 'artifacts/opening';
const REFERENCE_DIR = process.env.OPENING_REFERENCE_DIR || '/Users/venkatesh/Downloads/files';
const GSAP = fileURLToPath(new URL('../../node_modules/gsap/dist/gsap.min.js', import.meta.url));
const CDN_GSAP = 'https://cdn.jsdelivr.net/npm/gsap@3.14.1/dist/gsap.min.js';
const FFMPEG =
  process.env.PW_FFMPEG ||
  path.join(os.homedir(), 'Library/Caches/ms-playwright/ffmpeg-1013/ffmpeg-mac');
const BASE = 'http://localhost:5173';
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };
/** Reference-timing key frames: counter, bar, reveal, expansion, wordmark, settled. */
const REFERENCE_FRAMES = [0.5, 3, 6, 7.5, 8.8, 9.6, 10.4, 11.2, 11.8, 12.4];
/** Cinematic-preset key frames, one or more per stage (config/openingExperience.js). */
const CINEMATIC_FRAMES = [
  0.6, 1.8, 3.0, 4.3, 4.9, 5.6, 6.2, 6.6, 7.0, 7.4, 7.8, 8.2, 8.6, 9.0, 9.3, 9.6, 9.8, 10.0, 10.2,
  10.5, 10.8, 11.1, 11.6, 12.2, 12.5,
];

test.skip(process.env.CAPTURE !== '1', 'Set CAPTURE=1 to capture the opening recordings.');
test.describe.configure({ mode: 'serial' });
test.beforeEach(({ page }, info) => {
  void page;
  test.skip(info.project.name !== 'desktop-1440', 'Captures run once, in the desktop project.');
  test.setTimeout(240_000);
});

async function serveReference(context) {
  await context.route(CDN_GSAP, (route) =>
    route.fulfill({ path: GSAP, contentType: 'text/javascript' }),
  );
  await context.route('http://reference.test/**', (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const file = path.join(REFERENCE_DIR, pathname === '/' ? 'index.html' : pathname);
    return existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ status: 404 });
  });
}

async function launchChrome() {
  return chromium.launch({ channel: 'chrome', headless: true });
}

function contextOptions(viewport, { mobile = false, reducedMotion } = {}) {
  return {
    viewport,
    reducedMotion,
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
  };
}

/** Width×height from a JPEG's SOF marker (to drop stray frames of another size). */
function jpegSize(buffer) {
  let offset = 2;
  while (offset < buffer.length) {
    const marker = buffer[offset + 1];
    const length = buffer.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xc3) {
      return `${buffer.readUInt16BE(offset + 7)}x${buffer.readUInt16BE(offset + 5)}`;
    }
    offset += 2 + length;
  }
  return '';
}

/** 60fps recording: screencast frames → latest-frame resampling at 1/60s → VP9 WebM. */
async function record(browser, name, viewport, run, options = {}) {
  const context = await browser.newContext(contextOptions(viewport, options));
  await serveReference(context);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    frames.push({ t: metadata.timestamp, data: Buffer.from(data, 'base64') });
    await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  const scale = options.mobile ? 2 : 1;
  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 90,
    everyNthFrame: 1,
    maxWidth: viewport.width * scale,
    maxHeight: viewport.height * scale,
  });
  await run(page);
  await cdp.send('Page.stopScreencast');
  await context.close();

  // The first screencast frame can be a stray of the previous page's size: keep the page's size.
  const size = jpegSize(frames.at(-1).data);
  frames.splice(0, frames.length, ...frames.filter((frame) => jpegSize(frame.data) === size));
  const first = frames[0].t;
  const slots = Math.floor((frames.at(-1).t - first) * 60);
  const ffmpeg = spawn(
    FFMPEG,
    // prettier-ignore
    ['-loglevel', 'error', '-f', 'image2pipe', '-framerate', '60', '-c:v', 'mjpeg', '-i', 'pipe:0',
      '-c:v', 'libvpx-vp9', '-b:v', '8M', '-deadline', 'realtime', '-cpu-used', '8',
      '-pix_fmt', 'yuv420p', '-y', `${OUT}/${name}.webm`],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  );
  let index = 0;
  for (let slot = 0; slot <= slots; slot += 1) {
    const t = first + slot / 60;
    while (index + 1 < frames.length && frames[index + 1].t <= t) index += 1;
    if (!ffmpeg.stdin.write(frames[index].data)) {
      await new Promise((resolve) => ffmpeg.stdin.once('drain', resolve));
    }
  }
  ffmpeg.stdin.end();
  await new Promise((resolve) => ffmpeg.on('close', resolve));
}

/** Deterministic stills: a paused fake clock drives requestAnimationFrame and GSAP exactly. */
async function keyFrames(browser, url, prefix, viewport, times, options = {}) {
  const context = await browser.newContext(contextOptions(viewport, options));
  await serveReference(context);
  const page = await context.newPage();
  // Paused: time moves ONLY through runFor (an installed clock otherwise keeps flowing in real
  // time, and every screenshot would silently advance the animation).
  await page.clock.install({ time: new Date('2026-12-10T09:59:59') });
  await page.clock.pauseAt(new Date('2026-12-10T10:00:00'));
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  // Integrated: align t=0 with the timeline start (its bounded decode gate waits on the fake
  // clock; in real time it costs ~60–70ms). DEV builds expose the timeline for this.
  if (!url.startsWith('http://reference.test')) {
    for (let i = 0; i < 40; i += 1) {
      if (await page.evaluate(() => (window.__openingTimeline?.time() ?? 0) > 0)) break;
      await page.clock.runFor(50);
    }
  }
  let elapsed = 0;
  for (const seconds of times) {
    const target = Math.round(seconds * 1000);
    await page.clock.runFor(target - elapsed);
    elapsed = target;
    await page.screenshot({
      path: `${OUT}/frames/${prefix}-${seconds.toFixed(1).padStart(4, '0')}s.png`,
    });
  }
  await context.close();
}

test('1 · original reference at its own speed (desktop, mobile)', async () => {
  const chrome = await launchChrome();
  await record(chrome, '01-reference-original-desktop', DESKTOP, async (page) => {
    await page.goto('http://reference.test/');
    await page.waitForTimeout(14_500);
  });
  await record(
    chrome,
    '01-reference-original-mobile',
    MOBILE,
    async (page) => {
      await page.goto('http://reference.test/');
      await page.waitForTimeout(14_500);
    },
    { mobile: true },
  );
  await chrome.close();
});

test('2 · cinematic preset (default) through the hero handover (desktop, mobile)', async () => {
  const chrome = await launchChrome();
  await record(chrome, '02-cinematic-desktop', DESKTOP, async (page) => {
    await page.goto(`${BASE}/`);
    await page.waitForTimeout(14_000);
  });
  await record(
    chrome,
    '03-cinematic-mobile',
    MOBILE,
    async (page) => {
      await page.goto(`${BASE}/`);
      await page.waitForTimeout(14_000);
    },
    { mobile: true },
  );
  await chrome.close();
});

test('4 · integrated reference timing (desktop, mobile)', async () => {
  const chrome = await launchChrome();
  await record(chrome, '04-integrated-reference-timing-desktop', DESKTOP, async (page) => {
    await page.goto(`${BASE}/?intro=reference`);
    await page.waitForTimeout(16_500);
  });
  await record(
    chrome,
    '05-integrated-reference-timing-mobile',
    MOBILE,
    async (page) => {
      await page.goto(`${BASE}/?intro=reference`);
      await page.waitForTimeout(16_500);
    },
    { mobile: true },
  );
  await chrome.close();
});

test('6 · Skip intro', async () => {
  const chrome = await launchChrome();
  await record(chrome, '06-skip-intro', DESKTOP, async (page) => {
    await page.goto(`${BASE}/`);
    await page.waitForTimeout(3_000);
    await page.screenshot({ path: `${OUT}/06-skip-before.png` });
    await page.getByRole('button', { name: 'Skip intro' }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/06-skip-after.png` });
    await page.waitForTimeout(3_000);
  });
  await chrome.close();
});

test('7 · reduced motion (finished logo only)', async () => {
  const chrome = await launchChrome();
  await record(
    chrome,
    '07-reduced-motion',
    DESKTOP,
    async (page) => {
      await page.goto(`${BASE}/`);
      await page.waitForTimeout(2_500);
    },
    { reducedMotion: 'reduce' },
  );
  await chrome.close();
});

test('8 · key frames: reference vs integrated, and the cinematic preset', async ({ browser }) => {
  await mkdir(`${OUT}/frames`, { recursive: true });
  const ref = `${BASE}/?intro=reference&hero-media=none`;
  await keyFrames(browser, 'http://reference.test/', 'reference', DESKTOP, REFERENCE_FRAMES);
  await keyFrames(browser, ref, 'integrated', DESKTOP, REFERENCE_FRAMES);
  await keyFrames(browser, ref, 'mobile', MOBILE, REFERENCE_FRAMES);
  const cinematic = `${BASE}/?intro=replay&hero-media=none`;
  await keyFrames(browser, cinematic, 'cinematic-desktop', DESKTOP, CINEMATIC_FRAMES);
  await keyFrames(browser, cinematic, 'cinematic-mobile', MOBILE, CINEMATIC_FRAMES, {
    mobile: true,
  });
});
