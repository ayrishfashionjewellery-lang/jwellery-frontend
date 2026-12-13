import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Layers, X } from 'lucide-react';

import { ConfirmDialog } from '../../components/ui/Modal.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import {
  isSafeRenderableImageUrl,
  isValidHttpsImageUrl,
  isValidSlug,
  toKebabSlug,
} from '../../utils/formatters.js';

import { getStorefrontCollectionPath } from './collectionAtelierUtils.js';
import styles from './CollectionsPage.module.css';

const INITIAL_DRAFT = {
  name: '',
  slug: '',
  description: '',
  imageUrl: '',
  imageAlt: '',
  status: 'draft',
  sortOrder: '0',
};

export default function CreateCollectionDrawer({ adapter, onClose, onCreated }) {
  const titleId = useId();
  const drawerRef = useRef(null);
  const previousFocusRef = useRef(null);

  const [draft, setDraft] = useState(INITIAL_DRAFT);
  const [slugEdited, setSlugEdited] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);

  const isDirty = Boolean(
    draft.name.trim() ||
    draft.slug.trim() ||
    draft.description.trim() ||
    draft.imageUrl.trim() ||
    draft.imageAlt.trim() ||
    draft.status !== 'draft' ||
    draft.sortOrder !== '0',
  );

  useEffect(() => {
    previousFocusRef.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      const firstInput = drawerRef.current?.querySelector('input, textarea, button');
      firstInput?.focus();
    }, 0);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      if (previousFocusRef.current?.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, []);

  const requestClose = () => {
    if (saving) return;
    if (isDirty) {
      setDiscardOpen(true);
      return;
    }
    onClose();
  };

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !discardOpen) {
        event.preventDefault();
        if (saving) return;
        if (isDirty) {
          setDiscardOpen(true);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [discardOpen, saving, isDirty, onClose]);

  const trimmedName = draft.name.trim();
  const trimmedSlug = draft.slug.trim();
  const trimmedImageUrl = draft.imageUrl.trim();
  const canPreviewImage =
    trimmedImageUrl && isSafeRenderableImageUrl(trimmedImageUrl) && !previewFailed;

  const handleSubmit = async (event) => {
    event?.preventDefault?.();
    if (saving) return;
    setError('');

    if (!trimmedName) {
      setError('Enter a collection name.');
      return;
    }
    if (!isValidSlug(trimmedSlug)) {
      setError('URL slug must use lowercase letters, numbers, and hyphens only.');
      return;
    }
    if (trimmedImageUrl && !isValidHttpsImageUrl(trimmedImageUrl)) {
      setError('Cover image URL requires HTTPS without query strings or hashes.');
      return;
    }
    const sortInt = Number(draft.sortOrder);
    if (!Number.isSafeInteger(sortInt) || sortInt < 0) {
      setError('Display order must be a non-negative whole number.');
      return;
    }

    try {
      setSaving(true);
      const payload = {
        id: '',
        name: trimmedName,
        slug: trimmedSlug,
        description: draft.description.trim(),
        sortOrder: sortInt,
        images: trimmedImageUrl
          ? [
              {
                url: trimmedImageUrl,
                alt: draft.imageAlt.trim() || trimmedName,
                role: 'primary',
              },
            ]
          : [],
        status: draft.status,
      };
      const res = await adapter.saveCollection(payload, { isNew: true });
      onCreated?.(res.collection, { isPreviewMutation: res.isPreviewMutation });
    } catch (err) {
      if (err?.savedDraft?.slug) {
        onCreated?.(err.savedDraft, {
          isPreviewMutation: false,
          partialWarning: err.message,
        });
        return;
      }
      setError(err?.message || 'Unable to create collection.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div
        className={styles.drawerBackdrop}
        onClick={(event) => {
          if (event.target === event.currentTarget) requestClose();
        }}
      >
        <aside
          ref={drawerRef}
          className={styles.drawer}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
        >
          <div className={styles.drawerHeader}>
            <div>
              <h2 id={titleId} className={styles.drawerTitle}>
                Create collection
              </h2>
              <p className={styles.drawerSub}>Organize pieces into a curated editorial edit.</p>
            </div>
            <button
              type="button"
              className={styles.drawerCloseBtn}
              onClick={requestClose}
              aria-label="Close create collection drawer"
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <form id="create-collection-form" className={styles.drawerBody} onSubmit={handleSubmit}>
            {error ? <NoticeBanner tone="error">{error}</NoticeBanner> : null}

            <div className={styles.field}>
              <label htmlFor="create-col-name" className={styles.fieldLabel}>
                Collection name *
              </label>
              <input
                id="create-col-name"
                className={styles.fieldInput}
                maxLength={180}
                required
                placeholder="e.g. Festive Pearls"
                value={draft.name}
                onChange={(event) => {
                  const name = event.target.value;
                  setDraft((prev) => ({
                    ...prev,
                    name,
                    slug: slugEdited ? prev.slug : toKebabSlug(name),
                  }));
                }}
              />
              {trimmedSlug ? (
                <span className={styles.fieldHint}>
                  Storefront link: {getStorefrontCollectionPath(trimmedSlug)}
                </span>
              ) : null}
            </div>

            <div className={styles.field}>
              <label htmlFor="create-col-desc" className={styles.fieldLabel}>
                Description
              </label>
              <textarea
                id="create-col-desc"
                className={styles.fieldTextarea}
                maxLength={2000}
                placeholder="Share the story or styling note for this edit…"
                value={draft.description}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              />
              <span className={styles.fieldHint}>{draft.description.length} / 2000 characters</span>
            </div>

            <div className={styles.field}>
              <label htmlFor="create-col-img" className={styles.fieldLabel}>
                Cover image URL
              </label>
              <div className={styles.coverPreviewBox}>
                {canPreviewImage ? (
                  <img
                    src={trimmedImageUrl}
                    alt={draft.imageAlt.trim() || trimmedName || 'Collection preview'}
                    onError={() => setPreviewFailed(true)}
                  />
                ) : (
                  <div className={styles.cardFallback}>
                    <Layers size={20} strokeWidth={1.4} aria-hidden="true" />
                    <span>Landscape 16:9 preview</span>
                  </div>
                )}
              </div>
              <input
                id="create-col-img"
                className={styles.fieldInput}
                placeholder="https://…"
                value={draft.imageUrl}
                onChange={(event) => {
                  setPreviewFailed(false);
                  setDraft({ ...draft, imageUrl: event.target.value });
                }}
              />
            </div>

            <div className={styles.field}>
              <span className={styles.fieldLabel}>Publication status</span>
              <div
                className={styles.statusChoiceGrid}
                role="radiogroup"
                aria-label="Publication status"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={draft.status === 'draft'}
                  className={`${styles.statusChoiceBtn} ${draft.status === 'draft' ? styles.statusChoiceBtnActive : ''}`}
                  onClick={() => setDraft({ ...draft, status: 'draft' })}
                >
                  <span className={styles.statusChoiceTitle}>Save as draft</span>
                  <span className={styles.statusChoiceSub}>Curate pieces privately first</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={draft.status === 'active'}
                  className={`${styles.statusChoiceBtn} ${draft.status === 'active' ? styles.statusChoiceBtnActive : ''}`}
                  onClick={() => setDraft({ ...draft, status: 'active' })}
                >
                  <span className={styles.statusChoiceTitle}>Publish now</span>
                  <span className={styles.statusChoiceSub}>Visible on storefront</span>
                </button>
              </div>
            </div>

            <details className={styles.advancedDetails}>
              <summary>
                <span>Advanced settings</span>
                <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
              </summary>
              <div className={styles.advancedBody}>
                <div className={styles.field}>
                  <label htmlFor="create-col-slug" className={styles.fieldLabel}>
                    URL slug *
                  </label>
                  <input
                    id="create-col-slug"
                    className={styles.fieldInput}
                    maxLength={160}
                    value={draft.slug}
                    onChange={(event) => {
                      setSlugEdited(true);
                      setDraft({ ...draft, slug: event.target.value });
                    }}
                  />
                </div>
                <div className={styles.field}>
                  <label htmlFor="create-col-alt" className={styles.fieldLabel}>
                    Cover image alt text
                  </label>
                  <input
                    id="create-col-alt"
                    className={styles.fieldInput}
                    maxLength={250}
                    placeholder="Describe the campaign photography"
                    value={draft.imageAlt}
                    onChange={(event) => setDraft({ ...draft, imageAlt: event.target.value })}
                  />
                </div>
                <div className={styles.field}>
                  <label htmlFor="create-col-order" className={styles.fieldLabel}>
                    Display order
                  </label>
                  <input
                    id="create-col-order"
                    type="number"
                    min={0}
                    className={styles.fieldInput}
                    value={draft.sortOrder}
                    onChange={(event) => setDraft({ ...draft, sortOrder: event.target.value })}
                  />
                </div>
              </div>
            </details>
          </form>

          <div className={styles.drawerFooter}>
            <div className={styles.drawerFooterActions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={requestClose}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="submit"
                form="create-collection-form"
                className={styles.primaryBtn}
                disabled={saving}
              >
                {saving
                  ? 'Creating…'
                  : adapter.isPreview
                    ? 'Create collection (Preview)'
                    : 'Create collection'}
              </button>
            </div>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={discardOpen}
        title="Discard new collection?"
        message="You have unsaved details in this new collection. Closing now will discard them."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        confirmTone="danger"
        onCancel={() => setDiscardOpen(false)}
        onConfirm={() => {
          setDiscardOpen(false);
          onClose();
        }}
      />
    </>
  );
}
