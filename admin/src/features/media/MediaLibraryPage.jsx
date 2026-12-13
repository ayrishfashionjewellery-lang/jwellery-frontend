import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Expand,
  ImageOff,
  LayoutGrid,
  Link2,
  List,
  Search,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Link } from 'react-router';

import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import { isSafeRenderableImageUrl, isValidHttpsImageUrl } from '../../utils/formatters.js';

import styles from './MediaLibraryPage.module.css';

const pageSize = 12;
const roles = ['primary', 'alternate', 'detail', 'scale', 'other'];
const sources = { product: 'Product', category: 'Category', collection: 'Collection' };
const statuses = { active: 'Active', draft: 'Draft', archived: 'Archived' };

function roleLabel(role) {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function hasUnlinkableId(asset, adapter) {
  if (!asset || asset.sourceType !== 'product' || asset.recordStatus === 'archived') return false;
  if (typeof adapter.unlinkProductMediaImage !== 'function') return false;
  return Boolean(
    adapter.isPreview || /^[a-f0-9]{64}$/.test(String(asset.imageId || asset.id || '')),
  );
}

function Overlay({ className, title, onClose, onKeyDown, children }) {
  const dialog = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    if (typeof element.showModal === 'function') element.showModal();
    else element.setAttribute('open', '');
    element.querySelector('button')?.focus();
    return () => {
      element.close?.();
      if (trigger?.isConnected) trigger.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className={className}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
          return;
        }
        onKeyDown?.(event);
      }}
    >
      <header className={styles.overlayHeader}>
        <h2 id={titleId}>{title}</h2>
        <button
          className={styles.iconButton}
          type="button"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      {children}
    </dialog>
  );
}

function AssetMenu({
  asset,
  canPreview,
  canPromote,
  canUnlink,
  onInspect,
  onPreview,
  onPromote,
  onUnlink,
}) {
  const openAction = (event, action) => {
    const menu = event.currentTarget.closest('details');
    menu.open = false;
    menu.querySelector('summary').focus();
    action(asset);
  };
  return (
    <details
      className={styles.menu}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && event.currentTarget.open) {
          event.preventDefault();
          event.currentTarget.open = false;
          event.currentTarget.querySelector('summary').focus();
        }
      }}
    >
      <summary className={styles.iconButton} aria-label={`Actions for ${asset.productName}`}>
        <Ellipsis size={18} aria-hidden="true" />
      </summary>
      <div className={styles.menuOptions}>
        <button type="button" onClick={(event) => openAction(event, onInspect)}>
          Inspect
        </button>
        {canPreview && (
          <button type="button" onClick={(event) => openAction(event, onPreview)}>
            Fullscreen preview
          </button>
        )}
        {canPromote && (
          <button type="button" onClick={(event) => openAction(event, onPromote)}>
            Set as primary
          </button>
        )}
        {canUnlink && (
          <button type="button" onClick={(event) => openAction(event, onUnlink)}>
            Unlink image
          </button>
        )}
      </div>
    </details>
  );
}

export default function MediaLibraryPage() {
  const adapter = useCatalogueAdapter();
  const adminPath = useAdminPath();
  const load = useCallback(
    async (signal) => {
      const [mediaRes, settingsRes] = await Promise.all([
        adapter.listMedia({}, { signal }),
        typeof adapter.getSettings === 'function'
          ? adapter.getSettings({ signal }).catch((err) => {
              if (err?.name === 'AbortError') throw err;
              return null;
            })
          : Promise.resolve(null),
      ]);
      return {
        mediaRes,
        cloudinaryUploads: settingsRes?.readiness?.cloudinaryUploads || 'unavailable',
      };
    },
    [adapter],
  );

  const { data, loading, error, reload } = useAsyncResource(load);
  const [q, setQ] = useState('');
  const [source, setSource] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [role, setRole] = useState('');
  const [view, setView] = useState('grid');
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(() => new Set());
  const [selected, setSelected] = useState(null);
  const [preview, setPreview] = useState(null);
  const [zoomed, setZoomed] = useState(false);
  const [alt, setAlt] = useState('');
  const [editRole, setEditRole] = useState('other');
  const [replaceFile, setReplaceFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [unlinkTarget, setUnlinkTarget] = useState(null);

  const [attachOpen, setAttachOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [targetsLoading, setTargetsLoading] = useState(false);
  const [targetLists, setTargetLists] = useState({ product: [], category: [], collection: [] });
  const [attachForm, setAttachForm] = useState({
    targetType: 'product',
    targetId: '',
    url: '',
    alt: '',
    role: 'alternate',
  });
  const [uploadForm, setUploadForm] = useState({
    productId: '',
    file: null,
    alt: '',
    role: 'alternate',
  });
  const [modalError, setModalError] = useState('');

  useEffect(() => {
    document.title = adminPageTitle('Media Library');
  }, []);

  const overlayOpen = Boolean(selected || preview || attachOpen || uploadOpen || unlinkTarget);
  useEffect(() => {
    if (!overlayOpen) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [overlayOpen]);

  const mediaRes = data?.mediaRes;
  const assets = Array.isArray(mediaRes) ? mediaRes : (mediaRes?.items ?? []);
  const cloudinaryVerified = data?.cloudinaryUploads === 'verified';
  const search = q.trim().toLowerCase();
  const filtered = assets.filter(
    (asset) =>
      (!source || asset.sourceType === source) &&
      (!statusFilter || asset.recordStatus === statusFilter) &&
      (!role || asset.role === role) &&
      (!search ||
        [asset.productName, asset.filename, asset.alt].some((text) =>
          text?.toLowerCase().includes(search),
        )),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * pageSize, current * pageSize);

  const canView = (asset) => isSafeRenderableImageUrl(asset.url) && !failed.has(asset.id);
  const canEdit = (asset) =>
    asset.recordStatus !== 'archived' && typeof adapter.updateMediaMetadata === 'function';
  const canPromote = (asset) =>
    asset.recordStatus !== 'archived' &&
    asset.role !== 'primary' &&
    typeof adapter.setPrimaryMedia === 'function' &&
    (canEdit(asset) || asset.sourceType === 'product');
  const canUnlink = (asset) => hasUnlinkableId(asset, adapter);
  const canReplace = (asset) =>
    cloudinaryVerified &&
    typeof adapter.replaceProductMediaImage === 'function' &&
    hasUnlinkableId(asset, adapter);

  const failedImage = (asset) =>
    setFailed((currentFailed) => new Set([...currentFailed, asset.id]));
  const openPreview = (asset) => {
    setZoomed(false);
    setPreview(asset);
  };
  const inspect = (asset) => {
    setSelected(asset);
    setAlt(asset.alt || '');
    setEditRole(asset.role || 'other');
    setReplaceFile(null);
  };
  const changeFilter = (setter) => (event) => {
    setter(event.target.value);
    setPage(1);
  };
  const closeInspector = () => {
    if (!saving) {
      setSelected(null);
      setReplaceFile(null);
    }
  };

  async function loadTargetRecords() {
    setTargetsLoading(true);
    try {
      const [prods, cats, cols] = await Promise.all([
        typeof adapter.listProducts === 'function'
          ? adapter.listProducts({ page: 1, pageSize: 48 }).catch(() => ({ items: [] }))
          : Promise.resolve({ items: [] }),
        typeof adapter.listCategories === 'function'
          ? adapter.listCategories({}).catch(() => [])
          : Promise.resolve([]),
        typeof adapter.listCollections === 'function'
          ? adapter.listCollections({}).catch(() => [])
          : Promise.resolve([]),
      ]);
      const productOpts = (prods?.items || [])
        .filter((p) => p.status !== 'archived')
        .map((p) => ({ id: p.publicId || p.id, name: p.name }));
      const categoryOpts = (Array.isArray(cats) ? cats : [])
        .filter((c) => !c.parentId && !c.parentSlug && c.status !== 'archived')
        .map((c) => ({ id: c.slug, name: c.name }));
      const collectionOpts = (Array.isArray(cols) ? cols : [])
        .filter((c) => c.status !== 'archived')
        .map((c) => ({ id: c.slug, name: c.name }));
      setTargetLists({ product: productOpts, category: categoryOpts, collection: collectionOpts });
      setAttachForm((prev) => ({
        ...prev,
        targetId:
          prev.targetId ||
          (prev.targetType === 'product'
            ? productOpts[0]?.id || ''
            : prev.targetType === 'category'
              ? categoryOpts[0]?.id || ''
              : collectionOpts[0]?.id || ''),
      }));
      setUploadForm((prev) => ({
        ...prev,
        productId: prev.productId || productOpts[0]?.id || '',
      }));
    } finally {
      setTargetsLoading(false);
    }
  }

  function openAttachModal() {
    setModalError('');
    setAttachForm({
      targetType: 'product',
      targetId: targetLists.product[0]?.id || '',
      url: '',
      alt: '',
      role: 'alternate',
    });
    setAttachOpen(true);
    loadTargetRecords();
  }

  function openUploadModal() {
    setModalError('');
    setUploadForm({
      productId: targetLists.product[0]?.id || '',
      file: null,
      alt: '',
      role: 'alternate',
    });
    setUploadOpen(true);
    loadTargetRecords();
  }

  async function save(asset, updates) {
    if (saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const result = updates
        ? await adapter.updateMediaMetadata(asset, updates)
        : await adapter.setPrimaryMedia(adapter.isPreview ? asset.id : asset);
      if (selected?.id === asset.id && result?.media) inspect(result.media);
      setNotice({
        tone: 'success',
        text: result?.isPreviewMutation
          ? 'Preview updated.'
          : updates
            ? 'Image details saved.'
            : 'Primary image updated.',
      });
      reload();
    } catch (failure) {
      setNotice({ tone: 'error', text: failure?.message || 'The image could not be updated.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleReplaceFile() {
    if (saving || !selected || !replaceFile || !alt.trim()) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await adapter.replaceProductMediaImage({
        productId: selected.productId || selected.sourceId,
        imageId: selected.imageId || selected.id,
        file: replaceFile,
        alt: alt.trim(),
        role: editRole,
      });
      const updated =
        res?.mediaGroup?.images?.[res.mediaGroup.images.length - 1] ||
        res?.mediaGroup?.images?.[0] ||
        null;
      if (updated) inspect(updated);
      else setReplaceFile(null);
      setNotice({ tone: 'success', text: 'Image file replaced.' });
      reload();
    } catch (failure) {
      setNotice({ tone: 'error', text: failure?.message || 'The image could not be replaced.' });
    } finally {
      setSaving(false);
    }
  }

  async function confirmUnlink() {
    if (saving || !unlinkTarget) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await adapter.unlinkProductMediaImage(unlinkTarget);
      if (selected?.id === unlinkTarget.id) {
        setSelected(null);
      }
      setUnlinkTarget(null);
      setNotice({
        tone: 'success',
        text: res?.isPreviewMutation
          ? 'Image unlinked in preview.'
          : 'Image unlinked from product.',
      });
      reload();
    } catch (failure) {
      setUnlinkTarget(null);
      setNotice({ tone: 'error', text: failure?.message || 'The image could not be unlinked.' });
    } finally {
      setSaving(false);
    }
  }

  async function submitAttach(event) {
    event.preventDefault();
    if (saving) return;
    const cleanUrl = attachForm.url.trim();
    const cleanAlt = attachForm.alt.trim();
    if (!attachForm.targetId) {
      setModalError('Select a target record.');
      return;
    }
    if (!isValidHttpsImageUrl(cleanUrl)) {
      setModalError('Enter a valid HTTPS image URL without query parameters.');
      return;
    }
    if (!cleanAlt) {
      setModalError('Alternative text is required.');
      return;
    }
    setSaving(true);
    setModalError('');
    try {
      const res = await adapter.attachMediaReference({
        targetType: attachForm.targetType,
        targetId: attachForm.targetId,
        url: cleanUrl,
        alt: cleanAlt,
        role: attachForm.role,
      });
      setAttachOpen(false);
      setNotice({
        tone: 'success',
        text: res?.isPreviewMutation ? 'Image attached in preview.' : 'Image URL attached.',
      });
      reload();
    } catch (failure) {
      setModalError(failure?.message || 'Unable to attach image URL.');
    } finally {
      setSaving(false);
    }
  }

  async function submitUpload(event) {
    event.preventDefault();
    if (saving) return;
    const cleanAlt = uploadForm.alt.trim();
    if (!uploadForm.productId || !uploadForm.file || !cleanAlt) {
      setModalError('Select a product, choose an image file, and enter alternative text.');
      return;
    }
    setSaving(true);
    setModalError('');
    try {
      await adapter.uploadProductMediaImage({
        productId: uploadForm.productId,
        file: uploadForm.file,
        alt: cleanAlt,
        role: uploadForm.role,
      });
      setUploadOpen(false);
      setNotice({ tone: 'success', text: 'Product image uploaded.' });
      reload();
    } catch (failure) {
      setModalError(failure?.message || 'Unable to upload image.');
    } finally {
      setSaving(false);
    }
  }

  const previewable = filtered.filter(canView);
  const previewIndex = preview ? previewable.findIndex((asset) => asset.id === preview.id) : -1;
  function stepPreview(offset) {
    const asset = previewable[previewIndex + offset];
    if (asset) openPreview(asset);
  }

  function image(asset) {
    return canView(asset) ? (
      <img
        src={asset.url}
        alt={asset.alt ?? ''}
        loading="lazy"
        decoding="async"
        onError={() => failedImage(asset)}
      />
    ) : (
      <span className={styles.unavailable}>
        <ImageOff size={18} aria-hidden="true" />
        Preview unavailable
      </span>
    );
  }

  const attachOptions = targetLists[attachForm.targetType] || [];

  return (
    <div className={styles.media}>
      <div className={styles.pageHeaderRow}>
        <header className={styles.pageHeader}>
          <h1>Media Library</h1>
          <p>Browse photography and manage image details.</p>
        </header>
        {(typeof adapter.attachMediaReference === 'function' ||
          (cloudinaryVerified && typeof adapter.uploadProductMediaImage === 'function')) && (
          <div className={styles.headerActions}>
            {typeof adapter.attachMediaReference === 'function' && (
              <button type="button" className={styles.secondaryButton} onClick={openAttachModal}>
                <Link2 size={15} aria-hidden="true" />
                Attach image URL
              </button>
            )}
            {cloudinaryVerified && typeof adapter.uploadProductMediaImage === 'function' && (
              <button type="button" className={styles.actionButton} onClick={openUploadModal}>
                <Upload size={15} aria-hidden="true" />
                Upload image
              </button>
            )}
          </div>
        )}
      </div>

      {notice && !selected && !attachOpen && !uploadOpen && (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      )}

      <section className={styles.workspace} aria-label="Asset Studio">
        <div className={styles.toolbar}>
          <label className={styles.search}>
            <Search size={17} aria-hidden="true" />
            <span className={styles.srOnly}>Search images</span>
            <input
              type="search"
              placeholder="Search images"
              value={q}
              onChange={changeFilter(setQ)}
            />
          </label>
          <label>
            <span className={styles.srOnly}>Image source</span>
            <select value={source} onChange={changeFilter(setSource)}>
              <option value="">All sources</option>
              {Object.entries(sources).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className={styles.srOnly}>Record status</span>
            <select value={statusFilter} onChange={changeFilter(setStatusFilter)}>
              <option value="">All statuses</option>
              {Object.entries(statuses).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className={styles.srOnly}>Image role</span>
            <select value={role} onChange={changeFilter(setRole)}>
              <option value="">All roles</option>
              {roles.map((key) => (
                <option key={key} value={key}>
                  {roleLabel(key)}
                </option>
              ))}
            </select>
          </label>
          <div className={styles.views} aria-label="Gallery view">
            <button
              type="button"
              className={styles.iconButton}
              aria-label="Grid view"
              aria-pressed={view === 'grid'}
              onClick={() => setView('grid')}
            >
              <LayoutGrid size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={styles.iconButton}
              aria-label="List view"
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
            >
              <List size={17} aria-hidden="true" />
            </button>
          </div>
        </div>

        {loading && <LoadingState label="Loading photography…" />}
        {!loading && error && (
          <ErrorState title="Could not load the media library" message={error} onRetry={reload} />
        )}
        {!loading && !error && !filtered.length && (
          <EmptyState
            icon={ImageOff}
            title={q || source || statusFilter || role ? 'No matching images' : 'No images yet'}
          />
        )}
        {!loading && !error && filtered.length > 0 && (
          <>
            <div className={styles.results} aria-live="polite">
              {filtered.length} {filtered.length === 1 ? 'image' : 'images'}
              {mediaRes?.partial ? ' in the loaded catalogue' : ''}
            </div>
            <ul className={view === 'grid' ? styles.grid : styles.list}>
              {visible.map((asset) => (
                <li className={styles.card} key={asset.id}>
                  <div className={styles.thumbnail}>
                    {canView(asset) ? (
                      <button
                        type="button"
                        aria-label={`Fullscreen preview of ${asset.productName}`}
                        onClick={() => openPreview(asset)}
                      >
                        {image(asset)}
                      </button>
                    ) : (
                      image(asset)
                    )}
                    {asset.role === 'primary' && <span className={styles.primary}>Primary</span>}
                  </div>
                  <div className={styles.cardBody}>
                    <button
                      className={styles.assetName}
                      type="button"
                      title={asset.productName}
                      onClick={() => inspect(asset)}
                    >
                      {asset.productName}
                    </button>
                    <span className={styles.assetSource}>
                      {sources[asset.sourceType] || 'Product'} · {roleLabel(asset.role || 'other')}
                    </span>
                  </div>
                  <AssetMenu
                    asset={asset}
                    canPreview={canView(asset)}
                    canPromote={!saving && canPromote(asset)}
                    canUnlink={!saving && canUnlink(asset)}
                    onInspect={inspect}
                    onPreview={openPreview}
                    onPromote={save}
                    onUnlink={(item) => setUnlinkTarget(item)}
                  />
                </li>
              ))}
            </ul>
            {pages > 1 && (
              <nav className={styles.pagination} aria-label="Gallery pages">
                <span>
                  Page {current} of {pages}
                </span>
                <button
                  className={styles.iconButton}
                  type="button"
                  aria-label="Previous page"
                  disabled={current === 1}
                  onClick={() => setPage(current - 1)}
                >
                  <ChevronLeft size={17} aria-hidden="true" />
                </button>
                <button
                  className={styles.iconButton}
                  type="button"
                  aria-label="Next page"
                  disabled={current === pages}
                  onClick={() => setPage(current + 1)}
                >
                  <ChevronRight size={17} aria-hidden="true" />
                </button>
              </nav>
            )}
          </>
        )}
        {mediaRes?.partial && !loading && !error && (
          <p className={styles.limit}>
            Search covers the loaded catalogue. Additional records are available in their catalogue
            pages.
          </p>
        )}
        {!loading && !error && !cloudinaryVerified && typeof adapter.getSettings === 'function' && (
          <p className={styles.limit}>
            Direct file uploads are unavailable until Cloudinary is verified. You can still attach
            approved HTTPS image URLs.
          </p>
        )}
      </section>

      {selected && (
        <Overlay title="Image details" className={styles.drawer} onClose={closeInspector}>
          <div className={styles.drawerBody}>
            <div className={styles.inspectorImage}>
              {image(selected)}
              {canView(selected) && (
                <button
                  className={styles.iconButton}
                  type="button"
                  aria-label="Open fullscreen preview"
                  onClick={() => openPreview(selected)}
                >
                  <Expand size={17} aria-hidden="true" />
                </button>
              )}
            </div>
            <h3>{selected.productName}</h3>
            <p className={styles.filename}>{selected.filename}</p>
            <Link
              to={adminPath(
                selected.sourceType === 'category'
                  ? '/categories'
                  : `/${selected.sourceType === 'collection' ? 'collections' : 'products'}/${encodeURIComponent(selected.sourceId || selected.productId)}`,
              )}
            >
              Open {sources[selected.sourceType]?.toLowerCase() || 'product'}
            </Link>
            {notice && (
              <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
                {notice.text}
              </NoticeBanner>
            )}
            {canEdit(selected) ? (
              <form
                className={styles.form}
                onSubmit={(event) => {
                  event.preventDefault();
                  if (alt.trim()) save(selected, { alt: alt.trim(), role: editRole });
                }}
              >
                <label>
                  Alternative text
                  <textarea
                    value={alt}
                    onChange={(event) => setAlt(event.target.value)}
                    maxLength={250}
                    rows={3}
                    required
                  />
                </label>
                <label>
                  Image role
                  <select value={editRole} onChange={(event) => setEditRole(event.target.value)}>
                    {roles.map((key) => (
                      <option key={key} value={key}>
                        {roleLabel(key)}
                      </option>
                    ))}
                  </select>
                </label>
                <button className={styles.save} type="submit" disabled={saving || !alt.trim()}>
                  {saving ? 'Saving…' : 'Save image details'}
                </button>
              </form>
            ) : (
              <dl className={styles.readOnly}>
                <dt>Alternative text</dt>
                <dd>{selected.alt || 'Unavailable'}</dd>
                <dt>Image role</dt>
                <dd>{roleLabel(selected.role || 'other')}</dd>
              </dl>
            )}

            {canReplace(selected) && (
              <div className={styles.drawerDivider}>
                <label className={styles.form}>
                  Replace image file
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(event) => setReplaceFile(event.target.files?.[0] || null)}
                  />
                </label>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  disabled={saving || !replaceFile || !alt.trim()}
                  onClick={handleReplaceFile}
                >
                  {saving ? 'Replacing…' : 'Replace image'}
                </button>
              </div>
            )}

            {canUnlink(selected) && (
              <div className={styles.drawerDivider}>
                <p className={styles.hintText}>
                  Unlinking removes this image reference from the product gallery without deleting
                  any external file.
                </p>
                <button
                  type="button"
                  className={styles.dangerButton}
                  disabled={saving}
                  onClick={() => setUnlinkTarget(selected)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  Unlink image
                </button>
              </div>
            )}
          </div>
        </Overlay>
      )}

      {attachOpen && (
        <Overlay
          title="Attach image URL"
          className={styles.drawer}
          onClose={() => !saving && setAttachOpen(false)}
        >
          <div className={styles.drawerBody}>
            <p className={styles.hintText}>
              Link an approved HTTPS image reference to an editable product, category, or
              collection.
            </p>
            {modalError && (
              <NoticeBanner tone="error" onDismiss={() => setModalError('')}>
                {modalError}
              </NoticeBanner>
            )}
            <form className={styles.form} onSubmit={submitAttach}>
              <label>
                Target type
                <select
                  value={attachForm.targetType}
                  onChange={(event) => {
                    const nextType = event.target.value;
                    const first = targetLists[nextType]?.[0]?.id || '';
                    setAttachForm((prev) => ({
                      ...prev,
                      targetType: nextType,
                      targetId: first,
                    }));
                  }}
                >
                  <option value="product">Product</option>
                  <option value="category">Category</option>
                  <option value="collection">Collection</option>
                </select>
              </label>
              <label>
                Target record
                <select
                  value={attachForm.targetId}
                  disabled={targetsLoading || attachOptions.length === 0}
                  onChange={(event) =>
                    setAttachForm((prev) => ({ ...prev, targetId: event.target.value }))
                  }
                >
                  {attachOptions.length === 0 ? (
                    <option value="">
                      {targetsLoading ? 'Loading records…' : 'No editable records'}
                    </option>
                  ) : (
                    attachOptions.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))
                  )}
                </select>
              </label>
              <label>
                Image URL
                <input
                  type="url"
                  placeholder="https://res.cloudinary.com/..."
                  value={attachForm.url}
                  onChange={(event) =>
                    setAttachForm((prev) => ({ ...prev, url: event.target.value }))
                  }
                  required
                />
              </label>
              <label>
                Alternative text
                <textarea
                  value={attachForm.alt}
                  maxLength={250}
                  rows={3}
                  onChange={(event) =>
                    setAttachForm((prev) => ({ ...prev, alt: event.target.value }))
                  }
                  required
                />
              </label>
              <label>
                Image role
                <select
                  value={attachForm.role}
                  onChange={(event) =>
                    setAttachForm((prev) => ({ ...prev, role: event.target.value }))
                  }
                >
                  {roles.map((key) => (
                    <option key={key} value={key}>
                      {roleLabel(key)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className={styles.save}
                type="submit"
                disabled={saving || !attachForm.targetId}
              >
                {saving ? 'Attaching…' : 'Attach image'}
              </button>
            </form>
          </div>
        </Overlay>
      )}

      {uploadOpen && cloudinaryVerified && (
        <Overlay
          title="Upload product image"
          className={styles.drawer}
          onClose={() => !saving && setUploadOpen(false)}
        >
          <div className={styles.drawerBody}>
            <p className={styles.hintText}>
              Upload a JPEG, PNG, or WebP image (up to 3 MiB) directly to Cloudinary.
            </p>
            {modalError && (
              <NoticeBanner tone="error" onDismiss={() => setModalError('')}>
                {modalError}
              </NoticeBanner>
            )}
            <form className={styles.form} onSubmit={submitUpload}>
              <label>
                Target product
                <select
                  value={uploadForm.productId}
                  disabled={targetsLoading || targetLists.product.length === 0}
                  onChange={(event) =>
                    setUploadForm((prev) => ({ ...prev, productId: event.target.value }))
                  }
                >
                  {targetLists.product.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Image file
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) =>
                    setUploadForm((prev) => ({ ...prev, file: event.target.files?.[0] || null }))
                  }
                  required
                />
              </label>
              <label>
                Alternative text
                <textarea
                  value={uploadForm.alt}
                  maxLength={250}
                  rows={3}
                  onChange={(event) =>
                    setUploadForm((prev) => ({ ...prev, alt: event.target.value }))
                  }
                  required
                />
              </label>
              <label>
                Image role
                <select
                  value={uploadForm.role}
                  onChange={(event) =>
                    setUploadForm((prev) => ({ ...prev, role: event.target.value }))
                  }
                >
                  {roles.map((key) => (
                    <option key={key} value={key}>
                      {roleLabel(key)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className={styles.save}
                type="submit"
                disabled={saving || !uploadForm.productId || !uploadForm.file}
              >
                {saving ? 'Uploading…' : 'Upload image'}
              </button>
            </form>
          </div>
        </Overlay>
      )}

      {preview && (
        <Overlay
          title={preview.productName}
          className={styles.lightbox}
          onClose={() => setPreview(null)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft' && previewIndex > 0) stepPreview(-1);
            if (event.key === 'ArrowRight' && previewIndex < previewable.length - 1) stepPreview(1);
          }}
        >
          <div className={`${styles.previewStage} ${zoomed ? styles.zoomed : ''}`}>
            {image(preview)}
          </div>
          <div className={styles.previewControls}>
            <button
              className={styles.iconButton}
              type="button"
              aria-label="Previous image"
              disabled={previewIndex <= 0}
              onClick={() => stepPreview(-1)}
            >
              <ChevronLeft size={19} aria-hidden="true" />
            </button>
            <button
              className={styles.iconButton}
              type="button"
              aria-pressed={zoomed}
              aria-label={zoomed ? 'Zoom out' : 'Zoom in'}
              onClick={() => setZoomed(!zoomed)}
            >
              {zoomed ? (
                <ZoomOut size={19} aria-hidden="true" />
              ) : (
                <ZoomIn size={19} aria-hidden="true" />
              )}
            </button>
            <button
              className={styles.iconButton}
              type="button"
              aria-label="Next image"
              disabled={previewIndex < 0 || previewIndex >= previewable.length - 1}
              onClick={() => stepPreview(1)}
            >
              <ChevronRight size={19} aria-hidden="true" />
            </button>
          </div>
        </Overlay>
      )}

      {unlinkTarget && (
        <Overlay
          title="Unlink image from product?"
          className={styles.confirmDialog}
          onClose={() => !saving && setUnlinkTarget(null)}
        >
          <div className={styles.confirmBody}>
            <p>
              Remove &ldquo;{unlinkTarget.filename}&rdquo; from {unlinkTarget.productName}? This
              updates only the product gallery link.
            </p>
            <div className={styles.confirmActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                disabled={saving}
                onClick={() => setUnlinkTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={styles.dangerButton}
                disabled={saving}
                onClick={confirmUnlink}
              >
                {saving ? 'Unlinking…' : 'Unlink image'}
              </button>
            </div>
          </div>
        </Overlay>
      )}
    </div>
  );
}
