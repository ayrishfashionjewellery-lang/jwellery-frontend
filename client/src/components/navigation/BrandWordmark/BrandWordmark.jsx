import { Link } from 'react-router';

import { brand } from '../../../config/brand.js';

import styles from './BrandWordmark.module.css';

/**
 * The brand wordmark in Marcellus 400 (never bold, never synthesised), with the descriptor in
 * small spaced capitals beneath it. Links home unless `asLink` is false.
 * `size`: lg (desktop header) · md (mobile header) · sm (drawer).
 */
function Mark() {
  return (
    <>
      <span className={styles.mark}>{brand.wordmark}</span>
      {brand.descriptor ? <span className={styles.descriptor}>{brand.descriptor}</span> : null}
    </>
  );
}

export default function BrandWordmark({ size = 'lg', asLink = true, className = '', onClick }) {
  if (!asLink) {
    return (
      <span className={`${styles.wordmark} ${className}`} data-size={size} aria-label={brand.name}>
        <Mark />
      </span>
    );
  }
  return (
    <Link
      to="/"
      className={`${styles.wordmark} ${styles.link} ${className}`}
      data-size={size}
      aria-label={`${brand.name}, home`}
      onClick={onClick}
    >
      <Mark />
    </Link>
  );
}
