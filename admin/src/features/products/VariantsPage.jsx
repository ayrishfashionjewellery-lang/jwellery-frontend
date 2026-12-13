import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';

import Badge from '../../components/ui/Badge.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useCatalogueAdapter } from '../../hooks/useCatalogueAdapter.js';
import { useAdminPath } from '../../routes/adminPaths.js';
import ui from '../../styles/adminUi.module.css';
import { formatInrFromPaise } from '../../utils/formatters.js';

import VariantEditorModal from './VariantEditorModal.jsx';

export default function VariantsPage() {
  const { productId } = useParams();
  const adapter = useCatalogueAdapter();
  const adminPath = useAdminPath();

  const [notice, setNotice] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [isNewVariant, setIsNewVariant] = useState(false);
  const [editingVariant, setEditingVariant] = useState(null);

  useEffect(() => {
    document.title = adminPageTitle('Product Variants');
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
    setEditingVariant(null);
    setModalOpen(true);
  };

  const openEditModal = (variant) => {
    setIsNewVariant(false);
    setEditingVariant(variant);
    setModalOpen(true);
  };

  if (loading) return <LoadingState variant="table" label="Loading product variants…" />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  return (
    <>
      <PageHeader
        eyebrow="Catalogue · Variants"
        title={product ? `${product.name} — Variants` : 'Product Variants'}
        description="Configure pricing, options, and storefront sale availability for each variant."
        actions={
          <div className={ui.rowActions}>
            <Link to={adminPath(`/products/${productId}`)} className={ui.btnSecondary}>
              Back to Product
            </Link>
            <Link to={adminPath('/inventory')} className={ui.btnSecondary}>
              Manage Stock
            </Link>
            {!isProductArchived ? (
              <button type="button" className={ui.btn} onClick={openAddModal}>
                Add Variant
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
          <h2 className={ui.panelTitle}>Variants ({variants.length})</h2>
          <span className={ui.subtext}>Up to 48 variants per product</span>
        </div>
        {variants.length === 0 ? (
          <EmptyState
            title="No variants configured yet"
            description="Add a variant with pricing and finish or size options so this piece can be published."
            action={
              !isProductArchived ? (
                <button
                  type="button"
                  className={`${ui.btnSecondary} ${ui.btnSm}`}
                  onClick={openAddModal}
                >
                  Add Variant
                </button>
              ) : null
            }
          />
        ) : (
          <div
            className={ui.tableWrap}
            tabIndex={0}
            role="region"
            aria-label="Product variants table"
          >
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">SKU</th>
                  <th scope="col">Options</th>
                  <th scope="col">Price (INR)</th>
                  <th scope="col">Inventory</th>
                  <th scope="col">For Sale</th>
                  <th scope="col">Status</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {variants.map((v) => (
                  <tr key={v.publicId}>
                    <td>
                      <strong>{v.sku || 'No SKU'}</strong>
                      <div className={ui.subtext}>{v.publicId}</div>
                    </td>
                    <td>
                      {[
                        v.options?.finish,
                        v.options?.size ? `Size ${v.options.size}` : null,
                        v.options?.lengthMm ? `${v.options.lengthMm}mm` : null,
                        ...(v.options?.other || []).map((o) => `${o.name}: ${o.value}`),
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Standard'}
                    </td>
                    <td className="tabular">
                      <strong>{formatInrFromPaise(v.pricePaise)}</strong>
                    </td>
                    <td>
                      {v.inventory?.initialized ? (
                        <Badge tone={v.inventory.availableStock > 0 ? 'success' : 'error'}>
                          {v.inventory.availableStock} available
                          {v.inventory.reservedStock > 0
                            ? ` · ${v.inventory.reservedStock} reserved`
                            : ''}
                        </Badge>
                      ) : (
                        <Badge tone="warning">Stock not set</Badge>
                      )}
                    </td>
                    <td>
                      <Badge tone={v.saleEnabled ? 'success' : 'neutral'}>
                        {v.saleEnabled ? 'Enabled' : 'Off'}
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
                        {v.status === 'active'
                          ? 'Active'
                          : v.status === 'draft'
                            ? 'Draft'
                            : 'Archived'}
                      </Badge>
                    </td>
                    <td>
                      <button
                        type="button"
                        className={`${ui.btnSecondary} ${ui.btnSm}`}
                        disabled={isProductArchived || v.status === 'archived'}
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

      <VariantEditorModal
        key={isNewVariant ? 'new-variant' : editingVariant?.publicId || 'closed'}
        open={modalOpen}
        productId={productId}
        productName={product?.name || ''}
        variant={editingVariant}
        variants={variants}
        isNew={isNewVariant}
        adapter={adapter}
        onClose={() => setModalOpen(false)}
        onSaved={(res, payload) => {
          const savedLabel = res.variant?.sku || res.variant?.publicId || payload.sku || 'variant';
          setModalOpen(false);
          setNotice({
            tone: res.isPreviewMutation ? 'warning' : 'success',
            text: res.isPreviewMutation
              ? `Preview Action: Variant "${savedLabel}" saved in local preview memory only.`
              : `Saved variant "${savedLabel}".`,
          });
          loadData();
        }}
      />
    </>
  );
}
