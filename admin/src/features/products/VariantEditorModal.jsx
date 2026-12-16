import { useState } from 'react';

import { Modal } from '../../components/ui/Modal.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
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

function buildInitialDraft({ productId, variant, isNew, isPreview }) {
  if (isNew || !variant) {
    return {
      publicId: isPreview ? `var-${Date.now().toString(36)}` : '',
      productId,
      sku: '',
      finish: '',
      size: '',
      lengthMm: '',
      otherName: '',
      otherValue: '',
      rupeesInput: '4500',
      saleEnabled: false,
      stockPolicy: 'confirm_on_order',
      status: 'draft',
      imageUrl: '',
      imageAlt: '',
    };
  }
  const firstOther = variant.options?.other?.[0] || { name: '', value: '' };
  const firstImg = variant.images?.[0] || { url: '', alt: '' };
  return {
    publicId: variant.publicId || variant.id || '',
    productId,
    sku: variant.sku || '',
    finish: variant.options?.finish || '',
    size: variant.options?.size || '',
    lengthMm: variant.options?.lengthMm ? String(variant.options.lengthMm) : '',
    otherName: firstOther.name || '',
    otherValue: firstOther.value || '',
    rupeesInput: paiseToRupeesInput(variant.pricePaise),
    saleEnabled: Boolean(variant.saleEnabled),
    stockPolicy:
      variant.stockPolicy === 'tracked' || variant.stockPolicy === 'confirm_on_order'
        ? variant.stockPolicy
        : 'tracked',
    status: variant.status || 'draft',
    imageUrl: firstImg.url || '',
    imageAlt: firstImg.alt || '',
  };
}

export default function VariantEditorModal({
  open,
  productId,
  productName = '',
  variant = null,
  variants = [],
  isNew = false,
  adapter,
  onClose,
  onSaved,
}) {
  const [draft, setDraft] = useState(() =>
    buildInitialDraft({
      productId,
      variant,
      isNew,
      isPreview: Boolean(adapter?.isPreview),
    }),
  );
  const [draftError, setDraftError] = useState('');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const isArchived = !isNew && variant?.status === 'archived';
  const parsedPaise = rupeesToPaise(draft.rupeesInput);

  const handleSaveVariant = async (e) => {
    e?.preventDefault?.();
    if (saving || isArchived) return;
    setDraftError('');

    if (isNew && draft.publicId.trim() && !isValidStableId(draft.publicId.trim())) {
      setDraftError('Variant identifier must use lowercase letters, numbers, and hyphens only.');
      return;
    }

    const sku = draft.sku.trim().toUpperCase();
    if (sku && !isValidSku(sku)) {
      setDraftError('SKU may use uppercase letters, numbers, dots, underscores, or hyphens.');
      return;
    }

    if (draft.otherName.trim() && isReservedAdditionalOptionName(draft.otherName)) {
      setDraftError(
        'Additional option name cannot match or prefix reserved keys: finish, size, or length.',
      );
      return;
    }

    if (parsedPaise === null) {
      setDraftError('Enter a valid non-negative INR price (up to 2 decimal places).');
      return;
    }

    const parsedLength = draft.lengthMm.trim() ? Number(draft.lengthMm.trim()) : null;
    if (parsedLength !== null && (!Number.isSafeInteger(parsedLength) || parsedLength < 1)) {
      setDraftError('Length (mm) must be a positive whole number.');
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
      setDraftError('Set the variant status to Active before enabling it for sale.');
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
        (isNew || (v.publicId || v.id) !== draft.publicId),
    );
    if (localDup) {
      setDraftError('Duplicate option combination detected for this product.');
      return;
    }

    try {
      setSaving(true);
      const payload = {
        publicId: draft.publicId.trim(),
        productId,
        sku: sku || null,
        options,
        pricePaise: parsedPaise,
        currency: 'INR',
        saleEnabled: draft.saleEnabled,
        stockPolicy: draft.stockPolicy === 'tracked' ? 'tracked' : 'confirm_on_order',
        images: draft.imageUrl.trim()
          ? [
              {
                url: draft.imageUrl.trim(),
                alt: draft.imageAlt.trim() || productName || 'Variant image',
                role: 'primary',
              },
            ]
          : [],
        status: draft.status,
      };
      const res = await adapter.saveVariant(payload, { isNew });
      onSaved?.(res, payload);
    } catch (err) {
      setDraftError(err?.message || 'Unable to save variant.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={isNew ? 'Add Variant' : `Edit Variant${draft.sku ? `: ${draft.sku}` : ''}`}
      onClose={() => {
        if (!saving) onClose();
      }}
      footer={
        <>
          <button type="button" className={ui.btnSecondary} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          {!isArchived ? (
            <button type="submit" form="variant-editor-form" className={ui.btn} disabled={saving}>
              {saving ? 'Saving…' : adapter?.isPreview ? 'Save Variant (Preview)' : 'Save Variant'}
            </button>
          ) : null}
        </>
      }
    >
      <form
        id="variant-editor-form"
        onSubmit={handleSaveVariant}
        style={{ display: 'grid', gap: '0.75rem' }}
      >
        {isArchived ? (
          <NoticeBanner tone="info">
            Archived variants are read-only and cannot be modified.
          </NoticeBanner>
        ) : null}
        {draftError ? <NoticeBanner tone="error">{draftError}</NoticeBanner> : null}

        <div className={ui.grid2}>
          <div className={ui.field}>
            <label htmlFor="var-price">Price (INR ₹) *</label>
            <input
              id="var-price"
              className={ui.input}
              readOnly={isArchived}
              value={draft.rupeesInput}
              onChange={(e) => setDraft({ ...draft, rupeesInput: e.target.value })}
            />
            <span className={ui.hint}>
              {parsedPaise !== null
                ? `Formatted price: ${formatInrFromPaise(parsedPaise)}`
                : 'Enter a valid rupee amount'}
            </span>
          </div>

          <div className={ui.field}>
            <label htmlFor="var-sku">SKU (Optional)</label>
            <input
              id="var-sku"
              className={ui.input}
              readOnly={isArchived}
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
              readOnly={isArchived}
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
              readOnly={isArchived}
              value={draft.size}
              placeholder="e.g. 12 or s/m"
              onChange={(e) => setDraft({ ...draft, size: e.target.value })}
            />
          </div>

          <div className={ui.field}>
            <label htmlFor="var-len">Length (mm)</label>
            <input
              id="var-len"
              type="number"
              min={1}
              className={ui.input}
              readOnly={isArchived}
              value={draft.lengthMm}
              placeholder="e.g. 400"
              onChange={(e) => setDraft({ ...draft, lengthMm: e.target.value })}
            />
          </div>

          <div className={ui.field}>
            <label htmlFor="var-status">Status</label>
            <select
              id="var-status"
              className={ui.select}
              disabled={isArchived}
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
              {isNew || variant?.status === 'draft' ? <option value="draft">Draft</option> : null}
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </div>

          <div className={ui.field} style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="var-sale">Storefront Sale Status</label>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                minHeight: '2.25rem',
                fontWeight: 400,
              }}
            >
              <input
                id="var-sale"
                type="checkbox"
                checked={draft.saleEnabled}
                disabled={isArchived || draft.status !== 'active'}
                onChange={(e) => setDraft({ ...draft, saleEnabled: e.target.checked })}
              />
              <span>Available for sale (requires Active status)</span>
            </label>
          </div>

          <div className={ui.field} style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="var-stock-policy">Stock policy</label>
            <select
              id="var-stock-policy"
              className={ui.select}
              disabled={isArchived}
              value={draft.stockPolicy}
              onChange={(e) => setDraft({ ...draft, stockPolicy: e.target.value })}
            >
              <option value="confirm_on_order">Confirm on order (no pre-allocated stock)</option>
              <option value="tracked">Tracked inventory (requires available stock)</option>
            </select>
          </div>

          <div className={ui.field} style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="var-img">Variant Image URL (Optional HTTPS)</label>
            <input
              id="var-img"
              className={ui.input}
              readOnly={isArchived}
              value={draft.imageUrl}
              placeholder="https://..."
              onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })}
            />
          </div>
        </div>

        <details
          style={{ borderTop: '1px solid var(--color-border-subtle)', paddingTop: '0.6rem' }}
        >
          <summary style={{ cursor: 'pointer', fontSize: '0.8125rem', fontWeight: 500 }}>
            Additional options &amp; identifier
          </summary>
          <div className={ui.grid2} style={{ marginTop: '0.6rem' }}>
            <div className={ui.field}>
              <label htmlFor="var-other-name">Additional Option Name</label>
              <input
                id="var-other-name"
                className={ui.input}
                readOnly={isArchived}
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
                readOnly={isArchived}
                value={draft.otherValue}
                placeholder="e.g. lobster"
                onChange={(e) => setDraft({ ...draft, otherValue: e.target.value })}
              />
            </div>

            <div className={ui.field} style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="var-id">Custom Variant Identifier (Optional)</label>
              <input
                id="var-id"
                className={ui.input}
                value={draft.publicId}
                readOnly={!isNew}
                placeholder="Generated automatically if left blank"
                onChange={(e) => setDraft({ ...draft, publicId: e.target.value })}
              />
            </div>
          </div>
        </details>
      </form>
    </Modal>
  );
}
