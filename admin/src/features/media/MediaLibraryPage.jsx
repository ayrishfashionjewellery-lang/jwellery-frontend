import { useCallback, useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { Link } from 'react-router';

import Badge from '../../components/ui/Badge.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import ui from '../../styles/adminUi.module.css';
import { isSafeRenderableImageUrl } from '../../utils/formatters.js';

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '—';
  return `${Math.round(bytes / 1024)} KB`;
}

export default function MediaLibraryPage() {
  const adapter = useCatalogueAdapter();
  const adminPath = useAdminPath();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [provenance, setProvenance] = useState('');
  const [notice, setNotice] = useState(null);
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [failedAssets, setFailedAssets] = useState(() => new Set());

  useEffect(() => {
    document.title = adminPageTitle('Media Library');
  }, []);

  const fetchMedia = useCallback(
    (signal) => adapter.listMedia({ q, role, provenance }, { signal }),
    [adapter, q, role, provenance],
  );
  const { data: items, loading, error, reload: loadMedia } = useAsyncResource(fetchMedia, []);

  const handleSetPrimary = async (asset) => {
    try {
      const res = await adapter.setPrimaryMedia(adapter.isPreview ? asset.id : asset);
      setNotice({
        tone: res.isPreviewMutation ? 'warning' : 'success',
        text: res.isPreviewMutation
          ? `Preview Action: Marked "${asset.filename}" as primary preview selection for ${asset.productName}.`
          : 'Primary image updated.',
      });
      loadMedia();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to update primary image.' });
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="CatalogueFields Image Manifest"
        title="Media Library"
        description="Isolated manifest preview workspace tracking image dimensions, quality thresholds, alternative text, and conceptual vs verified status."
      />

      <NoticeBanner tone="info">
        Cloud uploads (Cloudinary) are not integrated in Phase 18A, and staged campaign photography
        is referenced only as manifest metadata rather than copied into live storefront assets.
      </NoticeBanner>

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
              aria-label="Search media assets"
              placeholder="Search product, filename, alt text…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select
              className={ui.select}
              aria-label="Filter by image role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="">All Roles</option>
              <option value="primary">primary</option>
              <option value="alternate">alternate</option>
              <option value="detail">detail</option>
              <option value="scale">scale</option>
            </select>
            <select
              className={ui.select}
              aria-label="Filter by provenance"
              value={provenance}
              onChange={(e) => setProvenance(e.target.value)}
            >
              <option value="">All Provenance</option>
              <option value="external_ref">Catalogue Media Ref</option>
              <option value="conceptual">Conceptual Representation</option>
              <option value="unverified_seed">Unverified Seed Asset</option>
            </select>
            {q || role || provenance ? (
              <button
                type="button"
                className={`${ui.btnSecondary} ${ui.btnSm}`}
                onClick={() => {
                  setQ('');
                  setRole('');
                  setProvenance('');
                }}
              >
                Clear Filters
              </button>
            ) : null}
          </div>
          <span className={ui.subtext}>
            <strong className="tabular">{items.length}</strong> asset entries
          </span>
        </div>

        {loading ? <LoadingState variant="cards" label="Loading media manifest…" /> : null}
        {!loading && error ? <ErrorState message={error} onRetry={loadMedia} /> : null}
        {!loading && !error && items.length === 0 ? (
          <EmptyState
            title="No media entries match filters"
            action={
              q || role || provenance ? (
                <button
                  type="button"
                  className={`${ui.btnSecondary} ${ui.btnSm}`}
                  onClick={() => {
                    setQ('');
                    setRole('');
                    setProvenance('');
                  }}
                >
                  Clear Filters
                </button>
              ) : null
            }
          />
        ) : null}

        {!loading && !error && items.length > 0 ? (
          <div className={`${ui.panelBody} ${ui.mediaGrid}`}>
            {items.map((item) => {
              const showImage = isSafeRenderableImageUrl(item.url) && !failedAssets.has(item.id);
              return (
                <article key={item.id} className={ui.mediaCard}>
                  <div className={ui.mediaPreview}>
                    {showImage ? (
                      <img
                        src={item.url}
                        alt={item.alt}
                        className={ui.thumbImg}
                        onError={() =>
                          setFailedAssets((prev) => {
                            const next = new Set(prev);
                            next.add(item.id);
                            return next;
                          })
                        }
                      />
                    ) : (
                      <div className={ui.mediaFallback}>
                        <ImageOff size={18} strokeWidth={1.5} aria-hidden="true" />
                        <div
                          style={{
                            fontWeight: 600,
                            fontSize: '0.8125rem',
                            color: 'var(--color-charcoal)',
                          }}
                        >
                          {item.dimensions || 'Preview unavailable'}
                        </div>
                        <div className={ui.subtext}>{item.filename}</div>
                      </div>
                    )}
                  </div>
                  <div className={ui.mediaBody}>
                    <strong>{item.productName}</strong>
                    <div className={ui.subtext}>
                      {item.dimensions ? `${item.dimensions} · ` : ''}
                      {item.fileSizeBytes ? `${formatBytes(item.fileSizeBytes)} · ` : ''}
                      role: {item.role}
                    </div>
                    <div className={ui.badgeWrap}>
                      {item.qualityStatus === 'zoom_ready' ? (
                        <Badge tone="success">Desktop Zoom Ready</Badge>
                      ) : item.qualityStatus === 'external_origin' ? (
                        <Badge tone="info">HTTPS Ref</Badge>
                      ) : (
                        <Badge tone="warning">Mobile Only (&lt; 2000px)</Badge>
                      )}
                      <Badge tone={item.provenance === 'conceptual' ? 'info' : 'neutral'}>
                        {item.provenance === 'conceptual'
                          ? 'Conceptual Only'
                          : item.provenance === 'external_ref'
                            ? 'Catalogue Media Ref'
                            : 'Unverified Seed'}
                      </Badge>
                      {item.isPrimaryForProduct ? <Badge tone="success">Primary</Badge> : null}
                    </div>
                    <p className={ui.subtext}>Alt: {item.alt}</p>
                    <div className={`${ui.rowActions} ${ui.mediaActions}`}>
                      <button
                        type="button"
                        className={`${ui.btnSecondary} ${ui.btnSm}`}
                        onClick={() => setSelectedAsset(item)}
                      >
                        Inspect
                      </button>
                      {!item.isPrimaryForProduct ? (
                        <button
                          type="button"
                          className={`${ui.btnSecondary} ${ui.btnSm}`}
                          onClick={() => handleSetPrimary(item)}
                        >
                          Set Primary
                        </button>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}
      </section>

      <Modal
        open={Boolean(selectedAsset)}
        title={selectedAsset ? `Media Record: ${selectedAsset.productName}` : ''}
        onClose={() => setSelectedAsset(null)}
      >
        {selectedAsset ? (
          <div style={{ display: 'grid', gap: '0.65rem', fontSize: '0.8125rem' }}>
            {isSafeRenderableImageUrl(selectedAsset.url) && !failedAssets.has(selectedAsset.id) ? (
              <div
                style={{
                  maxHeight: '14rem',
                  aspectRatio: '3 / 4',
                  justifySelf: 'start',
                  border: '1px solid var(--color-border-subtle)',
                  overflow: 'hidden',
                }}
              >
                <img src={selectedAsset.url} alt={selectedAsset.alt} className={ui.thumbImg} />
              </div>
            ) : null}
            <div>
              <strong>Filename:</strong> <code>{selectedAsset.filename}</code>
            </div>
            {selectedAsset.url ? (
              <div className={ui.kvValue}>
                <strong>URL:</strong> <code>{selectedAsset.url}</code>
              </div>
            ) : null}
            <div>
              <strong>Dimensions:</strong> {selectedAsset.dimensions || 'External origin'}
            </div>
            <div>
              <strong>Size:</strong> {formatBytes(selectedAsset.fileSizeBytes)}
            </div>
            <div>
              <strong>Alt Text:</strong> {selectedAsset.alt}
            </div>
            {selectedAsset.productId ? (
              <div>
                <Link
                  to={adminPath(`/products/${selectedAsset.productId}`)}
                  className={ui.inlineActionLink}
                >
                  Open Associated Product
                </Link>
              </div>
            ) : null}
            {selectedAsset.notes ? (
              <div>
                <strong>Notes:</strong> {selectedAsset.notes}
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </>
  );
}
