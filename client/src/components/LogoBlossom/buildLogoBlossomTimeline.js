import { gsap } from 'gsap';

import { BLOSSOM_TIMING } from '../../config/logoBlossom.js';

import { PETALS } from './lotusPose.js';

/** Windows of the two decorative lines (LogoBlossom.module.css): closed at the inner end. */
const LINES = Object.freeze({
  left: { closed: 'inset(91.6% 77.2% 5.7% 22.8%)', open: 'inset(91.6% 77.2% 5.7% 0%)' },
  right: { closed: 'inset(91.6% 22.3% 5.7% 77.7%)', open: 'inset(91.6% 0% 5.7% 77.7%)' },
});
/** Vertical extent of each veiled part, as the mask position from the bottom of the logo. */
const VEIL = Object.freeze({
  lotus: ['32%', '100%'],
  wordmark: ['4%', '46%'],
  jewels: ['-14%', '14%'],
});
/** The bud's centre sits this far below the centre of the logo (percent of the logo's height). */
const LIFT = 15.7;

/**
 * A soft bottom-to-top reveal with a small rise. The mask stays on, fully open: removing it would
 * resample the artwork, a visible twitch on a resting logo.
 */
function unveil(tl, node, [from, to], { at, duration, rise, ease }) {
  const reveal = `linear-gradient(to top, #000 var(--reveal), transparent calc(var(--reveal) + 14%))`;
  gsap.set(node, { maskImage: reveal, webkitMaskImage: reveal });
  tl.fromTo(node, { '--reveal': from }, { '--reveal': to, duration, ease }, at)
    .fromTo(node, { opacity: 0 }, { opacity: 1, duration: duration * 0.7, ease: 'sine.out' }, at)
    .fromTo(node, { yPercent: rise }, { yPercent: 0, duration, ease, clearProps: 'transform' }, at);
}

/**
 * The blossom as one GSAP timeline: a closed bud opens, petal by petal, into the official logo.
 * `parts` is what LogoBlossom exposes. The flower is drawn from a single `open` state (one
 * progress per petal) after all of that tick's tweens have run, so it can never lag them.
 * Where the flower cannot be drawn (no WebGL2) the lotus artwork is unveiled from its root.
 */
export function buildLogoBlossomTimeline(parts, timing = BLOSSOM_TIMING) {
  const { flower, canvas, art, wordmark, jewels, lineLeft, lineRight } = parts;
  const { bud, centre, flame, inner, outer, lift, settle, lines } = timing;
  const open = Object.fromEntries(PETALS.map((petal) => [petal, 0]));
  const draw = parts.draw;
  let drawn = '';
  const render = () => {
    const key = PETALS.map((petal) => open[petal]).join();
    if (key === drawn) return; // nothing moved: the frame on screen is already right
    drawn = key;
    draw(open);
  };

  const tl = gsap.timeline({ onUpdate: draw ? render : undefined });
  const unfold = (petal, { at, duration, ease }, delay = 0) =>
    tl.to(open, { [petal]: 1, duration, ease }, at + delay);

  if (draw) {
    render();
    // Set now, not at the timeline's first instant: a finished lotus must never flash before the bud.
    gsap.set(art, { opacity: 0 });
    tl.fromTo(
      canvas,
      { opacity: 0 },
      { opacity: 1, duration: bud.duration, ease: bud.ease },
      bud.at,
    ).fromTo(
      canvas,
      { scale: bud.from, transformOrigin: '50% 34%' },
      { scale: 1, duration: bud.duration * 1.3, ease: bud.ease, clearProps: 'transform' },
      bud.at,
    );
    unfold('centre', centre);
    unfold('flame', flame);
    unfold('innerLeft', inner);
    unfold('innerRight', inner, inner.stagger);
    unfold('outerLeft', outer);
    unfold('outerRight', outer, outer.stagger);
    tl.fromTo(
      flower,
      { yPercent: LIFT },
      { yPercent: 0, duration: lift.duration, ease: lift.ease, clearProps: 'transform' },
      lift.at,
    )
      // Same shape, two layers: the artwork fades in beneath the drawing, which then fades out.
      .to(art, { opacity: 1, duration: settle.duration / 2, ease: settle.ease }, settle.at)
      .to(
        canvas,
        { autoAlpha: 0, duration: settle.duration / 2, ease: settle.ease },
        settle.at + settle.duration / 2,
      );
  } else {
    unveil(tl, art, VEIL.lotus, { at: 0.2, duration: 1.6, rise: 0, ease: 'sine.inOut' });
  }

  tl.addLabel('wordmark', timing.wordmark.at).addLabel('jewels', timing.jewels.at);
  unveil(tl, wordmark, VEIL.wordmark, timing.wordmark);
  unveil(tl, jewels, VEIL.jewels, timing.jewels);
  [
    [lineLeft, LINES.left],
    [lineRight, LINES.right],
  ].forEach(([node, line]) => {
    tl.fromTo(
      node,
      { clipPath: line.closed },
      { clipPath: line.open, duration: lines.duration, ease: lines.ease },
      lines.at,
    );
  });
  tl.addLabel('complete', tl.duration());
  return tl;
}
