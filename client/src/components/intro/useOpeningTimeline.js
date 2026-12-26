import { gsap } from 'gsap';
import { useCallback, useLayoutEffect, useRef } from 'react';

import { logoBlossom } from '../../config/logoBlossom.js';
import { OPENING_TIMING } from '../../config/openingExperience.js';
import { buildLogoBlossomTimeline } from '../LogoBlossom/index.js';

/** Clip-paths from the reference: collapsed on the right edge → revealed leftwards. */
export const CLIP_COLLAPSED = 'polygon(100% 0%, 100% 0%, 100% 100%, 100% 100%)';
/** Fired on a slot's wrapper the moment its reveal begins (it is still fully masked). */
export const SLOT_DUE_EVENT = 'opening:slot-due';

export const CLIP_REVEALED = 'polygon(100% 0%, 0% 0%, 0% 100%, 100% 100%)';
/** Distance a digit column rolls: (rows − 1) × rendered row height, measured, never hardcoded. */
function rollDistance(column) {
  const rows = column.querySelectorAll('[data-num]');
  if (!rows.length) return 0;
  return -(rows.length - 1) * rows[0].clientHeight;
}

/** The stage specification for a preset (config/openingExperience.js). */
export function stagesFor(preset) {
  return OPENING_TIMING.presets[preset] ?? OPENING_TIMING.presets[OPENING_TIMING.preset];
}

/**
 * The reference choreography (script.js) as ONE timeline, positioned by a stage spec. Targets
 * are element refs only — no global selectors.
 *   A  rolling counter: units, tens, hundreds columns roll to "100%"
 *   B  progress bar → 30%, → 100% while fading; the preloader is then hidden
 *   C  seven photographs reveal right → left (clip-path), staggered
 *   D  the composition scales 1 → 1.3 (the overlay only)
 *   E  brandReveal → brandHold: on a clean ivory canvas (slot 07) a closed lotus bud blossoms
 *      into the official logo (components/LogoBlossom, its own timeline nested here); it then holds
 *   F  frameExit → heroReveal → heroContent → complete: the whole final frame slides off to
 *      the left (cinematic preset; the reference preset dissolves), uncovering the real hero
 *      already in place beneath it; the hero film starts as the last sliver leaves, its copy
 *      entrance as soon as the frame is gone, and the REAL header enters from above meanwhile.
 * Every step is positioned on this one timeline (no timers), so nothing can drift.
 * Rendering: transform/opacity everywhere except the reference's clip-path reveal and bar width;
 * `will-change` only on the layers that move, while they move; a photograph fully covered by the
 * next one stops being painted.
 */
export function buildOpeningTimeline({
  digits,
  bar,
  readout,
  preloader,
  images,
  stage,
  logo,
  overlay,
  header,
  onReveal,
  onHandover,
  stages = stagesFor('reference'),
}) {
  const { counter, bar: barSpec, images: reveal, zoom, blossom, handover } = stages;
  const [hundreds, tens, units] = digits;
  gsap.set(images, { clipPath: CLIP_COLLAPSED });

  const roll = (column, { at, duration }) =>
    tl.to(column, { y: () => rollDistance(column), duration, ease: counter.ease }, at);
  const tl = gsap.timeline({ paused: true });
  const rollEnd = Math.max(
    ...[counter.units, counter.tens, counter.hundreds].map(({ at, duration }) => at + duration),
  );
  tl.set(digits, { willChange: 'transform' }, 0).set(digits, { willChange: 'auto' }, rollEnd);
  roll(units, counter.units);
  roll(tens, counter.tens);
  roll(hundreds, counter.hundreds);

  // The reference grows the bar's width in a flex row, pushing the readout ("Welcome 100%") off
  // the left edge. Same picture, compositor-only: the full-width bar scales from the right edge
  // and the readout slides left by exactly the bar's grown width, with the same timing and ease.
  const barWidth = () => bar.offsetWidth;
  const grow = { duration: barSpec.grow.duration, ease: barSpec.grow.ease };
  const complete = { duration: barSpec.complete.duration, ease: barSpec.complete.ease };
  tl.set([bar, readout].filter(Boolean), { willChange: 'transform' }, barSpec.grow.at)
    .to(bar, { scaleX: barSpec.grow.scale, ...grow }, barSpec.grow.at)
    .to(bar, { scaleX: 1, ...complete }, barSpec.complete.at);
  if (readout) {
    tl.to(readout, { x: () => -barSpec.grow.scale * barWidth(), ...grow }, barSpec.grow.at).to(
      readout,
      { x: () => -barWidth(), ...complete },
      barSpec.complete.at,
    );
  }
  tl.to(
    bar,
    { opacity: 0, duration: barSpec.fade.duration, ease: barSpec.fade.ease },
    barSpec.fade.at,
  ).set(preloader, { display: 'none' }, barSpec.hidePreloaderAt);

  tl.set(images, { willChange: 'clip-path' }, reveal.at).to(
    images,
    {
      clipPath: CLIP_REVEALED,
      duration: reveal.duration,
      ease: reveal.ease,
      stagger: {
        each: reveal.stagger,
        // The slot's reveal is starting (it is still fully masked): let it switch to its prepared
        // surface now if its photograph has not arrived, rather than reveal an empty frame.
        onStart() {
          this.targets()[0].dispatchEvent?.(new Event(SLOT_DUE_EVENT));
        },
        // Once a photograph fully covers the one beneath, stop painting the hidden one.
        onComplete() {
          const index = images.indexOf(this.targets()[0]);
          if (index > 0) gsap.set(images[index - 1], { visibility: 'hidden' });
          gsap.set(this.targets()[0], { willChange: 'auto' });
        },
      },
    },
    reveal.at,
  );

  tl.set(stage, { willChange: 'transform' }, zoom.at)
    .to(
      stage,
      { scale: zoom.scale, duration: zoom.duration, ease: zoom.ease, force3D: true },
      zoom.at,
    )
    .set(stage, { willChange: 'auto' }, zoom.at + zoom.duration);

  // E — the golden lotus blossoms into the logo once the ivory canvas is clean, then rests.
  // Hidden until then: the logo sits above the photographs.
  const blossoming = buildLogoBlossomTimeline(logo);
  gsap.set(logo.logo, { visibility: 'hidden' });
  tl.addLabel('brandReveal', blossom.at)
    .set(logo.logo, { visibility: 'visible' }, 'brandReveal')
    .add(blossoming, 'brandReveal')
    .addLabel('brandHold', blossom.at + blossoming.duration());

  // F — handover. 'frameExit' is also exposed as 'handover' (the stage both presets share).
  const exitAt = blossom.at + blossom.end;
  const exitEnd = exitAt + handover.exit.duration;
  tl.addLabel('frameExit', exitAt).addLabel('handover', exitAt);
  if (handover.exit.mode === 'slide') {
    // The whole final frame — ivory, logo, skip — leaves to the
    // left as ONE composited layer; the real hero is uncovered beneath it from the right.
    tl.set(overlay, { willChange: 'transform' }, 'frameExit').to(
      overlay,
      { xPercent: -100, duration: handover.exit.duration, ease: handover.exit.ease, force3D: true },
      'frameExit',
    );
  } else {
    tl.to(
      overlay,
      { autoAlpha: 0, duration: handover.exit.duration, ease: handover.exit.ease },
      'frameExit',
    );
  }
  // The hero film starts just before the last sliver of the frame leaves, so the uncovered
  // hero is already alive; its copy entrance begins the moment the frame has fully exited.
  const revealAt = Math.max(exitAt, exitEnd - (handover.heroRevealLead ?? 0));
  tl.addLabel('heroReveal', revealAt)
    .call(() => onReveal?.(), [], 'heroReveal')
    .addLabel('heroContent', exitEnd)
    .call(() => onHandover?.(), [], 'heroContent');
  if (header) {
    tl.fromTo(
      header,
      { yPercent: -100, willChange: 'transform' },
      {
        yPercent: 0,
        duration: handover.header.duration,
        ease: handover.header.ease,
        clearProps: 'transform,willChange',
      },
      exitAt + handover.header.delay,
    );
  }
  // The overlay is removed (timeline onComplete) only once its exit and the header have landed.
  tl.addLabel('complete', Math.max(exitEnd, tl.duration()));
  return tl;
}

/**
 * Reduced motion: no counter, photographs, blossom or slide. The finished logo fades in on the
 * ivory, rests, and the overlay dissolves into the homepage.
 */
export function buildStillTimeline({ logo, overlay, still, onReveal, onHandover }) {
  const out = still.fadeIn + still.hold;
  return gsap
    .timeline({ paused: true })
    .fromTo(logo.logo, { opacity: 0 }, { opacity: 1, duration: still.fadeIn, ease: 'sine.out' }, 0)
    .addLabel('heroReveal', out)
    .call(() => onReveal?.(), [], 'heroReveal')
    .to(overlay, { autoAlpha: 0, duration: still.fadeOut, ease: 'sine.inOut' }, out)
    .call(() => onHandover?.(), [], out + still.fadeOut);
}

/** Longest the opening waits for its photographs to decode before it starts anyway. */
export const DECODE_WAIT_MS = 1200;

/**
 * Resolves when every <img> in `root` is decoded (or failed) and the web fonts are ready (the
 * counter's: no swap mid-roll), or after `ms` at most.
 */
export function whenImagesReady(root, ms = DECODE_WAIT_MS) {
  const images = [...(root?.querySelectorAll('img') ?? [])];
  const decodes = images.map((img) =>
    typeof img.decode === 'function' ? img.decode().catch(() => undefined) : undefined,
  );
  if (document.fonts?.ready) decodes.push(document.fonts.ready.catch(() => undefined));
  let timer = 0;
  const timeout = new Promise((resolve) => {
    timer = window.setTimeout(resolve, ms);
  });
  return Promise.race([Promise.all(decodes), timeout]).finally(() => window.clearTimeout(timer));
}

/**
 * Runs the opening timeline inside a gsap.context scoped to the overlay, so React Strict Mode's
 * mount → unmount → mount builds it once more from scratch (the first is reverted), and unmount
 * reverts every tween, including the one on the real header. `finish` is idempotent; a fail-safe
 * timer and a try/catch guarantee the overlay never traps the visitor. Playback starts once the
 * photographs are decoded, or after DECODE_WAIT_MS at most.
 */
export function useOpeningTimeline({
  refs,
  preset,
  still = false,
  timeScale: timeScaleOverride,
  getHeader,
  onReveal,
  onHandover,
  onComplete,
}) {
  const timelineRef = useRef(null);
  const doneRef = useRef(false);
  const callbacks = useRef({ onReveal, onHandover, onComplete });
  useLayoutEffect(() => {
    callbacks.current = { onReveal, onHandover, onComplete };
  });

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    timelineRef.current?.kill();
    callbacks.current.onReveal?.();
    callbacks.current.onHandover?.();
    callbacks.current.onComplete?.();
  }, []);

  useLayoutEffect(() => {
    doneRef.current = false;
    let ctx = null;
    let failSafe = 0;
    try {
      const root = refs.root.current;
      ctx = gsap.context(() => {
        const shared = {
          logo: refs.logo.current,
          overlay: root,
          onReveal: () => callbacks.current.onReveal?.(),
          onHandover: () => callbacks.current.onHandover?.(),
        };
        const full = () => ({
          ...shared,
          digits: refs.digits.current,
          bar: refs.bar.current,
          readout: refs.readout?.current ?? null,
          preloader: refs.preloader.current,
          images: refs.images.current.filter(Boolean),
          stage: refs.stage.current,
          header: getHeader?.() ?? null,
          stages: stagesFor(preset),
        });
        const tl = still
          ? buildStillTimeline({ ...shared, still: logoBlossom.still })
          : buildOpeningTimeline(full());
        const scale = timeScaleOverride ?? 1;
        tl.timeScale(scale);
        tl.eventCallback('onComplete', finish);
        timelineRef.current = tl;
        if (import.meta.env.DEV) window.__openingTimeline = tl; // capture/debug inspection only
        failSafe = window.setTimeout(
          finish,
          DECODE_WAIT_MS + (tl.duration() / scale) * 1000 + OPENING_TIMING.failSafeGraceMs,
        );
      }, root);
      // Photographs are decoded before the sequence starts (bounded), so no reveal is blank.
      whenImagesReady(root).then(() => {
        if (timelineRef.current && !doneRef.current) timelineRef.current.play(0);
      });
    } catch {
      finish();
    }
    return () => {
      window.clearTimeout(failSafe);
      timelineRef.current = null;
      if (import.meta.env.DEV) delete window.__openingTimeline;
      ctx?.revert();
    };
  }, [finish, getHeader, preset, refs, still, timeScaleOverride]);

  return { skip: finish, timelineRef };
}
