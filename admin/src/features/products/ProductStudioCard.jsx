import { AlertCircle, ArrowUpRight, Gem } from 'lucide-react';
import { Link } from 'react-router';

import { useAdminPath } from '../../routes/adminPaths.js';

import ProductActionMenu from './ProductActionMenu.jsx';
import {
  resolveInventoryDisplay,
  resolvePrimaryImage,
  resolveProductPriceDisplay,
  resolveReadinessCue,
  STATUS_META,
} from './productStudioUtils.js';
import styles from './ProductsPage.module.css';

const STOCK_DOT_CLASS = {
  success: styles.stockDotSuccess,
  warning: styles.stockDotWarning,
  error: styles.stockDotError,
  muted: styles.stockDotMuted,
};

export default function ProductStudioCard({ product, failedThumbUrls, onImageError, onArchive }) {
  const adminPath = useAdminPath();
  const editPath = adminPath(`/products/${product.publicId}`);

  const statusMeta = STATUS_META[product.status] || {
    label: product.status || 'Unknown',
    classKey: 'statusArchived',
  };
  const { image, renderable } = resolvePrimaryImage(product, failedThumbUrls);
  const price = resolveProductPriceDisplay(product);
  const stock = resolveInventoryDisplay(product);
  const readinessCue = resolveReadinessCue(product);

  const categoryLine = [product.categoryName, product.subcategoryName].filter(Boolean).join(' · ');

  return (
    <article className={styles.productCard}>
      <div className={styles.cardStage}>
        <div className={styles.cardStageOverlay}>
          <span className={`${styles.statusBadge} ${styles[statusMeta.classKey]}`}>
            <span className={styles.statusDot} aria-hidden="true" />
            <span>{statusMeta.label}</span>
          </span>
          <ProductActionMenu product={product} onArchive={onArchive} />
        </div>

        <Link
          to={editPath}
          className={styles.cardMediaLink}
          aria-label={renderable ? `Edit ${product.name}` : `${product.name} — No photo`}
        >
          {renderable ? (
            <img
              src={image.url}
              alt={image.alt || `${product.name} jewellery piece`}
              loading="lazy"
              decoding="async"
              className={styles.cardImg}
              onError={() => onImageError(image.url)}
            />
          ) : (
            <div className={styles.cardFallback}>
              <Gem
                size={22}
                strokeWidth={1.35}
                className={styles.cardFallbackIcon}
                aria-hidden="true"
              />
              <span className={styles.cardFallbackText}>No photo</span>
            </div>
          )}
        </Link>
      </div>

      <div className={styles.cardBody}>
        <div className={styles.cardCategoryRow}>
          <span className={styles.cardCategory}>{categoryLine || 'Category unavailable'}</span>
        </div>

        <Link to={editPath} className={styles.cardTitleLink}>
          <h2 className={styles.cardTitle}>{product.name}</h2>
        </Link>

        <div className={price.priced ? styles.cardPriceRow : styles.cardPriceMuted}>
          {price.text}
        </div>

        <div className={styles.cardSignals}>
          {stock.tone !== 'muted' && (
            <div className={styles.stockLine}>
              <span
                className={`${styles.stockDot} ${STOCK_DOT_CLASS[stock.tone] || styles.stockDotMuted}`}
                aria-hidden="true"
              />
              <span>{stock.label}</span>
            </div>
          )}

          {readinessCue ? (
            <div className={styles.readinessHint}>
              <AlertCircle size={12} strokeWidth={1.75} aria-hidden="true" />
              <span>{readinessCue}</span>
            </div>
          ) : null}
        </div>

        <div className={styles.cardFooter}>
          <Link to={editPath} className={styles.cardEditLink}>
            <span>Edit product</span>
            <ArrowUpRight size={14} strokeWidth={1.65} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
