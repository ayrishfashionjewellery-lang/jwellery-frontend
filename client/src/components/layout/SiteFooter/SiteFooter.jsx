import { BrandLogo } from '@jewellery/shared/brand';
import { ArrowUp } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { Link } from 'react-router';

import { brand } from '../../../config/brand.js';
import { footerConfig } from '../../../config/footer.js';
import { useReducedMotion } from '../../motion';
import Accordion, { AccordionItem } from '../../overlays/Accordion.jsx';
import { Container } from '../Layout.jsx';

import FooterWordmark from './FooterWordmark.jsx';
import styles from './SiteFooter.module.css';

const MOBILE_MEDIA_QUERY = '(max-width: 767px)';

function subscribeToViewport(callback) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mql = window.matchMedia(MOBILE_MEDIA_QUERY);
  mql.addEventListener('change', callback);
  return () => mql.removeEventListener('change', callback);
}

function getIsMobileSnapshot() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
}

function useIsMobileViewport() {
  return useSyncExternalStore(subscribeToViewport, getIsMobileSnapshot, () => false);
}

function FooterLinks({ links }) {
  return (
    <ul className={styles.linkList}>
      {links.map((item) => (
        <li key={`${item.to}-${item.label}`}>
          <Link to={item.to} className={styles.navLink}>
            {item.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * Storefront Phase 08 editorial luxury footer rendered across all customer routes.
 * Switches between four architectural link columns (>= 768px) and accessible WAI-ARIA
 * accordions (< 768px) without duplicating link nodes in the DOM.
 */
export default function SiteFooter({ config = footerConfig }) {
  const isMobile = useIsMobileViewport();
  const reduced = useReducedMotion();

  const { id, tagline, backToTopLabel, copyrightNotice, columns, legalLinks } = config;
  const currentYear = 2026;

  const handleBackToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: reduced ? 'auto' : 'smooth',
    });
  };

  return (
    <footer id={id} className={styles.footer} data-testid="site-footer">
      <Container size="wide">
        <div className={styles.inner}>
          <div className={styles.upperGrid}>
            <div className={styles.houseSummary}>
              <BrandLogo
                variant="symbol"
                decorative
                loading="lazy"
                className={styles.houseSymbol}
              />
              <p className={styles.tagline}>{tagline}</p>
            </div>

            {isMobile ? (
              <div data-testid="footer-mobile-accordions">
                <Accordion>
                  {columns.map((column) => (
                    <AccordionItem key={column.id} title={column.title} headingLevel="h2">
                      <FooterLinks links={column.links} />
                    </AccordionItem>
                  ))}
                </Accordion>
              </div>
            ) : (
              <nav className={styles.columns} aria-label="Footer navigation">
                {columns.map((column) => (
                  <div key={column.id} className={styles.column}>
                    <h2 className={styles.columnHeading}>{column.title}</h2>
                    <FooterLinks links={column.links} />
                  </div>
                ))}
              </nav>
            )}
          </div>

          <div className={styles.metaBar}>
            <div className={styles.copyrightGroup}>
              <p className={styles.copyright}>
                © {currentYear} {brand.name}. {copyrightNotice}
              </p>
              <ul className={styles.legalLinks} aria-label="Legal and policies">
                {legalLinks.map((item) => (
                  <li key={item.to}>
                    <Link to={item.to} className={styles.legalLink}>
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <button type="button" className={styles.topButton} onClick={handleBackToTop}>
              <span>{backToTopLabel}</span>
              <ArrowUp
                size={14}
                strokeWidth={1.5}
                aria-hidden="true"
                className={styles.topButtonArrow}
              />
            </button>
          </div>
        </div>
      </Container>
      <FooterWordmark />
    </footer>
  );
}
