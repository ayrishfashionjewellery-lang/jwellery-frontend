import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

import { INTRO_SEEN_KEY } from '../../hooks/useHeroEntrance.js';
import { useScrollLock } from '../../hooks/useScrollLock.js';
import { writeSessionFlag } from '../../utils/sessionFlag.js';
import { useReducedMotion } from '../motion/motionContext.js';

import styles from './OpeningCover.module.css';
import { OpeningContext } from './openingContext.js';
import { decideOpening, OPENING_SEEN_KEY } from './openingDecision.js';

/** If the overlay chunk cannot load, the site is revealed at once (never a stuck cover). */
function RevealNow({ onComplete }) {
  useEffect(() => {
    onComplete();
  }, [onComplete]);
  return null;
}

const OpeningOverlay = lazy(() =>
  import('./OpeningOverlay.jsx').catch(() => ({ default: RevealNow })),
);

/**
 * The overlay's first frame (plain ivory), in the main bundle: it covers the page for the few
 * milliseconds the overlay chunk takes to arrive, so the hero never flashes before the opening.
 */
function OpeningCover() {
  useScrollLock(true);
  return createPortal(
    <div className={styles.cover} aria-hidden="true" data-testid="opening-cover" />,
    document.body,
  );
}

/**
 * Homepage-only provider. Decides once (first homepage load of the session),
 * lazy-loads and renders the opening overlay above everything (GSAP is downloaded only then), and tells the homepage when to hold and when to
 * take over (`active`). With reduced motion the overlay
 * shows only the finished logo, briefly, and dissolves.
 *
 * Phases: 'playing' (overlay owns the screen; hero holds) → 'revealing' (the frame is almost
 * off-screen: the hero film starts, its copy still holds) → 'handover' (frame gone: the hero copy
 * entrance runs) → 'done' (overlay removed from the DOM). The overlay's GSAP timeline drives
 * every transition, so they cannot drift.
 */
export default function OpeningExperience({ children, force = false, timeScale }) {
  const reduced = useReducedMotion();
  const [decision] = useState(() => decideOpening({ reduced, force }));
  const [phase, setPhase] = useState(decision.play ? 'playing' : 'done');

  useEffect(() => {
    if (!decision.eligible) return;
    writeSessionFlag(OPENING_SEEN_KEY, true);
    // The opening IS the brand introduction: the hero's own first-visit veil must not repeat it.
    if (decision.play) writeSessionFlag(INTRO_SEEN_KEY, true);
  }, [decision]);

  const onReveal = useCallback(
    () => setPhase((current) => (current === 'playing' ? 'revealing' : current)),
    [],
  );
  const onHandover = useCallback(
    () =>
      setPhase((current) =>
        current === 'playing' || current === 'revealing' ? 'handover' : current,
      ),
    [],
  );
  const onComplete = useCallback(() => setPhase('done'), []);
  const value = useMemo(
    () => ({
      active: phase === 'playing' || phase === 'revealing',
      mediaHeld: phase === 'playing',
      played: decision.play,
    }),
    [phase, decision.play],
  );

  return (
    <OpeningContext.Provider value={value}>
      {children}
      {phase !== 'done' && (
        <Suspense fallback={<OpeningCover />}>
          <OpeningOverlay
            preset={decision.preset}
            still={decision.still}
            timeScale={timeScale}
            onReveal={onReveal}
            onHandover={onHandover}
            onComplete={onComplete}
          />
        </Suspense>
      )}
    </OpeningContext.Provider>
  );
}
