import { BrandLogo } from '@jewellery/shared/brand';

import styles from './ErrorFallback.module.css';

export default function ErrorFallback({ title, message, actionLabel, onAction, children }) {
  return (
    <div className={styles.root} role="alert">
      <BrandLogo variant="message" />
      <h1 className={styles.title}>{title}</h1>
      {message && <p className={styles.message}>{message}</p>}
      {actionLabel && onAction && (
        <button type="button" className={styles.action} onClick={onAction}>
          {actionLabel}
        </button>
      )}
      {children}
    </div>
  );
}
