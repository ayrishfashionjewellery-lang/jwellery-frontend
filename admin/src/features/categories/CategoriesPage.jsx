import { useCallback, useEffect, useState } from 'react';

import Badge from '../../components/ui/Badge.jsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import ui from '../../styles/adminUi.module.css';
import { isValidHttpsImageUrl, isValidSlug, toKebabSlug } from '../../utils/formatters.js';

export default function CategoriesPage() {
  const adapter = useCatalogueAdapter();
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [notice, setNotice] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [isNew, setIsNew] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [draft, setDraft] = useState(null);
  const [draftError, setDraftError] = useState('');
  const [saving, setSaving] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState(null);

  useEffect(() => {
    document.title = adminPageTitle('Categories');
  }, []);

  const fetchCategories = useCallback(
    (signal) => adapter.listCategories({ q, status: statusFilter }, { signal }),
    [adapter, q, statusFilter],
  );
  const {
    data: items,
    loading,
    error,
    reload: loadCategories,
  } = useAsyncResource(fetchCategories, []);

  const roots = items.filter((c) => !c.parentId);
  const getChildren = (parentId) => items.filter((c) => c.parentId === parentId);
  const orphanSubs = items.filter((c) => c.parentId && !roots.some((r) => r.id === c.parentId));

  const openCreate = () => {
    setIsNew(true);
    setEditingRecord(null);
    setDraftError('');
    setDraft({
      id: '',
      name: '',
      slug: '',
      parentId: '',
      description: '',
      sortOrder: 0,
      imageUrl: '',
      imageAlt: '',
      status: 'draft',
    });
    setModalOpen(true);
  };

  const openEdit = (cat) => {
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
      const payload = {
        id: draft.id,
        name: draft.name.trim(),
        slug: draft.slug.trim(),
        parentId: draft.parentId || null,
        parentSlug: draft.parentId || null,
        description: draft.description.trim(),
        sortOrder: sortInt,
        images: draft.imageUrl.trim()
          ? [
              {
                url: draft.imageUrl.trim(),
                alt: draft.imageAlt.trim() || draft.name.trim(),
                role: 'primary',
              },
            ]
          : [],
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
      loadCategories();
    } catch (err) {
      setDraftError(err?.message || 'Unable to save category.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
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
      loadCategories();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to archive category.' });
      setArchiveTarget(null);
    }
  };

  const orderedRows = [...roots.flatMap((r) => [r, ...getChildren(r.id)]), ...orphanSubs];

  return (
    <>
      <PageHeader
        eyebrow="Phase 14 Category Hierarchy"
        title="Categories &amp; Subcategories"
        description="Enforces strict two-level hierarchy: root categories (parentId: null) and scoped direct subcategories."
        actions={
          <button type="button" className={ui.btn} onClick={openCreate}>
            Add Category
          </button>
        }
      />

      {notice ? (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      ) : null}

      <section className={ui.panel}>
        <div className={ui.panelHead}>
          <div className={ui.filterBar}>
            <input
              type="search"
              className={ui.input}
              aria-label="Search categories"
              placeholder="Search name or slug…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select
              className={ui.select}
              aria-label="Filter categories by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="active">active</option>
              <option value="draft">draft</option>
              <option value="archived">archived</option>
            </select>
          </div>
          <span className={ui.subtext}>{orderedRows.length} entries</span>
        </div>

        {loading ? <LoadingState variant="table" label="Loading category hierarchy…" /> : null}
        {!loading && error ? <ErrorState message={error} onRetry={loadCategories} /> : null}
        {!loading && !error && orderedRows.length === 0 ? (
          <EmptyState title="No categories match filters" />
        ) : null}

        {!loading && !error && orderedRows.length > 0 ? (
          <div
            className={ui.tableWrap}
            tabIndex={0}
            role="region"
            aria-label="Categories hierarchy table"
          >
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">Category / Hierarchy</th>
                  <th scope="col">Slug</th>
                  <th scope="col">Level</th>
                  <th scope="col">Order</th>
                  <th scope="col">Media Ref</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {orderedRows.map((cat) => (
                  <tr key={cat.id}>
                    <td style={{ paddingInlineStart: cat.parentId ? '2rem' : undefined }}>
                      <strong>{cat.parentId ? `↳ ${cat.name}` : cat.name}</strong>
                      {cat.description ? <div className={ui.subtext}>{cat.description}</div> : null}
                    </td>
                    <td>
                      <code>{cat.slug}</code>
                    </td>
                    <td>{cat.parentId ? 'Subcategory' : 'Root Category'}</td>
                    <td className="tabular">{cat.sortOrder}</td>
                    <td>{cat.images?.length ? `${cat.images.length} ref` : 'None'}</td>
                    <td>
                      <Badge
                        tone={
                          cat.status === 'active'
                            ? 'success'
                            : cat.status === 'draft'
                              ? 'info'
                              : 'error'
                        }
                      >
                        {cat.status}
                      </Badge>
                    </td>
                    <td>
                      <div className={ui.rowActions}>
                        <button
                          type="button"
                          className={`${ui.btnSecondary} ${ui.btnSm}`}
                          disabled={cat.status === 'archived'}
                          onClick={() => openEdit(cat)}
                        >
                          Edit
                        </button>
                        {cat.status !== 'archived' ? (
                          <button
                            type="button"
                            className={`${ui.btnSecondary} ${ui.btnSm}`}
                            onClick={() => setArchiveTarget(cat)}
                          >
                            Archive
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <Modal
        open={modalOpen && Boolean(draft)}
        title={isNew ? 'Create Category / Subcategory' : `Edit ${draft?.name || ''}`}
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button type="button" className={ui.btnSecondary} onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="button" onClick={handleSave} className={ui.btn} disabled={saving}>
              {saving ? 'Saving…' : adapter.isPreview ? 'Save Category (Preview)' : 'Save Category'}
            </button>
          </>
        }
      >
        {draft ? (
          <form id="category-form" onSubmit={handleSave} style={{ display: 'grid', gap: '0.7rem' }}>
            {draftError ? <NoticeBanner tone="error">{draftError}</NoticeBanner> : null}
            <div className={ui.grid2}>
              <div className={ui.field}>
                <label htmlFor="cat-name">Name *</label>
                <input
                  id="cat-name"
                  className={ui.input}
                  value={draft.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setDraft((d) => ({ ...d, name, slug: isNew ? toKebabSlug(name) : d.slug }));
                  }}
                />
              </div>
              <div className={ui.field}>
                <label htmlFor="cat-slug">Slug *</label>
                <input
                  id="cat-slug"
                  className={ui.input}
                  value={draft.slug}
                  readOnly={!isNew && editingRecord?.status === 'active'}
                  onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
                />
              </div>
              <div className={ui.field}>
                <label htmlFor="cat-parent">Parent Root Category</label>
                <select
                  id="cat-parent"
                  className={ui.select}
                  value={draft.parentId}
                  disabled={!isNew}
                  onChange={(e) => setDraft({ ...draft, parentId: e.target.value })}
                >
                  <option value="">None (Root Category)</option>
                  {items
                    .filter((c) => !c.parentId)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                </select>
                <span className={ui.hint}>2 levels max; parentId is immutable once saved.</span>
              </div>
              <div className={ui.field}>
                <label htmlFor="cat-order">Display Order</label>
                <input
                  id="cat-order"
                  type="number"
                  min={0}
                  className={ui.input}
                  value={draft.sortOrder}
                  onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value })}
                />
              </div>
              <div className={ui.field}>
                <label htmlFor="cat-status">Status</label>
                <select
                  id="cat-status"
                  className={ui.select}
                  value={draft.status}
                  onChange={(e) => setDraft({ ...draft, status: e.target.value })}
                >
                  {isNew || editingRecord?.status === 'draft' ? (
                    <option value="draft">draft</option>
                  ) : null}
                  <option value="active">active</option>
                  <option value="archived">archived</option>
                </select>
              </div>
              <div className={ui.field}>
                <label htmlFor="cat-img">Media URL (Optional HTTPS)</label>
                <input
                  id="cat-img"
                  className={ui.input}
                  value={draft.imageUrl}
                  onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })}
                />
              </div>
              <div className={ui.field} style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="cat-desc">Description</label>
                <textarea
                  id="cat-desc"
                  className={ui.textarea}
                  value={draft.description}
                  maxLength={2000}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                />
              </div>
            </div>
          </form>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={`Archive "${archiveTarget?.name || ''}"?`}
        message="Archiving preserves referential integrity with assigned products instead of deleting taxonomy documents."
        confirmLabel={adapter.isPreview ? 'Archive Category (Preview)' : 'Archive Category'}
        confirmTone="danger"
        onCancel={() => setArchiveTarget(null)}
        onConfirm={handleConfirmArchive}
      />
    </>
  );
}
