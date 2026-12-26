/**
 * The golden lotus blossom (components/LogoBlossom): every duration, ease, stagger and closed-bud
 * shape. Times are seconds from the start of the blossom; stages overlap on purpose, so the
 * flower never stops moving between them.
 */
const degrees = (value) => (value * Math.PI) / 180;

/** The petals ease themselves (lotusPose.js); this only lengthens the way they come to rest. */
export const bloomEase = (t) => 1 - (1 - t) ** 1.35;

export const BLOSSOM_TIMING = Object.freeze({
  // 1 The closed bud appears at the centre of the screen.
  bud: { at: 0, duration: 0.55, from: 0.9, ease: 'sine.out' },
  // 2 The awakening: the centre petal opens upward and the flame appears within it.
  centre: { at: 0.3, duration: 1.5, ease: bloomEase },
  flame: { at: 0.45, duration: 1.25, ease: bloomEase },
  // 3 Inner petals, then 4 outer petals. `stagger` is the right petal's delay after the left.
  inner: { at: 0.3, duration: 1.6, stagger: 0.03, ease: bloomEase },
  outer: { at: 0.2, duration: 2.25, stagger: 0.04, ease: bloomEase },
  // The flower rises from the centre of the screen to its place above the wordmark.
  lift: { at: 0.75, duration: 1.45, ease: 'sine.inOut' },
  // The drawn flower hands over to the official artwork beneath it (identical geometry).
  settle: { at: 2.5, duration: 0.28, ease: 'none' },
  // 5 AYRISH, 6 JEWELS and its two lines. `rise` is a percentage of the logo's height.
  wordmark: { at: 1.8, duration: 0.75, rise: 4, ease: 'power2.out' },
  jewels: { at: 2.12, duration: 0.6, rise: 2.2, ease: 'power2.out' },
  lines: { at: 2.12, duration: 0.65, ease: 'power2.inOut' },
  // 7 The finished logo rests until this moment.
  end: 3.1,
});

/**
 * The closed bud, per petal: `lean` and `curl` are the spine's angle at the root and its change
 * towards the tip (away from the centre is positive); `width`, `length` and `weight` scale the
 * petal and its stroke; `lag` is how far the tip trails the base; `root` is the thickness of the
 * strokes the logo leaves open at the root; `tint` is the petal's faint golden body, gone by the
 * time it is open; `shade` deepens petals folded behind.
 */
const inner = {
  lean: degrees(10),
  curl: degrees(-20),
  width: 0.5,
  length: 0.74,
  weight: 0.6,
  lag: 0.45,
  root: 7,
  tint: 0.3,
  shade: 0.86,
};
const outer = {
  lean: degrees(34),
  curl: degrees(-62),
  width: 0.34,
  length: 0.68,
  weight: 0.6,
  lag: 0.5,
  root: 7,
  tint: 0.26,
  shade: 0.93,
};

export const BUD = Object.freeze({
  centre: {
    lean: 0,
    curl: 0,
    width: 0.42,
    length: 0.62,
    weight: 0.55,
    lag: 0.3,
    root: 0,
    tint: 0.2,
    shade: 1,
  },
  flame: {
    lean: 0,
    curl: 0,
    width: 0.02,
    length: 0.35,
    weight: 1,
    lag: 0,
    root: 0,
    tint: 0,
    shade: 1,
  },
  innerLeft: inner,
  innerRight: inner,
  outerLeft: outer,
  outerRight: outer,
});

export const logoBlossom = Object.freeze({
  timing: BLOSSOM_TIMING,
  bud: BUD,
  /** Mean gold of the lotus: the tint of the petal bodies while they are closed. */
  body: [0.8, 0.62, 0.27],
  /** Most device pixels per CSS pixel the flower is drawn at. */
  maxPixelRatio: 3,
  /** Reduced motion: the finished logo fades in, rests and fades with its background. */
  still: { fadeIn: 0.45, hold: 0.9, fadeOut: 0.45 },
});
