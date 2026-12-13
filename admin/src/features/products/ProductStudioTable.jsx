import { AlertCircle, Gem } from 'lucide-react';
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

export default function ProductStudioTable({
  items,
  attentionMap,
  failedThumbUrls,
  onImageError,
  onArchive,
}) {
  const adminPath = useAdminPath();

  return (
    <div
      className={styles.tableWrap}
      tabIndex={0}
      role="region"
      aria-label="Catalogue products directory"
    >
      <table className={styles.studioTable}>
        <thead>
          <tr>
            <th scope="col">Product</th>
            <th scope="col">Category</th>
            <th scope="col" className={styles.thNumeric}>
              Price
            </th>
            <th scope="col">Stock</th>
            <th scope="col">Status</th>
            <th scope="col">Readiness</th>
            <th scope="col" className={styles.thNumeric}>
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const editPath = adminPath(`/products/${item.publicId}`);
            const statusMeta = STATUS_META[item.status] || {
              label: item.status || 'Unknown',
              classKey: 'statusArchived',
            };
            const { image, renderable } = resolvePrimaryImage(item, failedThumbUrls);
            const price = resolveProductPriceDisplay(item);
            const stock = resolveInventoryDisplay(item);
            const readinessCue = resolveReadinessCue(item, attentionMap.get(item.publicId));

            return (
              <tr key={item.publicId}>
                <td>
                  <div className={styles.tableProductCell}>
                    <div className={styles.tableThumb} aria-hidden="true">
                      {renderable ? (
                        <img
                          src={image.url}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className={styles.tableThumbImg}
                          onError={() => onImageError(image.url)}
                        />
                      ) : (
                        <Gem
                          size={15}
                          strokeWidth={1.4}
                          className={styles.cardFallbackIcon}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <div className={styles.tableProductInfo}>
                      <Link to={editPath} className={styles.tableProductName}>
                        {item.name}
                      </Link>
                      <span className={styles.tableSubmeta}>
                        {item.publicId}
                        {Number.isSafeInteger(item.variantCount)
                          ? ` · ${item.variantCount} ${item.variantCount === 1 ? 'variant' : 'variants'}`
                          : ''}
                      </span>
                    </div>
                  </div>
                </td>

                <td>
                  {item.categoryName ? (
                    <div>
                      <div>{item.categoryName}</div>
                      {item.subcategoryName ? (
                        <div className={styles.tableSubmeta}>{item.subcategoryName}</div>
                      ) : null}
                    </div>
                  ) : (
                    <span className={styles.tableSubmeta}>In editor</span>
                  )}
                </td>

                <td className={styles.tdNumeric}>
                  <span className={price.priced ? '' : styles.tableSubmeta}>{price.text}</span>
                </td>

                <td>
                  <div className={styles.stockLine}>
                    <span
                      className={`${styles.stockDot} ${STOCK_DOT_CLASS[stock.tone] || styles.stockDotMuted}`}
                      aria-hidden="true"
                    />
                    <span>{stock.label}</span>
                  </div>
                  {stock.sublabel ? (
                    <div className={styles.tableSubmeta}>{stock.sublabel}</div>
                  ) : null}
                </td>

                <td>
                  <span className={`${styles.statusBadge} ${styles[statusMeta.classKey]}`}>
                    <span className={styles.statusDot} aria-hidden="true" />
                    <span>{statusMeta.label}</span>
                  </span>
                </td>

                <td>
                  {readinessCue ? (
                    <span className={styles.readinessHint}>
                      <AlertCircle size={12} strokeWidth={1.75} aria-hidden="true" />
                      <span>{readinessCue}</span>
                    </span>
                  ) : (
                    <span className={styles.tableSubmeta}>Ready</span>
                  )}
                </td>

                <td className={styles.tableActionsCell}>
                  <div className={styles.tableActionsInner}>
                    <Link to={editPath} className={styles.tableEditLink}>
                      Edit
                    </Link>
                    <ProductActionMenu product={item} onArchive={onArchive} />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
