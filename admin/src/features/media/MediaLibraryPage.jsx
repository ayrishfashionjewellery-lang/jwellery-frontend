import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Expand,
  ImageOff,
  LayoutGrid,
  List,
  Search,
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
import { isSafeRenderableImageUrl } from '../../utils/formatters.js';

import styles from './MediaLibraryPage.module.css';

const pageSize = 12;
const roles = ['primary', 'alternate', 'detail', 'scale', 'other'];
const sources = { product: 'Product', category: 'Category', collection: 'Collection' };

function roleLabel(role) {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function Overlay({ className, title, onClose, onKeyDown, children }) {
  const dialog = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (typeof element.showModal === 'function') element.showModal();
    else element.setAttribute('open', '');
    element.querySelector('button')?.focus();
    return () => {
      element.close?.();
      document.body.style.overflow = overflow;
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
      onKeyDown={onKeyDown}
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

function AssetMenu({ asset, canPreview, canPromote, onInspect, onPreview, onPromote }) {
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
      </div>
    </details>
  );
}

export default function MediaLibraryPage() {
  const adapter = useCatalogueAdapter();
  const adminPath = useAdminPath();
  const load = useCallback((signal) => adapter.listMedia({}, { signal }), [adapter]);
  const { data, loading, error, reload } = useAsyncResource(load);
  const [q, setQ] = useState('');
  const [source, setSource] = useState('');
  const [role, setRole] = useState('');
  const [view, setView] = useState('grid');
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(() => new Set());
  const [selected, setSelected] = useState(null);
  const [preview, setPreview] = useState(null);
  const [zoomed, setZoomed] = useState(false);
  const [alt, setAlt] = useState('');
  const [editRole, setEditRole] = useState('other');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    document.title = adminPageTitle('Media Library');
  }, []);

  const assets = Array.isArray(data) ? data : (data?.items ?? []);
  const search = q.trim().toLowerCase();
  const filtered = assets.filter(
    (asset) =>
      (!source || asset.sourceType === source) &&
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
  };
  const changeFilter = (setter) => (event) => {
    setter(event.target.value);
    setPage(1);
  };
  const closeInspector = () => {
    if (!saving) setSelected(null);
  };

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

  return (
    <div className={styles.media}>
      <header className={styles.pageHeader}>
        <h1>Media Library</h1>
        <p>Browse photography and manage image details.</p>
      </header>
      {notice && !selected && (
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
            title={q || source || role ? 'No matching images' : 'No images yet'}
          />
        )}
        {!loading && !error && filtered.length > 0 && (
          <>
            <div className={styles.results} aria-live="polite">
              {filtered.length} {filtered.length === 1 ? 'image' : 'images'}
              {data?.partial ? ' in the loaded catalogue' : ''}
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
                    onInspect={inspect}
                    onPreview={openPreview}
                    onPromote={save}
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
        {data?.partial && !loading && !error && (
          <p className={styles.limit}>
            Search covers the loaded catalogue. Additional records are available in their catalogue
            pages.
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
    </div>
  );
}
