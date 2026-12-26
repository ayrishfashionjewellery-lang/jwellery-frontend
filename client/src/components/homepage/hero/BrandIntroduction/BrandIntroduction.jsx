import { BrandLogo } from '@jewellery/shared/brand';

import styles from '../hero.module.css';

/**
 * First-visit brand introduction: an ivory veil over the hero only (never the header) with the
 * official logo, fading away after ~1.25s. Purely decorative: aria-hidden and
 * pointer-events: none, so it never blocks reading, focus or clicks. Unmounted after it ends.
 */
export default function BrandIntroduction() {
  return (
    <div
      className={styles.veil}
      data-entrance-step="veil"
      data-testid="brand-introduction"
      aria-hidden="true"
    >
      <BrandLogo variant="intro" decorative className={styles.mark} />
    </div>
  );
}
