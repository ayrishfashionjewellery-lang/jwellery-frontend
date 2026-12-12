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

export default function CollectionsPage() {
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
    document.title = adminPageTitle('Collections');
  }, []);

  const fetchCollections = useCallback(
    (signal) => adapter.listCollections({ q, status: statusFilter }, { signal }),
    [adapter, q, statusFilter],
  );
  const {
    data: items,
    loading,
    error,
    reload: loadCollections,
  } = useAsyncResource(fetchCollections, []);

  const openCreate = () => {
    setIsNew(true);
    setEditingRecord(null);
    setDraftError('');
    setDraft({
      id: '',
      name: '',
      slug: '',
      description: '',
      imageUrl: '',
      imageAlt: '',
      status: 'draft',
    });
    setModalOpen(true);
  };

  const openEdit = (col) => {
    setIsNew(false);
    setEditingRecord(col);
    setDraftError('');
    setDraft({
      id: col.id,
      name: col.name,
      slug: col.slug,
      description: col.description || '',
      imageUrl: col.images?.[0]?.url || '',
      imageAlt: col.images?.[0]?.alt || '',
      status: col.status || 'draft',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e?.preventDefault?.();
    if (saving) return;
    setDraftError('');
    if (!draft.name.trim()) {
      setDraftError('Collection name is required.');
      return;
    }
    if (!isValidSlug(draft.slug.trim())) {
      setDraftError('Slug must use lowercase letters, numbers, and hyphens only.');
      return;
    }
    if (draft.imageUrl.trim() && !isValidHttpsImageUrl(draft.imageUrl.trim())) {
      setDraftError('Campaign image URL requires HTTPS without query strings or hashes.');
      return;
    }
    try {
      setSaving(true);
      const payload = {
        id: draft.id,
        name: draft.name.trim(),
        slug: draft.slug.trim(),
        description: draft.description.trim(),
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
      const res = await adapter.saveCollection(payload, {
        isNew,
        existingCollection: editingRecord,
      });
      setModalOpen(false);
      setNotice({
        tone: res.isPreviewMutation ? 'warning' : 'success',
        text: res.isPreviewMutation
          ? `Preview Action: Collection "${payload.name}" updated in local preview memory.`
          : `Saved collection "${payload.name}".`,
      });
      loadCollections();
    } catch (err) {
      setDraftError(err?.message || 'Unable to save collection.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    try {
      const res = await adapter.archiveCollection(archiveTarget.id);
      setNotice({
        tone: res.isPreviewMutation ? 'warning' : 'success',
        text: res.isPreviewMutation
          ? `Preview Action: Collection "${archiveTarget.name}" set to status "archived".`
          : `Archived "${archiveTarget.name}".`,
      });
      setArchiveTarget(null);
      loadCollections();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to archive collection.' });
      setArchiveTarget(null);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Phase 14 Editorial Collections"
        title="Collections"
        description="Editorial groupings referenced through Product.collectionIds[] (avoiding conflicting dual lists)."
        actions={
          <button type="button" className={ui.btn} onClick={openCreate}>
            Add Collection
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
              aria-label="Search collections"
              placeholder="Search collection…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select
              className={ui.select}
              aria-label="Filter collections by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="active">active</option>
              <option value="draft">draft</option>
              <option value="archived">archived</option>
            </select>
          </div>
          <span className={ui.subtext}>{items.length} collections</span>
        </div>

        {loading ? <LoadingState variant="table" label="Loading collections…" /> : null}
        {!loading && error ? <ErrorState message={error} onRetry={loadCollections} /> : null}
        {!loading && !error && items.length === 0 ? (
          <EmptyState title="No collections found" />
        ) : null}

        {!loading && !error && items.length > 0 ? (
          <div
            className={ui.tableWrap}
            tabIndex={0}
            role="region"
            aria-label="Collections directory table"
          >
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">Collection</th>
                  <th scope="col">Slug</th>
                  <th scope="col">Linked Products</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((col) => (
                  <tr key={col.id}>
                    <td>
                      <strong>{col.name}</strong>
                      {col.description ? <div className={ui.subtext}>{col.description}</div> : null}
                    </td>
                    <td>
                      <code>{col.slug}</code>
                    </td>
                    <td className="tabular">{col.memberCount ?? 'Via Product.collections'}</td>
                    <td>
                      <Badge
                        tone={
                          col.status === 'active'
                            ? 'success'
                            : col.status === 'draft'
                              ? 'info'
                              : 'error'
                        }
                      >
                        {col.status}
                      </Badge>
                    </td>
                    <td>
                      <div className={ui.rowActions}>
                        <button
                          type="button"
                          className={`${ui.btnSecondary} ${ui.btnSm}`}
                          disabled={col.status === 'archived'}
                          onClick={() => openEdit(col)}
                        >
                          Edit
                        </button>
                        {col.status !== 'archived' ? (
                          <button
                            type="button"
                            className={`${ui.btnSecondary} ${ui.btnSm}`}
                            onClick={() => setArchiveTarget(col)}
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
        title={isNew ? 'Create Collection' : `Edit ${draft?.name || ''}`}
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button type="button" className={ui.btnSecondary} onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="button" onClick={handleSave} className={ui.btn} disabled={saving}>
              {saving
                ? 'Saving…'
                : adapter.isPreview
                  ? 'Save Collection (Preview)'
                  : 'Save Collection'}
            </button>
          </>
        }
      >
        {draft ? (
          <form
            id="collection-form"
            onSubmit={handleSave}
            style={{ display: 'grid', gap: '0.7rem' }}
          >
            {draftError ? <NoticeBanner tone="error">{draftError}</NoticeBanner> : null}
            <div className={ui.grid2}>
              <div className={ui.field}>
                <label htmlFor="col-name">Name *</label>
                <input
                  id="col-name"
                  className={ui.input}
                  value={draft.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setDraft((d) => ({ ...d, name, slug: isNew ? toKebabSlug(name) : d.slug }));
                  }}
                />
              </div>
              <div className={ui.field}>
                <label htmlFor="col-slug">Slug *</label>
                <input
                  id="col-slug"
                  className={ui.input}
                  value={draft.slug}
                  readOnly={!isNew && editingRecord?.status === 'active'}
                  onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
                />
              </div>
              <div className={ui.field}>
                <label htmlFor="col-status">Status</label>
                <select
                  id="col-status"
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
                <label htmlFor="col-img">Campaign Image URL</label>
                <input
                  id="col-img"
                  className={ui.input}
                  value={draft.imageUrl}
                  onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })}
                />
              </div>
              <div className={ui.field} style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="col-desc">Description</label>
                <textarea
                  id="col-desc"
                  className={ui.textarea}
                  value={draft.description}
                  maxLength={3000}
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
        message="Archiving hides the editorial collection without breaking Product.collectionIds references."
        confirmLabel={adapter.isPreview ? 'Archive Collection (Preview)' : 'Archive Collection'}
        confirmTone="danger"
        onCancel={() => setArchiveTarget(null)}
        onConfirm={handleConfirmArchive}
      />
    </>
  );
}
