import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';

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
import {
  deriveVariantOptionKey,
  formatInrFromPaise,
  isReservedAdditionalOptionName,
  isValidHttpsImageUrl,
  isValidSku,
  isValidStableId,
  paiseToRupeesInput,
  rupeesToPaise,
} from '../../utils/formatters.js';

export default function VariantsPage() {
  const { productId } = useParams();
  const adapter = useCatalogueAdapter();
  const adminPath = useAdminPath();

  const [notice, setNotice] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [isNewVariant, setIsNewVariant] = useState(false);
  const [draft, setDraft] = useState(null);
  const [draftError, setDraftError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    document.title = adminPageTitle('Variants Matrix');
  }, []);

  const fetchVariantsData = useCallback(
    (signal) => adapter.getProduct(productId, { signal }),
    [adapter, productId],
  );
  const {
    data: productData,
    loading,
    error,
    reload: loadData,
  } = useAsyncResource(fetchVariantsData);

  const product = productData?.product || null;
  const variants = productData?.variants || [];
  const isProductArchived = product?.status === 'archived';

  const openAddModal = () => {
    setIsNewVariant(true);
    setDraftError('');
    setDraft({
      publicId: adapter.isPreview ? `var-${Date.now().toString(36)}` : '',
      productId,
      sku: '',
      finish: '',
      size: '',
      lengthMm: '',
      otherName: '',
      otherValue: '',
      rupeesInput: '4500',
      saleEnabled: false,
      status: 'draft',
      imageUrl: '',
      imageAlt: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (variant) => {
    const firstOther = variant.options?.other?.[0] || { name: '', value: '' };
    const firstImg = variant.images?.[0] || { url: '', alt: '' };
    setIsNewVariant(false);
    setDraftError('');
    setDraft({
      publicId: variant.publicId,
      productId,
      sku: variant.sku || '',
      finish: variant.options?.finish || '',
      size: variant.options?.size || '',
      lengthMm: variant.options?.lengthMm ? String(variant.options.lengthMm) : '',
      otherName: firstOther.name || '',
      otherValue: firstOther.value || '',
      rupeesInput: paiseToRupeesInput(variant.pricePaise),
      saleEnabled: Boolean(variant.saleEnabled),
      status: variant.status || 'draft',
      imageUrl: firstImg.url || '',
      imageAlt: firstImg.alt || '',
    });
    setModalOpen(true);
  };

  const handleSaveVariant = async (e) => {
    e?.preventDefault?.();
    if (saving) return;
    setDraftError('');

    if (isNewVariant && draft.publicId.trim() && !isValidStableId(draft.publicId.trim())) {
      setDraftError('Variant publicId must contain lowercase alphanumeric characters or hyphens.');
      return;
    }

    const sku = draft.sku.trim().toUpperCase();
    if (sku && !isValidSku(sku)) {
      setDraftError('SKU must match uppercase [A-Z0-9._-] (max 80 chars).');
      return;
    }

    if (draft.otherName.trim() && isReservedAdditionalOptionName(draft.otherName)) {
      setDraftError(
        'Additional option name cannot match or prefix reserved keys: finish, size, or length.',
      );
      return;
    }

    const pricePaise = rupeesToPaise(draft.rupeesInput);
    if (pricePaise === null) {
      setDraftError('Enter a valid non-negative INR price (up to 2 decimals for paise precision).');
      return;
    }

    const parsedLength = draft.lengthMm.trim() ? Number(draft.lengthMm.trim()) : null;
    if (parsedLength !== null && (!Number.isSafeInteger(parsedLength) || parsedLength < 1)) {
      setDraftError('Length (mm) must be a positive safe integer.');
      return;
    }

    const otherList =
      draft.otherName.trim() && draft.otherValue.trim()
        ? [
            {
              name: draft.otherName.trim().toLowerCase(),
              value: draft.otherValue.trim().toLowerCase(),
            },
          ]
        : [];

    const options = {
      finish: draft.finish.trim().toLowerCase() || null,
      size: draft.size.trim().toLowerCase() || null,
      lengthMm: parsedLength,
      other: otherList,
    };

    if (draft.saleEnabled && draft.status !== 'active') {
      setDraftError('Activate variant (status: "active") before enabling saleEnabled.');
      return;
    }

    if (draft.imageUrl.trim() && !isValidHttpsImageUrl(draft.imageUrl.trim())) {
      setDraftError('Variant image URL must use HTTPS without query strings or hashes.');
      return;
    }

    const nextOptionKey = deriveVariantOptionKey(options);
    const localDup = variants.find(
      (v) =>
        deriveVariantOptionKey(v.options) === nextOptionKey &&
        (isNewVariant || v.publicId !== draft.publicId),
    );
    if (localDup) {
      setDraftError(
        `Duplicate option combination detected (${nextOptionKey}). Phase 14 enforces unique { productId, optionKey }.`,
      );
      return;
    }

    try {
      setSaving(true);
      const payload = {
        publicId: draft.publicId.trim(),
        productId,
        sku: sku || null,
        options,
        pricePaise,
        currency: 'INR',
        saleEnabled: draft.saleEnabled,
        images: draft.imageUrl.trim()
          ? [
              {
                url: draft.imageUrl.trim(),
                alt: draft.imageAlt.trim() || product?.name || 'Variant image',
                role: 'primary',
              },
            ]
          : [],
        status: draft.status,
      };
      const res = await adapter.saveVariant(payload, { isNew: isNewVariant });
      const savedId = res.variant?.publicId || payload.publicId;
      setModalOpen(false);
      setNotice({
        tone: res.isPreviewMutation ? 'warning' : 'success',
        text: res.isPreviewMutation
          ? `Preview Action: Variant "${savedId}" saved in local preview memory only. Backend validation remains authoritative.`
          : `Saved variant "${savedId}".`,
      });
      loadData();
    } catch (err) {
      setDraftError(err?.message || 'Unable to save variant.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState variant="table" label="Loading variant workspace…" />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  return (
    <>
      <PageHeader
        eyebrow="Phase 14 ProductVariant Matrix"
        title={product ? `${product.name} — Variants` : 'Variants Workspace'}
        description="Configure explicit sellable combinations. Variants are never auto-generated across cartesian option axes."
        actions={
          <div className={ui.rowActions}>
            <Link to={adminPath(`/products/${productId}`)} className={ui.btnSecondary}>
              Back to Product Editor
            </Link>
            {!isProductArchived ? (
              <button type="button" className={ui.btn} onClick={openAddModal}>
                Add Configured Variant
              </button>
            ) : null}
          </div>
        }
      />

      {isProductArchived ? (
        <NoticeBanner tone="warning" title="Archived Product (Read-Only)">
          Variants belonging to an archived product cannot be added or modified.
        </NoticeBanner>
      ) : null}

      {notice ? (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      ) : null}

      <section className={ui.panel}>
        <div className={ui.panelHead}>
          <h2 className={ui.panelTitle}>Configured Variants ({variants.length})</h2>
          <span className={ui.subtext}>
            Unique key: <code>{'{ productId, optionKey }'}</code>
          </span>
        </div>
        {variants.length === 0 ? (
          <EmptyState
            title="No explicit variants configured"
            description="Add a standard or optioned variant explicitly instead of generating invalid combinations."
            action={
              <button
                type="button"
                className={`${ui.btnSecondary} ${ui.btnSm}`}
                onClick={openAddModal}
              >
                Add Variant
              </button>
            }
          />
        ) : (
          <div
            className={ui.tableWrap}
            tabIndex={0}
            role="region"
            aria-label="Configured product variants matrix"
          >
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">publicId / SKU</th>
                  <th scope="col">Options</th>
                  <th scope="col">optionKey</th>
                  <th scope="col">Price (INR · paise)</th>
                  <th scope="col">Inventory</th>
                  <th scope="col">Sale</th>
                  <th scope="col">Status</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {variants.map((v) => (
                  <tr key={v.publicId}>
                    <td>
                      <code>{v.publicId}</code>
                      <div className={ui.subtext}>{v.sku || 'No SKU'}</div>
                    </td>
                    <td>
                      {[
                        v.options?.finish,
                        v.options?.size ? `Size ${v.options.size}` : null,
                        v.options?.lengthMm ? `${v.options.lengthMm}mm` : null,
                        ...(v.options?.other || []).map((o) => `${o.name}: ${o.value}`),
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Standard (empty options)'}
                    </td>
                    <td>
                      <code>{v.optionKey || deriveVariantOptionKey(v.options)}</code>
                    </td>
                    <td className="tabular">
                      <strong>{formatInrFromPaise(v.pricePaise)}</strong>
                      <div className={ui.subtext}>{v.pricePaise} paise</div>
                    </td>
                    <td>
                      {v.inventory ? (
                        <Badge tone={v.inventory.availableStock > 0 ? 'success' : 'error'}>
                          {v.inventory.availableStock} avail
                        </Badge>
                      ) : (
                        <Badge tone="warning">No Inventory</Badge>
                      )}
                    </td>
                    <td>
                      <Badge tone={v.saleEnabled ? 'success' : 'neutral'}>
                        {v.saleEnabled ? 'enabled' : 'off'}
                      </Badge>
                    </td>
                    <td>
                      <Badge
                        tone={
                          v.status === 'active'
                            ? 'success'
                            : v.status === 'draft'
                              ? 'info'
                              : 'error'
                        }
                      >
                        {v.status}
                      </Badge>
                    </td>
                    <td>
                      <button
                        type="button"
                        className={`${ui.btnSecondary} ${ui.btnSm}`}
                        disabled={isProductArchived}
                        onClick={() => openEditModal(v)}
                      >
                        Edit Variant
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={modalOpen && Boolean(draft)}
        title={isNewVariant ? 'Add Configured Variant' : `Edit Variant: ${draft?.publicId || ''}`}
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button type="button" className={ui.btnSecondary} onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="button" onClick={handleSaveVariant} className={ui.btn} disabled={saving}>
              {saving ? 'Saving…' : adapter.isPreview ? 'Save Variant (Preview)' : 'Save Variant'}
            </button>
          </>
        }
      >
        {draft ? (
          <form
            id="variant-editor-form"
            onSubmit={handleSaveVariant}
            style={{ display: 'grid', gap: '0.7rem' }}
          >
            {draftError ? <NoticeBanner tone="error">{draftError}</NoticeBanner> : null}

            <div className={ui.grid2}>
              <div className={ui.field}>
                <label htmlFor="var-id">Variant publicId (Optional)</label>
                <input
                  id="var-id"
                  className={ui.input}
                  value={draft.publicId}
                  readOnly={!isNewVariant}
                  placeholder="Auto-generated UUID if blank"
                  onChange={(e) => setDraft({ ...draft, publicId: e.target.value })}
                />
                <span className={ui.hint}>Opaque stable ID (no product prefix required).</span>
              </div>

              <div className={ui.field}>
                <label htmlFor="var-sku">SKU (Optional, uppercase)</label>
                <input
                  id="var-sku"
                  className={ui.input}
                  value={draft.sku}
                  placeholder="AYR-R01-YG-12"
                  onChange={(e) => setDraft({ ...draft, sku: e.target.value })}
                />
              </div>

              <div className={ui.field}>
                <label htmlFor="var-finish">Finish Option</label>
                <input
                  id="var-finish"
                  className={ui.input}
                  value={draft.finish}
                  placeholder="yellow-gold-tone"
                  onChange={(e) => setDraft({ ...draft, finish: e.target.value })}
                />
              </div>

              <div className={ui.field}>
                <label htmlFor="var-size">Size Option</label>
                <input
                  id="var-size"
                  className={ui.input}
                  value={draft.size}
                  placeholder="e.g. 12 or s/m"
                  onChange={(e) => setDraft({ ...draft, size: e.target.value })}
                />
              </div>

              <div className={ui.field}>
                <label htmlFor="var-len">Length (mm integer)</label>
                <input
                  id="var-len"
                  type="number"
                  min={1}
                  className={ui.input}
                  value={draft.lengthMm}
                  placeholder="e.g. 400"
                  onChange={(e) => setDraft({ ...draft, lengthMm: e.target.value })}
                />
              </div>

              <div className={ui.field}>
                <label htmlFor="var-price">Price (INR ₹) *</label>
                <input
                  id="var-price"
                  className={ui.input}
                  value={draft.rupeesInput}
                  onChange={(e) => setDraft({ ...draft, rupeesInput: e.target.value })}
                />
                <span className={ui.hint}>
                  Integer conversion:{' '}
                  <code>
                    {rupeesToPaise(draft.rupeesInput) !== null
                      ? `${rupeesToPaise(draft.rupeesInput)} paise`
                      : 'Invalid INR amount'}
                  </code>
                </span>
              </div>

              <div className={ui.field}>
                <label htmlFor="var-other-name">Additional Option Name</label>
                <input
                  id="var-other-name"
                  className={ui.input}
                  value={draft.otherName}
                  placeholder="e.g. clasp"
                  onChange={(e) => setDraft({ ...draft, otherName: e.target.value })}
                />
              </div>

              <div className={ui.field}>
                <label htmlFor="var-other-val">Additional Option Value</label>
                <input
                  id="var-other-val"
                  className={ui.input}
                  value={draft.otherValue}
                  placeholder="e.g. lobster"
                  onChange={(e) => setDraft({ ...draft, otherValue: e.target.value })}
                />
              </div>

              <div className={ui.field}>
                <label htmlFor="var-status">Status</label>
                <select
                  id="var-status"
                  className={ui.select}
                  value={draft.status}
                  onChange={(e) => {
                    const nextStatus = e.target.value;
                    setDraft({
                      ...draft,
                      status: nextStatus,
                      saleEnabled: nextStatus === 'active' ? draft.saleEnabled : false,
                    });
                  }}
                >
                  {isNewVariant || draft.status === 'draft' ? (
                    <option value="draft">draft</option>
                  ) : null}
                  <option value="active">active</option>
                  <option value="archived">archived</option>
                </select>
              </div>

              <div className={ui.field}>
                <label htmlFor="var-sale">Sale Eligibility</label>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    minHeight: '2.25rem',
                    fontWeight: 400,
                  }}
                >
                  <input
                    id="var-sale"
                    type="checkbox"
                    checked={draft.saleEnabled}
                    disabled={draft.status !== 'active'}
                    onChange={(e) => setDraft({ ...draft, saleEnabled: e.target.checked })}
                  />
                  <span>saleEnabled</span>
                </label>
              </div>

              <div className={ui.field} style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="var-img">Variant-Specific Primary Image URL (Optional HTTPS)</label>
                <input
                  id="var-img"
                  className={ui.input}
                  value={draft.imageUrl}
                  placeholder="https://..."
                  onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })}
                />
              </div>
            </div>
          </form>
        ) : null}
      </Modal>
    </>
  );
}
