import { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';

import { openingExperience } from '../../config/openingExperience.js';
import { useScrollLock } from '../../hooks/useScrollLock.js';
import { LogoBlossom } from '../LogoBlossom/index.js';
import { pushLayer, removeLayer } from '../overlays/layerStack.js';

import IntroImageSequence from './IntroImageSequence.jsx';
import styles from './OpeningExperience.module.css';
import RollingCounter from './RollingCounter.jsx';
import { useOpeningTimeline } from './useOpeningTimeline.js';

/** The real site header (its existing test id; the header component is not modified). */
const getSiteHeader = () => document.querySelector('[data-testid="site-header"]');

/**
 * The opening overlay itself: the reference choreography (GSAP) above the whole page.
 * `still` (reduced motion) shows only the finished logo on the ivory.
 * Loaded on demand (its own chunk, with GSAP) only when the opening actually plays.
 */
export default function OpeningOverlay({
  preset,
  still = false,
  timeScale,
  onReveal,
  onHandover,
  onComplete,
}) {
  const config = openingExperience;
  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const preloaderRef = useRef(null);
  const barRef = useRef(null);
  const readoutRef = useRef(null);
  const digitRefs = useRef([]);
  const imageRefs = useRef([]);
  const logoRef = useRef(null);
  const refs = useMemo(
    () => ({
      root: rootRef,
      stage: stageRef,
      preloader: preloaderRef,
      bar: barRef,
      readout: readoutRef,
      digits: digitRefs,
      images: imageRefs,
      logo: logoRef,
    }),
    [],
  );
  const skipRef = useRef(null);

  useScrollLock(true);

  // Background (header, page) is inert while covered; focus moves to "Skip intro" and returns.
  useEffect(() => {
    const layer = { node: rootRef.current };
    const previous = document.activeElement;
    pushLayer(layer);
    skipRef.current?.focus({ preventScroll: true });
    return () => {
      removeLayer(layer);
      if (previous && previous !== document.body && previous.isConnected) {
        previous.focus({ preventScroll: true });
      } else if (layer.node?.contains(document.activeElement)) {
        document.activeElement.blur();
      }
    };
  }, []);

  const { skip } = useOpeningTimeline({
    refs,
    preset,
    still,
    timeScale,
    getHeader: getSiteHeader,
    onReveal,
    onHandover,
    onComplete,
  });

  useEffect(() => {
    const layer = rootRef.current;
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      if (layer && !document.body.contains(layer)) return;
      event.preventDefault();
      skip();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [skip]);

  return createPortal(
    <div
      ref={rootRef}
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={`${config.name} — opening`}
      data-testid="opening-experience"
      data-preset={still ? 'still' : preset}
    >
      {!still && (
        <div ref={stageRef} className={styles.stage} data-testid="opening-stage">
          <IntroImageSequence
            images={config.images}
            imageRefs={imageRefs}
            portraitQuery={config.portraitQuery}
          />
        </div>
      )}
      <div className={styles.brand}>
        <LogoBlossom ref={logoRef} still={still} />
      </div>
      {!still && (
        <div ref={preloaderRef} className={styles.preloader} aria-hidden="true">
          <div ref={readoutRef} className={styles.readout}>
            <p className={styles.label}>{config.label}</p>
            <RollingCounter digitRefs={digitRefs} />
          </div>
          <div ref={barRef} className={styles.bar} data-testid="opening-progress" />
        </div>
      )}
      <button ref={skipRef} type="button" className={styles.skip} onClick={skip}>
        {config.skipLabel}
      </button>
    </div>,
    document.body,
  );
}
