import { useImperativeHandle, useLayoutEffect, useRef } from 'react';

import artwork from '../../assets/logo-blossom/ayrish-jewels-logo.webp';
import { logoBlossom } from '../../config/logoBlossom.js';

import { createLotusRenderer } from './createLotusRenderer.js';
import styles from './LogoBlossom.module.css';
import { LOGO_SIZE } from './lotusGeometry.js';

const LAYOUT = Object.freeze({ '--logo-ratio': `${LOGO_SIZE.width} / ${LOGO_SIZE.height}` });

/** The surface behind the logo as 0–1 RGB, so petal bodies match it exactly. */
function paperColour(node) {
  for (let el = node; el; el = el.parentElement) {
    const match = getComputedStyle(el).backgroundColor.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
    if (match) return match.slice(1).map((value) => Number(value) / 255);
  }
  return [1, 1, 1];
}

/**
 * Centring can leave the logo on a fraction of a pixel, where its layers may round differently
 * as they come and go. This nudge (under one device pixel) puts its origin on the grid.
 */
function snapToPixels(node) {
  node.style.left = '';
  node.style.top = '';
  const ratio = window.devicePixelRatio || 1;
  const { x, y } = node.getBoundingClientRect();
  const offset = (value) => Math.round(value * ratio) / ratio - value;
  // In layout, not as a transform: masked and unmasked layers then agree on the position.
  node.style.left = `${offset(x)}px`;
  node.style.top = `${offset(y)}px`;
}

function Part({ className, partRef, name }) {
  return (
    <div ref={partRef} className={`${styles.part} ${className}`} data-part={name}>
      <img
        src={artwork}
        width={LOGO_SIZE.width}
        height={LOGO_SIZE.height}
        alt=""
        decoding="async"
        draggable="false"
      />
    </div>
  );
}

/**
 * The official AYRISH JEWELS logo, able to blossom. `ref` receives the parts that
 * `buildLogoBlossomTimeline` animates; without a timeline it is simply the finished logo.
 * `still` leaves out the drawn flower (reduced motion). The logo is decorative markup: the
 * element that contains it carries the accessible name.
 */
export default function LogoBlossom({ ref, still = false }) {
  const logoRef = useRef(null);
  const flowerRef = useRef(null);
  const canvasRef = useRef(null);
  const artRef = useRef(null);
  const wordmarkRef = useRef(null);
  const jewelsRef = useRef(null);
  const lineLeftRef = useRef(null);
  const lineRightRef = useRef(null);
  const drawRef = useRef(null);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let renderer = null;
    try {
      renderer = createLotusRenderer(canvas, {
        paper: paperColour(canvas),
        body: logoBlossom.body,
        bud: logoBlossom.bud,
      });
    } catch {
      renderer = null;
    }
    if (!renderer) return undefined; // the timeline reveals the artwork instead

    let last = null;
    drawRef.current = (open) => {
      last = open;
      renderer.draw(open);
    };
    const fit = () => {
      snapToPixels(logoRef.current);
      renderer.resize(logoBlossom.maxPixelRatio);
      if (last) renderer.draw(last);
    };
    fit();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    observer?.observe(canvas);

    let live = true;
    const image = artRef.current.querySelector('img');
    const upload = () => {
      if (!live || !image.naturalWidth) return;
      renderer.setArtwork(image);
      if (last) renderer.draw(last);
    };
    // Decoded and uploaded long before the blossom begins, so its first frame costs nothing.
    if (typeof image.decode === 'function') image.decode().then(upload, () => undefined);
    else image.addEventListener('load', upload, { once: true });

    return () => {
      live = false;
      observer?.disconnect();
      image.removeEventListener('load', upload);
      renderer.dispose();
      drawRef.current = null;
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      logo: logoRef.current,
      flower: flowerRef.current,
      canvas: canvasRef.current,
      art: artRef.current,
      wordmark: wordmarkRef.current,
      jewels: jewelsRef.current,
      lineLeft: lineLeftRef.current,
      lineRight: lineRightRef.current,
      /** Draws the flower at the given petal progress; null when it cannot be drawn. */
      get draw() {
        return drawRef.current;
      },
    }),
    [],
  );

  return (
    <div
      ref={logoRef}
      className={styles.logo}
      style={LAYOUT}
      aria-hidden="true"
      data-testid="logo-blossom"
    >
      <div ref={flowerRef} className={styles.flower}>
        <Part partRef={artRef} className={styles.art} name="lotus" />
        {!still && <canvas ref={canvasRef} className={styles.canvas} />}
      </div>
      <Part partRef={wordmarkRef} className={styles.wordmark} name="wordmark" />
      <Part partRef={jewelsRef} className={styles.jewels} name="jewels" />
      <Part partRef={lineLeftRef} className={styles.lineLeft} name="line-left" />
      <Part partRef={lineRightRef} className={styles.lineRight} name="line-right" />
    </div>
  );
}
