import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CinematicHero } from '../components/homepage';
import { OpeningExperience, OPENING_SEEN_KEY } from '../components/intro';
import { decideOpening } from '../components/intro/openingDecision.js';
import {
  buildOpeningTimeline,
  CLIP_COLLAPSED,
  SLOT_DUE_EVENT,
  stagesFor,
} from '../components/intro/useOpeningTimeline.js';
import { REDUCED_MOTION_QUERY } from '../components/motion/motionContext.js';
import { openingExperience, openingImages, OPENING_TIMING } from '../config/openingExperience.js';
import { heroCampaigns } from '../config/heroCampaign.js';
import { INTRO_SEEN_KEY } from '../hooks/useHeroEntrance.js';

import { setMediaQuery } from './browserMocks.js';

function renderOpening({ force = true, onTop = null, strict = false } = {}) {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: (
          <OpeningExperience force={force} timeScale={1}>
            {onTop}
            <CinematicHero slides={heroCampaigns} />
          </OpeningExperience>
        ),
      },
    ],
    { initialEntries: ['/'] },
  );
  return render(<RouterProvider router={router} />, { reactStrictMode: strict });
}

/** Renders and waits for the lazily loaded overlay chunk. */
async function renderPlaying(options) {
  const utils = renderOpening(options);
  await screen.findByTestId('opening-experience');
  return utils;
}

const overlay = () => screen.queryByTestId('opening-experience');
const heroHeld = () => screen.getByTestId('cinematic-hero').dataset.held;

beforeEach(() => {
  window.sessionStorage.clear();
});

describe('opening configuration', () => {
  it('defines seven ordered slots; slot 07 falls back to a Warm Ivory surface, never a photograph', () => {
    expect(openingImages.map((slot) => slot.id)).toEqual([
      'intro-01',
      'intro-02',
      'intro-03',
      'intro-04',
      'intro-05',
      'intro-06',
      'intro-07',
    ]);
    for (const slot of openingImages.slice(0, 6)) expect(slot.fallback.desktop).toBeTruthy();
    const last = openingImages[6];
    expect(last.fallback).toBeNull(); // no dark photograph behind the black wordmark
    expect(last.surface).toBe('ivory');
    for (const slot of openingImages) {
      expect(slot.focal.desktop).toMatch(/%/);
      expect(slot.focal.mobile).toMatch(/%/);
      expect(slot.temporary).toBe(!slot.supplied);
    }
    expect(openingExperience.wordmark).toBe('AYRISH JEWELS');
    expect(openingExperience.descriptor).toBe('');
  });

  it('defaults to the cinematic preset and keeps the reference preset for comparison', () => {
    expect(OPENING_TIMING.preset).toBe('cinematic');
    expect(Object.keys(OPENING_TIMING.presets).sort()).toEqual(['cinematic', 'reference']);
  });
});

/** Builds the timeline for a preset on detached elements and indexes its tweens by role. */
function buildFor(preset) {
  const el = () => document.createElement('div');
  const parts = {
    digits: [el(), el(), el()],
    bar: el(),
    readout: el(),
    preloader: el(),
    images: Array.from({ length: 7 }, el),
    stage: el(),
    chars: Array.from({ length: 5 }, el),
    overlay: el(),
    header: el(),
  };
  const tl = buildOpeningTimeline({ ...parts, stages: stagesFor(preset) });
  // Real tweens only (not the zero-length will-change / display sets).
  const tweens = tl.getChildren(false, true, false).filter((tween) => tween.duration() > 0);
  const on = (target) =>
    tweens
      .filter((tween) => tween.targets().includes(target))
      .map((tween) => ({
        at: +tween.startTime().toFixed(3),
        duration: tween.duration(),
        each: tween.vars.duration,
        ease: tween.vars.ease,
        stagger: tween.vars.stagger,
        props: Object.keys(tween.vars).filter((key) =>
          [
            'y',
            'x',
            'scaleX',
            'opacity',
            'clipPath',
            'scale',
            'yPercent',
            'xPercent',
            'autoAlpha',
          ].includes(key),
        ),
      }));
  return { tl, parts, on };
}

describe('reference preset', () => {
  it('reproduces script.js: timings, easings, staggers and order', () => {
    const { tl, parts, on } = buildFor('reference');
    const [hundreds, tens, units] = parts.digits;
    expect(on(units)).toMatchObject([{ at: 1, duration: 5, ease: 'power2.inOut' }]);
    expect(on(tens)).toMatchObject([{ at: 1, duration: 6, ease: 'power2.inOut' }]);
    expect(on(hundreds)).toMatchObject([{ at: 5, duration: 2, ease: 'power2.inOut' }]);
    expect(on(parts.bar)).toMatchObject([
      { at: 7, duration: 2, ease: 'power4.inOut', props: ['scaleX'] },
      { at: 8.5, duration: 2, ease: 'power3.out', props: ['scaleX'] },
      { at: 8.5, duration: 2, ease: 'power3.out', props: ['opacity'] },
    ]);
    const [reveal] = on(parts.images[0]);
    expect([reveal.at, reveal.each, reveal.stagger.each, reveal.ease]).toEqual([
      9,
      1,
      0.25,
      'power4.inOut',
    ]);
    expect(parts.images[0].style.clipPath).toBe(CLIP_COLLAPSED);
    expect(on(parts.stage)).toMatchObject([{ at: 9, duration: 3, ease: 'power3.inOut' }]);
    expect(on(parts.chars[0])).toMatchObject([
      { at: 11, each: 1, stagger: 0.1, ease: 'power3.out' },
    ]);
    expect(tl.labels.handover).toBe(12.6);
    tl.kill();
  });
});

describe('cinematic preset (default)', () => {
  it('paces each stage individually within the motion brief, at 1x (no global timeScale)', () => {
    const { tl, parts, on } = buildFor('cinematic');
    const [hundreds, tens, units] = parts.digits;
    const end = ({ at, duration }) => at + duration;

    // A — counter ≈4–4.5s, same ease as the reference, hundreds and tens land together.
    const counter = [on(units)[0], on(tens)[0], on(hundreds)[0]];
    const counterEnd = Math.max(...counter.map(end));
    expect(counterEnd - Math.min(...counter.map((t) => t.at))).toBeGreaterThanOrEqual(3.9);
    expect(counterEnd - Math.min(...counter.map((t) => t.at))).toBeLessThanOrEqual(4.5);
    expect(counter.every((t) => t.ease === 'power2.inOut')).toBe(true);
    expect(end(on(hundreds)[0])).toBeCloseTo(end(on(tens)[0]));

    // B — bar: transform/opacity only, starts after a beat at 100%, each step eased in and out.
    const bar = on(parts.bar);
    expect(bar.flatMap((t) => t.props)).toEqual(['scaleX', 'scaleX', 'opacity']);
    expect(bar[0].at - counterEnd).toBeGreaterThanOrEqual(0.2);
    expect(bar[1].at).toBeCloseTo(end(bar[0])); // no overlap: the speed never jumps
    expect(bar[0].ease).toMatch(/inOut/);
    expect(bar[1].ease).toMatch(/inOut/);
    expect(on(parts.readout).map((t) => [t.at, t.duration, t.ease])).toEqual(
      bar.slice(0, 2).map((t) => [t.at, t.duration, t.ease]),
    );

    // C — seven photographs: 0.95–1.2s each, 0.30–0.35s apart, ≈3–3.5s in all, power4.inOut,
    // overlapping the bar's final movement.
    const [reveal] = on(parts.images[0]);
    expect(reveal.ease).toBe('power4.inOut');
    expect(reveal.each).toBeGreaterThanOrEqual(0.95);
    expect(reveal.each).toBeLessThanOrEqual(1.2);
    expect(reveal.stagger.each).toBeGreaterThanOrEqual(0.3);
    expect(reveal.stagger.each).toBeLessThanOrEqual(0.35);
    expect(reveal.duration).toBeGreaterThanOrEqual(3);
    expect(reveal.duration).toBeLessThanOrEqual(3.5);
    expect(reveal.at).toBeLessThan(end(bar[1]));

    // D — zoom ≈4s, power3.inOut, under the photographic sequence.
    const [zoom] = on(parts.stage);
    expect(zoom).toMatchObject({ at: reveal.at, ease: 'power3.inOut' });
    expect(zoom.duration).toBeCloseTo(4);

    // E — black wordmark: 1–1.2s per character, 0.12–0.15s stagger, power3.out, directly on
    // the photograph (no glow); then a 0.6–0.8s settled hold.
    const [rise] = on(parts.chars[0]);
    expect(rise.ease).toBe('power3.out');
    expect(rise.each).toBeGreaterThanOrEqual(1);
    expect(rise.each).toBeLessThanOrEqual(1.2);
    expect(rise.stagger).toBeGreaterThanOrEqual(0.12);
    expect(rise.stagger).toBeLessThanOrEqual(0.15);
    expect(tl.labels.brandReveal).toBe(rise.at);
    expect(tl.labels.brandHold).toBeCloseTo(end(rise));
    const hold = tl.labels.frameExit - tl.labels.brandHold;
    expect(hold).toBeGreaterThanOrEqual(0.6);
    expect(hold).toBeLessThanOrEqual(0.8);

    // F — the whole frame slides fully left (xPercent 0 → -100) over 1.5–1.8s, power3.inOut,
    // only after the wordmark has settled; the header lands by the time the frame is gone.
    const [exit] = on(parts.overlay);
    expect(exit).toMatchObject({
      at: tl.labels.frameExit,
      ease: 'power3.inOut',
      props: ['xPercent'],
    });
    expect(exit.duration).toBeGreaterThanOrEqual(1.5);
    expect(exit.duration).toBeLessThanOrEqual(1.8);
    expect(tl.labels.handover).toBe(tl.labels.frameExit);
    const [headerIn] = on(parts.header);
    expect(headerIn.at).toBeGreaterThan(exit.at);
    expect(end(headerIn)).toBeLessThanOrEqual(end(exit) + 1e-6);

    // Labels in order; the hero film starts just before the frame is gone, the copy the moment
    // it has, and the overlay is removed (complete) only after the exit.
    const order = [
      'brandReveal',
      'brandHold',
      'frameExit',
      'heroReveal',
      'heroContent',
      'complete',
    ];
    const at = order.map((label) => tl.labels[label]);
    expect(at.every((t) => typeof t === 'number')).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(tl.labels.heroContent).toBeCloseTo(end(exit));
    expect(tl.labels.heroReveal).toBeLessThan(tl.labels.heroContent);
    expect(tl.labels.complete).toBeCloseTo(tl.duration());
    expect(tl.labels.complete).toBeGreaterThanOrEqual(end(exit));
    tl.kill();
  });

  it('releases the hero film at heroReveal and its copy at heroContent, once each', () => {
    const el = () => document.createElement('div');
    const calls = [];
    const tl = buildOpeningTimeline({
      digits: [el(), el(), el()],
      bar: el(),
      readout: el(),
      preloader: el(),
      images: Array.from({ length: 7 }, el),
      stage: el(),
      chars: Array.from({ length: 5 }, el),
      overlay: el(),
      header: null,
      onReveal: () => calls.push('reveal'),
      onHandover: () => calls.push('handover'),
      stages: stagesFor('cinematic'),
    });
    tl.time(tl.labels.heroReveal - 0.01, false);
    expect(calls).toEqual([]);
    tl.time(tl.labels.heroReveal + 0.01, false);
    expect(calls).toEqual(['reveal']);
    tl.time(tl.labels.heroContent + 0.01, false);
    expect(calls).toEqual(['reveal', 'handover']);
    tl.progress(1, false);
    expect(calls).toEqual(['reveal', 'handover']);
    tl.kill();
  });

  it('announces each slot at the start of its reveal, while it is still masked', () => {
    const { tl, parts } = buildFor('cinematic');
    const { at, stagger } = stagesFor('cinematic').images;
    const due = [];
    parts.images.forEach((image, index) =>
      image.addEventListener(SLOT_DUE_EVENT, () => due.push([index, +tl.time().toFixed(2)])),
    );
    // Seek in small steps so each stagger starts on its own frame.
    for (let t = 0; t <= at + stagger * 6 + 0.05; t += 0.01) tl.time(t, false);
    expect(due.map(([index]) => index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    due.forEach(([index, time]) => {
      expect(time).toBeGreaterThanOrEqual(+(at + index * stagger).toFixed(2));
      expect(time).toBeLessThan(at + index * stagger + 0.03);
    });
    tl.kill();
  });

  it('stops painting a photograph once the next one fully covers it', () => {
    const { tl, parts } = buildFor('cinematic');
    tl.progress(1);
    expect(parts.images.map((image) => image.style.visibility)).toEqual([
      ...Array(6).fill('hidden'),
      '',
    ]);
    expect(parts.stage.style.willChange).toBe('auto');
    tl.kill();
  });
});

describe('opening decision', () => {
  it('plays only on an eligible first homepage load with motion allowed', () => {
    expect(decideOpening({ reduced: false })).toMatchObject({ eligible: false, play: false });
    expect(decideOpening({ reduced: false, force: true })).toMatchObject({
      eligible: true,
      play: true,
      preset: 'cinematic',
    });
    expect(decideOpening({ reduced: true, force: true })).toMatchObject({ play: false });
  });

  it('never replays once seen in this session', () => {
    window.sessionStorage.setItem(OPENING_SEEN_KEY, '1');
    expect(decideOpening({ reduced: false }).eligible).toBe(false);
  });
});

describe('opening overlay', () => {
  it('covers the page, holds the hero and hides decorative motion from assistive tech', async () => {
    await renderPlaying();
    const dialog = screen.getByRole('dialog', { name: /Ayrish Jewels/ });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Skip intro' })).toHaveFocus();
    expect(screen.getByTestId('opening-counter')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('opening-wordmark').querySelectorAll('span')).toHaveLength(13);
    expect(screen.queryByTestId('opening-descriptor')).not.toBeInTheDocument();
    expect(document.querySelectorAll('[data-slot]')).toHaveLength(7);
    expect(document.body.style.overflow).toBe('hidden');
    expect(heroHeld()).toBe('true');
    // The opening is the session's introduction: the hero's veil does not repeat it.
    expect(screen.queryByTestId('brand-introduction')).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem(OPENING_SEEN_KEY)).toBe('1');
    expect(window.sessionStorage.getItem(INTRO_SEEN_KEY)).toBe('1');
  });

  it('Skip intro removes the overlay, restores scroll and releases the hero', async () => {
    const user = userEvent.setup();
    await renderPlaying();
    await user.click(screen.getByRole('button', { name: 'Skip intro' }));
    expect(overlay()).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
    expect(heroHeld()).toBe('false');
  });

  it('Escape skips the intro', async () => {
    await renderPlaying();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(overlay()).not.toBeInTheDocument();
    expect(heroHeld()).toBe('false');
  });

  it('returns focus to where it was', async () => {
    const user = userEvent.setup();
    const outside = document.createElement('button');
    document.body.append(outside);
    outside.focus();
    await renderPlaying();
    await user.click(screen.getByRole('button', { name: 'Skip intro' }));
    expect(outside).toHaveFocus();
    outside.remove();
  });

  it('reduced motion bypasses the sequence', () => {
    setMediaQuery(REDUCED_MOTION_QUERY, true);
    renderOpening();
    expect(overlay()).not.toBeInTheDocument();
    expect(screen.queryByTestId('opening-cover')).not.toBeInTheDocument();
    expect(heroHeld()).toBe('false');
  });

  it('a photograph that fails falls back, then to a tonal panel — never a broken image', async () => {
    await renderPlaying();
    const slot = document.querySelector('[data-slot="intro-03"]');
    expect(slot.dataset.source).toBe('temporary');
    fireEvent.error(slot.querySelector('img'));
    expect(slot.dataset.source).toBe('tonal');
    expect(slot.querySelector('img')).toBeNull();
  });

  it('the final photograph falls straight to a plain Warm Ivory surface when it fails', async () => {
    await renderPlaying();
    const slot = document.querySelector('[data-slot="intro-07"]');
    expect(slot.dataset.source).toBe('supplied');
    fireEvent.error(slot.querySelector('img'));
    expect(slot.dataset.source).toBe('tonal');
    expect(slot.dataset.surface).toBe('ivory');
    expect(slot.querySelector('img')).toBeNull();
  });

  it('a photograph still missing when its reveal begins yields to its surface and stays', async () => {
    await renderPlaying();
    const late = document.querySelector('[data-slot="intro-06"]');
    const ready = document.querySelector('[data-slot="intro-05"]');
    // jsdom never loads images: mark intro-05 as arrived, leave intro-06 pending.
    const img = ready.querySelector('img');
    Object.defineProperty(img, 'complete', { value: true });
    Object.defineProperty(img, 'naturalWidth', { value: 1200 });
    act(() => {
      ready.dispatchEvent(new Event(SLOT_DUE_EVENT));
      late.dispatchEvent(new Event(SLOT_DUE_EVENT));
    });
    expect(ready.dataset.source).toBe('temporary');
    expect(ready.querySelector('img')).not.toBeNull();
    expect(late.dataset.source).toBe('tonal');
    expect(late.querySelector('img')).toBeNull();
  });

  it('a fail-safe always reveals the site', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await renderPlaying();
      act(() => {
        vi.advanceTimersByTime(30_000);
      });
      expect(overlay()).not.toBeInTheDocument();
      expect(document.body.style.overflow).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('is Strict Mode safe and leaves nothing behind on unmount', async () => {
    const header = document.createElement('header');
    header.dataset.testid = 'site-header';
    document.body.append(header);
    const { unmount } = await renderPlaying({ strict: true });
    expect(screen.getAllByTestId('opening-experience')).toHaveLength(1);
    expect(header.style.transform).not.toBe('');
    unmount();
    expect(document.querySelector('[data-testid="opening-experience"]')).toBeNull();
    expect(header.style.transform).toBe('');
    expect(document.body.style.overflow).toBe('');
    header.remove();
  });
});
