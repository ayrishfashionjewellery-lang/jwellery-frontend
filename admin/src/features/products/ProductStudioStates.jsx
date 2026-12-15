import { AlertCircle, ChevronLeft, ChevronRight, SearchX } from 'lucide-react';
import { Link } from 'react-router';

import { useAdminPath } from '../../routes/adminPaths.js';

import { buildPageItems } from './productStudioUtils.js';
import styles from './ProductsPage.module.css';

function JewelleryRingIllustration() {
  return (
    <svg
      width="44"
      height="44"
      viewBox="0 0 44 44"
      fill="none"
      className={styles.emptyIllustration}
      aria-hidden="true"
    >
      <circle cx="22" cy="26" r="11" stroke="currentColor" strokeWidth="1.25" />
      <circle
        cx="22"
        cy="26"
        r="7.5"
        stroke="currentColor"
        strokeWidth="0.9"
        strokeOpacity="0.45"
      />
      <path
        d="M17.5 15.5L22 9.5L26.5 15.5L22 18.5L17.5 15.5Z"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function StudioLoadingSkeleton({ viewMode }) {
  if (viewMode === 'table') {
    return (
      <div
        className={styles.skeletonTableWrap}
        role="status"
        aria-live="polite"
        aria-label="Loading products"
      >
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className={styles.skeletonTableRow} aria-hidden="true">
            <div className={styles.skeletonThumb} />
            <div className={styles.skeletonLine} style={{ width: '75%' }} />
            <div className={styles.skeletonLine} style={{ width: '60%' }} />
            <div className={styles.skeletonLine} style={{ width: '55%' }} />
            <div className={styles.skeletonLine} style={{ width: '65%' }} />
            <div className={styles.skeletonLine} style={{ width: '50%' }} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className={styles.catalogueBody}
      role="status"
      aria-live="polite"
      aria-label="Loading products"
    >
      <div className={styles.productGallery} aria-hidden="true">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div key={idx} className={styles.skeletonCard}>
            <div className={styles.skeletonMedia} />
            <div className={styles.skeletonCardBody}>
              <div className={styles.skeletonLine} style={{ width: '38%' }} />
              <div className={styles.skeletonLine} style={{ width: '82%', height: '1rem' }} />
              <div className={styles.skeletonLine} style={{ width: '44%', height: '1.125rem' }} />
              <div className={styles.skeletonLine} style={{ width: '58%' }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StudioEmptyCatalogue() {
  const adminPath = useAdminPath();

  return (
    <div className={styles.catalogueBody}>
      <div className={styles.emptyStudioBox}>
        <JewelleryRingIllustration />
        <h2 className={styles.emptyTitle}>Every collection starts with a piece.</h2>
        <p className={styles.emptyDesc}>
          Add your first jewellery product to start building the Ayrish Jewels catalogue.
        </p>
        <div className={styles.emptyActions}>
          <Link to={adminPath('/products/new')} className={styles.primaryCta}>
            Create your first product
          </Link>
          <Link to={adminPath('/categories')} className={styles.secondaryBtn}>
            Manage categories
          </Link>
        </div>
      </div>
    </div>
  );
}

export function StudioFilteredEmpty({ onClearFilters }) {
  return (
    <div className={styles.catalogueBody}>
      <div className={styles.emptyStudioBox}>
        <SearchX
          size={28}
          strokeWidth={1.35}
          className={styles.emptyIllustration}
          aria-hidden="true"
        />
        <h2 className={styles.emptyTitle}>No products match your filters.</h2>
        <p className={styles.emptyDesc}>Try a different search or adjust your filters.</p>
        <div className={styles.emptyActions}>
          <button type="button" className={styles.secondaryBtn} onClick={onClearFilters}>
            Clear filters
          </button>
        </div>
      </div>
    </div>
  );
}

export function StudioErrorState({ message, onRetry }) {
  return (
    <div className={styles.catalogueBody}>
      <div className={styles.emptyStudioBox} role="alert">
        <AlertCircle
          size={26}
          strokeWidth={1.5}
          style={{ color: 'var(--color-error)' }}
          aria-hidden="true"
        />
        <h2 className={styles.emptyTitle}>Unable to load catalogue</h2>
        <p className={styles.emptyDesc}>{message || 'Check connectivity and try again.'}</p>
        {onRetry ? (
          <div className={styles.emptyActions}>
            <button type="button" className={styles.secondaryBtn} onClick={onRetry}>
              Try again
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function StudioPagination({ meta, itemCount, onPageChange }) {
  if (!meta) return null;
  const { page = 1, pageSize = 8, totalItems = 0, totalPages = 1, hasNextPage = false } = meta;

  const start = totalItems > 0 ? (page - 1) * pageSize + 1 : 0;
  const end = totalItems > 0 ? Math.min(start + Math.max(0, itemCount - 1), totalItems) : 0;
  const pageItems = buildPageItems(page, totalPages);

  return (
    <nav className={styles.paginationBar} aria-label="Catalogue pagination">
      <span className="tabular">
        {totalItems > 0 ? (
          <>
            Showing <strong>{start}</strong>–<strong>{end}</strong> of <strong>{totalItems}</strong>{' '}
            {totalItems === 1 ? 'product' : 'products'}
          </>
        ) : (
          'Showing 0 products'
        )}
      </span>

      <div className={styles.paginationControls}>
        <button
          type="button"
          className={styles.pageNavBtn}
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft size={14} strokeWidth={1.6} aria-hidden="true" />
          <span>Previous</span>
        </button>

        {pageItems.map((entry, idx) =>
          entry === 'ellipsis' ? (
            <span key={`e-${idx}`} className={styles.pageEllipsis} aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              className={`${styles.pageNumberBtn} ${entry === page ? styles.pageNumberActive : ''}`}
              aria-current={entry === page ? 'page' : undefined}
              aria-label={`Page ${entry}`}
              onClick={() => {
                if (entry !== page) onPageChange(entry);
              }}
            >
              {entry}
            </button>
          ),
        )}

        <button
          type="button"
          className={styles.pageNavBtn}
          disabled={!hasNextPage && page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          <span>Next</span>
          <ChevronRight size={14} strokeWidth={1.6} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
