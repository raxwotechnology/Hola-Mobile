'use client';
import { Alert, Spinner } from '../../../components/ui';
import styles from './commerce.module.css';

/** Wraps a page section: loading, denied, error and empty states in one place so every screen behaves the same. */
export default function State({ loading, denied, error, empty, emptyText = 'Nothing here yet.', onRetry, children }) {
  if (loading) return <div className={styles.center} role="status" aria-live="polite"><Spinner /></div>;
  if (denied) return <Alert tone="warning">You do not have permission to use this screen. Ask the shop owner to grant access.</Alert>;
  if (error) return (
    <Alert tone="danger">
      {error} {onRetry && <button type="button" className={styles.link} onClick={onRetry}>Try again</button>}
    </Alert>
  );
  if (empty) return <p className={styles.empty}>{emptyText}</p>;
  return children;
}
