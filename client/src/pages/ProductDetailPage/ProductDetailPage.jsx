import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router';

import { Container } from '../../components/layout';
import { useReducedMotion } from '../../components/motion/motionContext.js';
import {
  MobilePurchaseBar,
  ProductAssistance,
  ProductBreadcrumbs,
  ProductDetailAccordions,
  ProductGallery,
  ProductImageViewer,
  ProductInformation,
  ProductLoading,
  ProductNotFound,
  ProductPurchaseActions,
  ProductVariantSelector,
  RecentlyViewedProducts,
  RelatedProducts,
} from '../../components/product';
import styles from '../../components/product/product.module.css';
import PageMeta from '../../components/seo/PageMeta.jsx';
import { breadcrumbJsonLd, productJsonLd } from '../../seo/structuredData.js';
import { useMediaQuery } from '../../hooks/useMediaQuery.js';
import { useProductDetail, useProductLookup } from '../../hooks/useCatalogueProducts.js';
import { useCatalogueRequest } from '../../hooks/useCatalogueRequest.js';
import { useProductSelection } from '../../hooks/useProductSelection.js';
import { useStickyColumn } from '../../hooks/useStickyColumn.js';
import {
  describeSelection,
  getProductById,
  listProducts,
  readRecentlyViewed,
  recordRecentlyViewed,
  resolveRecentlyViewed,
  selectRelatedProducts,
} from '../../services/product';
import { describeCommerceError } from '../../services/commerce/messages.js';
import { checkAddable } from '../../services/bag';
import { isLiveCatalogue, liveCatalogue } from '../../services/catalogue/source.js';
import { useBagDrawer } from '../../state/bagDrawer.js';
import { MAX_LINE_QUANTITY, useBag } from '../../state/bagStore.js';
import { useWishlist } from '../../state/wishlistStore.js';

/**
 * Phase 10 shared product detail page: `/products/:slug` (lazy route chunk).
 * Unknown or malformed slugs render ProductNotFound; nothing redirects to another piece.
 */
export default function ProductDetailPage() {
  const { slug } = useParams();
  const response = useProductDetail(slug);
  if (response.status === 'loading') return <ProductLoading />;
  if (response.status === 'error') {
    return <ProductNotFound error errorDetail={response.error} onRetry={response.retry} />;
  }
  const detail = response.data;
  if (!detail) return <ProductNotFound />;
  // A new product starts from a clean state (selection, validation, viewer).
  return <ProductDetailView key={detail.product.id} detail={detail} />;
}

/* Related and recently viewed pieces: fixture rules in development, the live API otherwise. */

function useMockRelated(product) {
  return useMemo(() => selectRelatedProducts(product, listProducts()), [product]);
}

/**
 * Live "Complete the Look": up to four available pieces from the same collection (or, without
 * one, the same category), the current piece excluded server-side. One request; the shelf is
 * simply omitted while loading or if the request fails.
 */
function useLiveRelated(product) {
  const scope = product.collections[0]
    ? { collection: product.collections[0] }
    : product.categorySlug
      ? { category: product.categorySlug }
      : null;
  const response = useCatalogueRequest(
    scope
      ? liveCatalogue.listing({
          scope: { ...scope, excludeProductId: product.id },
          filters: { availability: ['available'] },
          sort: 'featured',
          defaultSort: 'featured',
          page: 1,
          pageSize: 4,
        })
      : null,
  );
  return response.status === 'success' ? response.data.items : [];
}

function useMockRecent(recentIds, productId) {
  return useMemo(
    () => resolveRecentlyViewed(recentIds, { excludeId: productId, getProduct: getProductById }),
    [recentIds, productId],
  );
}

function useLiveRecent(recentIds, productId) {
  const ids = useMemo(
    () => recentIds.filter((id) => id !== productId).slice(0, 4),
    [recentIds, productId],
  );
  const { lookup } = useProductLookup(ids);
  return ids
    .map((id) => lookup(id))
    .filter((entry) => entry.status === 'success')
    .map((entry) => entry.detail.product);
}

const useRelated = isLiveCatalogue ? useLiveRelated : useMockRelated;
const useRecent = isLiveCatalogue ? useLiveRecent : useMockRecent;

function pieces(count) {
  return `${count} ${count === 1 ? 'piece' : 'pieces'}`;
}

function confirmationMessage(result, product, summary) {
  const name = summary ? `${product.name} (${summary})` : product.name;
  if (result.status === 'added')
    return `Added to your bag: ${name}. Your bag holds ${pieces(result.count)}.`;
  if (result.status === 'incremented') {
    return result.line
      ? `${name} is already in your bag. Quantity is now ${result.line.quantity}.`
      : `${name} is already in your bag. Your bag holds ${pieces(result.count)}.`;
  }
  return `Your bag already holds the maximum of ${MAX_LINE_QUANTITY} of this piece.`;
}

function ProductDetailView({ detail }) {
  const { product } = detail;
  const reduced = useReducedMotion();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const { selection, selectOption, getValueState, price, purchaseState, gallery } =
    useProductSelection(detail);
  const { addItem } = useBag();
  const openBag = useBagDrawer()?.openBag;
  const { isWishlisted, setWishlisted } = useWishlist();

  const [showValidation, setShowValidation] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [viewer, setViewer] = useState({ open: false, index: 0 });
  const groupsRef = useRef(new Map());
  const purchaseRef = useRef(null);
  const mediaRef = useRef(null);
  const infoRef = useRef(null);
  useStickyColumn(mediaRef, { enabled: isDesktop });
  useStickyColumn(infoRef, { enabled: isDesktop });

  // Recently viewed: read the earlier history first, then record this piece.
  const [recentIds] = useState(readRecentlyViewed);
  useEffect(() => {
    recordRecentlyViewed(product.id);
  }, [product.id]);
  const recent = useRecent(recentIds, product.id);
  const related = useRelated(product);

  const summary = describeSelection(detail, selection);
  const missingLabels = purchaseState.missing
    .map((option) => `a ${option.label.toLowerCase()}`)
    .join(' and ');
  const errors = showValidation
    ? Object.fromEntries(
        purchaseState.missing.map((option) => [
          option.id,
          `Select a ${option.label.toLowerCase()} to add this piece to your bag.`,
        ]),
      )
    : {};

  const metalLabel = detail.options
    .find((option) => option.id === 'metal')
    ?.values.find((entry) => entry.value === selection.metal)?.label;
  const galleryNote = gallery.shownInMetal
    ? `Shown in ${gallery.shownInMetal}. Photography in ${metalLabel} is being prepared.`
    : null;

  const handleSelect = (optionId, value) => {
    selectOption(optionId, value);
    setConfirmation(null);
  };

  const focusMissingOption = (option) => {
    const group = groupsRef.current.get(option.id);
    if (!group) return;
    group.scrollIntoView?.({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
    const input = group.querySelector('input:not([disabled])');
    (input ?? group).focus({ preventScroll: true });
  };

  const handleAdd = async () => {
    if (purchaseState.status === 'incomplete') {
      setShowValidation(true);
      setConfirmation(null);
      focusMissingOption(purchaseState.missing[0]);
      return;
    }
    if (purchaseState.status !== 'available') return;
    const { variant } = purchaseState;
    // Same catalogue availability check as every other add path (wishlist page).
    if (!checkAddable(product.id, variant.id, detail).ok) return;
    const result = await addItem({
      productId: product.id,
      variantId: variant.id,
      options: variant.options,
      quantity: 1,
      preview: {
        unitPricePaise: variant.price,
        availableQuantity: MAX_LINE_QUANTITY,
        display: {
          name: product.name,
          slug: product.slug,
          image: product.images?.[0]
            ? { url: product.images[0].src, alt: product.images[0].alt ?? '' }
            : null,
        },
        variantDescription: summary || undefined,
      },
    });
    if (result.status === 'invalid') return;
    if (result.status === 'error') {
      setConfirmation({
        key: `${variant.id}-${Date.now()}`,
        status: 'limit',
        message: describeCommerceError(result.error, 'add this piece to your bag'),
      });
      return;
    }
    const confirmationKey = `${variant.id}-${Date.now()}`;
    setConfirmation({
      key: confirmationKey,
      status: result.status,
      message: confirmationMessage(result, product, summary),
    });
    if (result.sync) {
      const synced = await result.sync;
      if (synced?.status === 'error') {
        setConfirmation({
          key: `${confirmationKey}-error`,
          status: 'limit',
          message: describeCommerceError(synced.error, 'add this piece to your bag'),
        });
      }
    }
  };

  const productPath = `/products/${product.slug}`;
  const crumbs = [
    { label: 'Home', to: '/' },
    ...(product.categorySlug
      ? [{ label: product.category, to: `/shop/${product.categorySlug}` }]
      : []),
    { label: product.name },
  ];

  return (
    <div className={styles.page} data-testid="product-detail-page">
      <PageMeta
        title={product.name}
        description={[product.description, product.material].filter(Boolean).join(' ')}
        path={productPath}
        type="product"
        image={product.images?.[0]}
        jsonLd={
          detail.source === 'live'
            ? [productJsonLd(detail), breadcrumbJsonLd(crumbs, productPath)]
            : null
        }
      />

      <Container size="wide">
        <div className={styles.breadcrumbRow}>
          <ProductBreadcrumbs product={product} />
        </div>
        <div className={styles.layout}>
          <div ref={mediaRef} className={styles.mediaColumn}>
            <ProductGallery
              key={gallery.images.map((image) => image.src).join('|')}
              images={gallery.images}
              productName={product.name}
              note={galleryNote}
              onOpenViewer={(index) => setViewer({ open: true, index })}
            />
          </div>
          <div ref={infoRef} className={styles.infoColumn}>
            <ProductInformation product={product} materials={detail.materials} price={price}>
              <ProductVariantSelector
                detail={detail}
                selection={selection}
                onSelect={handleSelect}
                getValueState={getValueState}
                errors={errors}
                registerGroup={(id, node) => {
                  if (node) groupsRef.current.set(id, node);
                  else groupsRef.current.delete(id);
                }}
              />
              <ProductPurchaseActions
                ref={purchaseRef}
                purchaseState={purchaseState}
                missingLabels={missingLabels}
                onAdd={handleAdd}
                onViewBag={openBag}
                confirmation={confirmation}
                wishlisted={isWishlisted(product.id)}
                onToggleWishlist={(next) => setWishlisted(product.id, next)}
                productName={product.name}
              />
              <ProductAssistance />
              <ProductDetailAccordions
                detail={detail}
                variant={purchaseState.variant}
                selectionSummary={summary}
              />
            </ProductInformation>
          </div>
        </div>
      </Container>

      <RelatedProducts products={related} />
      <RecentlyViewedProducts products={recent} />

      <ProductImageViewer
        open={viewer.open}
        images={gallery.images}
        startIndex={viewer.index}
        productName={product.name}
        onClose={() => setViewer((prev) => ({ ...prev, open: false }))}
      />
      <MobilePurchaseBar
        targetRef={purchaseRef}
        price={price}
        purchaseState={purchaseState}
        onAdd={handleAdd}
      />
    </div>
  );
}
