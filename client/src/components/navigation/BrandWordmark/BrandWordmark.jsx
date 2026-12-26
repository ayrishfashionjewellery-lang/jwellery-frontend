import { BrandLogo } from '@jewellery/shared/brand';
import { Link } from 'react-router';

import { brand } from '../../../config/brand.js';

import styles from './BrandWordmark.module.css';

/**
 * The header placement of the official logo. Links home unless `asLink` is false.
 * `variant`: header (storefront) or checkout.
 */
export default function BrandWordmark({
  variant = 'header',
  asLink = true,
  className = '',
  onClick,
}) {
  if (!asLink) {
    return (
      <span className={`${styles.wordmark} ${className}`}>
        <BrandLogo variant={variant} />
      </span>
    );
  }
  return (
    <Link
      to="/"
      className={`${styles.wordmark} ${styles.link} ${className}`}
      aria-label={`${brand.name}, home`}
      onClick={onClick}
    >
      <BrandLogo variant={variant} />
    </Link>
  );
}
