import { BrandLogo } from '@jewellery/shared/brand';

import { useInView, useReducedMotion } from '../../motion';

import styles from './SiteFooter.module.css';

/**
 * The official logo closing the footer, on its own ivory band: the artwork's dark lettering is
 * never placed on charcoal or recoloured. Fades in on first viewport entry.
 */
export default function FooterWordmark() {
  const reduced = useReducedMotion();
  const [bandRef, inView] = useInView({
    once: true,
    threshold: 0.15,
    rootMargin: '0px 0px -2% 0px',
    disabled: reduced,
  });

  return (
    <div
      ref={bandRef}
      className={styles.wordmarkBand}
      data-testid="footer-wordmark"
      data-revealed={inView}
    >
      <BrandLogo variant="footer" loading="lazy" className={styles.bandLogo} />
    </div>
  );
}
