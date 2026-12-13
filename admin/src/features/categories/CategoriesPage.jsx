import { useCallback, useEffect, useState } from 'react';

import { ConfirmDialog, Modal } from '../../components/ui/Modal.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import ui from '../../styles/adminUi.module.css';
import { isValidHttpsImageUrl, isValidSlug, toKebabSlug } from '../../utils/formatters.js';

import CategoryWorkspace, { CategoriesHeader } from './CategoryWorkspace.jsx';
import styles from './CategoriesPage.module.css';

export default function CategoriesPage() {
  const adapter = useCatalogueAdapter();
  const [notice, setNotice] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [isNew, setIsNew] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [draft, setDraft] = useState(null);
  const [draftError, setDraftError] = useState('');
  const [saving, setSaving] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [slugEdited, setSlugEdited] = useState(false);
  const [categoryType, setCategoryType] = useState('root');
  const [archiveTarget, setArchiveTarget] = useState(null);

  useEffect(() => {
    document.title = adminPageTitle('Categories');
  }, []);

  const fetchCategories = useCallback(
    (signal) => adapter.listCategories({}, { signal, requireComplete: true }),
    [adapter],
  );
  const {
    data: items,
    loading,
    error,
    reload: loadCategories,
  } = useAsyncResource(fetchCategories, []);

  const fetchCounts = useCallback(
    (signal) => adapter.getPublishedCategoryCounts?.({ signal }) ?? null,
    [adapter],
  );
  const { data: counts, error: countError, reload: loadCounts } = useAsyncResource(fetchCounts);
  const reload = () => {
    loadCategories();
    loadCounts();
  };
  const roots = items.filter((row) => !row.parentId && row.status !== 'archived');

  const openCreate = (parent) => {
    setCategoryType(parent ? 'sub' : 'root');
    setSlugEdited(false);
    setIsNew(true);
    setEditingRecord(null);
    setDraftError('');
    setDraft({
      id: '',
      name: '',
      slug: '',
      parentId: parent?.id || '',
      description: '',
      sortOrder: 0,
      imageUrl: '',
      imageAlt: '',
      status: 'draft',
    });
    setModalOpen(true);
  };

  const openEdit = (cat) => {
    setCategoryType(cat.parentId ? 'sub' : 'root');
    setSlugEdited(true);
    setIsNew(false);
    setEditingRecord(cat);
    setDraftError('');
    setDraft({
      id: cat.id,
      name: cat.name,
      slug: cat.slug,
      parentId: cat.parentId || '',
      description: cat.description || '',
      sortOrder: cat.sortOrder ?? 0,
      imageUrl: cat.images?.[0]?.url || '',
      imageAlt: cat.images?.[0]?.alt || '',
      status: cat.status || 'draft',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e?.preventDefault?.();
    if (saving) return;
    setDraftError('');
    if (!draft.name.trim()) {
      setDraftError('Category name is required.');
      return;
    }
    if (categoryType === 'sub' && !draft.parentId) {
      setDraftError('Choose a parent category.');
      return;
    }
    if (!isValidSlug(draft.slug.trim())) {
      setDraftError('Slug must use lowercase letters, numbers, and hyphens only.');
      return;
    }
    if (draft.imageUrl.trim() && !isValidHttpsImageUrl(draft.imageUrl.trim())) {
      setDraftError('Media URL requires HTTPS without query strings or hashes.');
      return;
    }
    const sortInt = Number(draft.sortOrder);
    if (!Number.isSafeInteger(sortInt) || sortInt < 0) {
      setDraftError('Display order must be a non-negative integer.');
      return;
    }

    try {
      setSaving(true);
      const previousImages = editingRecord?.images ?? [];
      const firstImage = previousImages[0];
      const imageUrl = draft.imageUrl.trim();
      const images = imageUrl
        ? [
            {
              url: imageUrl,
              alt: draft.imageAlt.trim() || draft.name.trim(),
              role: firstImage?.role || 'primary',
            },
            ...previousImages.slice(1),
          ]
        : previousImages.slice(1);
      const payload = {
        id: draft.id,
        name: draft.name.trim(),
        slug: draft.slug.trim(),
        parentId: draft.parentId || null,
        parentSlug: draft.parentId || null,
        description: draft.description.trim(),
        sortOrder: sortInt,
        images,
        status: draft.status,
      };
      const res = await adapter.saveCategory(payload, { isNew, existingCategory: editingRecord });
      setModalOpen(false);
      setNotice({
        tone: res.isPreviewMutation ? 'warning' : 'success',
        text: res.isPreviewMutation
          ? `Preview Action: Category "${payload.name}" updated locally only.`
          : `Saved category "${payload.name}".`,
      });
      reload();
    } catch (err) {
      if (err?.savedDraft?.id) {
        openEdit(err.savedDraft);
        reload();
      }
      const rawMsg = err?.message || '';
      const friendly = rawMsg.includes('Activate the parent category first')
        ? 'Publish or activate the parent category before activating this subcategory.'
        : rawMsg.includes('parent category is archived')
          ? 'Cannot add or modify a subcategory under an archived parent category.'
          : rawMsg || 'Unable to save category.';
      setDraftError(friendly);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget || archiving) return;
    setArchiving(true);
    try {
      const res = await adapter.archiveCategory(archiveTarget.id, {
        parentSlug: archiveTarget.parentSlug || archiveTarget.parentId || '',
      });
      setNotice({
        tone: res.isPreviewMutation ? 'warning' : 'success',
        text: res.isPreviewMutation
          ? `Preview Action: Category "${archiveTarget.name}" set to status "archived".`
          : `Archived "${archiveTarget.name}".`,
      });
      setArchiveTarget(null);
      reload();
    } catch (err) {
      const isConflict =
        err?.code === 'CATALOGUE_CONFLICT' ||
        err?.status === 409 ||
        /dependent catalogue records/i.test(err?.message || '');
      const text = isConflict
        ? archiveTarget.parentId || archiveTarget.parentSlug
          ? `"${archiveTarget.name}" cannot be archived while active or draft products are assigned to it. Move or archive those products first.`
          : `"${archiveTarget.name}" cannot be archived while it still has active or draft subcategories or assigned products. Move or archive those first.`
        : err?.message || 'Unable to archive category.';
      setNotice({ tone: 'error', text });
      setArchiveTarget(null);
    } finally {
      setArchiving(false);
    }
  };

  return (
    <div className={styles.workspace}>
      <CategoriesHeader onAdd={openCreate} />
      {notice && (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      )}
      <CategoryWorkspace
        items={items}
        counts={countError ? null : counts}
        loading={loading}
        error={error}
        reload={reload}
        onAdd={openCreate}
        onEdit={openEdit}
        onArchive={setArchiveTarget}
      />

      <Modal
        open={modalOpen && Boolean(draft)}
        title={
          isNew
            ? categoryType === 'sub'
              ? 'Add subcategory'
              : 'Add category'
            : `Edit ${draft?.name || ''}`
        }
        onClose={() => {
          if (!saving) setModalOpen(false);
        }}
        footer={
          <>
            <button
              type="button"
              className={ui.btnSecondary}
              onClick={() => setModalOpen(false)}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" form="category-form" className={ui.btn} disabled={saving}>
              {saving ? 'Saving…' : adapter.isPreview ? 'Save category (preview)' : 'Save category'}
            </button>
          </>
        }
      >
        {draft ? (
          <form id="category-form" onSubmit={handleSave} className={styles.form}>
            {draftError ? <NoticeBanner tone="error">{draftError}</NoticeBanner> : null}
            <label>
              Category name
              <input
                className={ui.input}
                required
                maxLength={180}
                value={draft.name}
                onChange={(event) => {
                  const name = event.target.value;
                  setDraft((current) => ({
                    ...current,
                    name,
                    slug: isNew && !slugEdited ? toKebabSlug(name) : current.slug,
                  }));
                }}
              />
            </label>
            <label>
              Category type
              <select
                className={ui.select}
                value={categoryType}
                disabled={!isNew}
                onChange={(event) => {
                  const type = event.target.value;
                  setCategoryType(type);
                  setDraft((current) => ({ ...current, parentId: '' }));
                }}
              >
                <option value="root">Main category</option>
                <option value="sub">Subcategory</option>
              </select>
            </label>
            {categoryType === 'sub' && (
              <label>
                Parent category
                <select
                  className={ui.select}
                  value={draft.parentId}
                  required
                  disabled={!isNew}
                  onChange={(event) => setDraft({ ...draft, parentId: event.target.value })}
                >
                  <option value="">Choose a parent category</option>
                  {[
                    ...roots,
                    ...items.filter(
                      (row) =>
                        row.id === draft.parentId && !roots.some((root) => root.id === row.id),
                    ),
                  ].map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Description
              <textarea
                className={ui.textarea}
                value={draft.description}
                maxLength={2000}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              />
            </label>
            <label>
              Category image URL
              <input
                className={ui.input}
                value={draft.imageUrl}
                onChange={(event) => setDraft({ ...draft, imageUrl: event.target.value })}
                placeholder="https://"
              />
            </label>
            <label>
              Publication status
              <select
                className={ui.select}
                value={draft.status}
                onChange={(event) => setDraft({ ...draft, status: event.target.value })}
              >
                {(isNew || editingRecord?.status === 'draft') && (
                  <option value="draft">Draft</option>
                )}
                <option value="active">Active</option>
              </select>
            </label>
            <details className={styles.advanced}>
              <summary>Advanced settings</summary>
              <label>
                URL slug
                <input
                  className={ui.input}
                  maxLength={160}
                  value={draft.slug}
                  readOnly={!isNew && editingRecord?.status === 'active'}
                  onChange={(event) => {
                    setSlugEdited(true);
                    setDraft({ ...draft, slug: event.target.value });
                  }}
                />
              </label>
              <label>
                Display order
                <input
                  className={ui.input}
                  type="number"
                  min="0"
                  value={draft.sortOrder}
                  onChange={(event) => setDraft({ ...draft, sortOrder: event.target.value })}
                />
              </label>
              <label>
                Image description
                <input
                  className={ui.input}
                  maxLength={250}
                  value={draft.imageAlt}
                  onChange={(event) => setDraft({ ...draft, imageAlt: event.target.value })}
                />
              </label>
            </details>
          </form>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={`Archive "${archiveTarget?.name || ''}"?`}
        message="An archived category is hidden from the storefront. Categories still used by products or active subcategories cannot be archived."
        confirmLabel={adapter.isPreview ? 'Archive Category (Preview)' : 'Archive Category'}
        confirmTone="danger"
        onCancel={() => {
          if (!archiving) setArchiveTarget(null);
        }}
        onConfirm={handleConfirmArchive}
      />
    </div>
  );
}
