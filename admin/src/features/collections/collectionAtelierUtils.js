import collectionEverydayGold from '../../../../client/src/assets/collections/collection-everyday-gold.webp';
import collectionModernHeirlooms from '../../../../client/src/assets/collections/collection-modern-heirlooms.webp';
import celesteNecklaceWorn from '../../../../client/src/assets/editorial/celeste-necklace-worn.webp';
import signatureCollectionCover from '../../../../client/src/assets/editorial/signature.webp';
import { isSafeRenderableImageUrl } from '../../utils/formatters.js';

export const STATIC_COLLECTION_COVERS = Object.freeze({
  signature: signatureCollectionCover,
  'everyday-gold': collectionEverydayGold,
  'modern-heirlooms': collectionModernHeirlooms,
  bridal: celesteNecklaceWorn,
});

export const STATUS_META = Object.freeze({
  active: { label: 'Published', tone: 'success' },
  draft: { label: 'Draft', tone: 'draft' },
  archived: { label: 'Archived', tone: 'archived' },
});

export const COLLECTION_TABS = [
  { value: '', label: 'All collections' },
  { value: 'active', label: 'Published' },
  { value: 'draft', label: 'Drafts' },
  { value: 'archived', label: 'Archived' },
];

export const SORT_OPTIONS = [
  { value: 'editorial', label: 'Editorial order' },
  { value: 'nameAsc', label: 'Name: A–Z' },
  { value: 'nameDesc', label: 'Name: Z–A' },
  { value: 'piecesDesc', label: 'Most pieces' },
];

/**
 * Resolves a safe renderable landscape cover image for a collection.
 * Uses the collection's own primary image when valid and not from a mock `.invalid` host,
 * otherwise falls back to existing AYRA collection photography for known slugs or `null`.
 */
export function resolveCollectionCover(collection, failedUrls = new Set()) {
  const images = Array.isArray(collection?.images) ? collection.images : [];
  const primary = images.find((img) => img?.role === 'primary') || images[0];
  const candidateUrl = primary?.url ? String(primary.url).trim() : '';

  if (
    candidateUrl &&
    isSafeRenderableImageUrl(candidateUrl) &&
    !candidateUrl.includes('.ayra.invalid') &&
    !failedUrls.has(candidateUrl)
  ) {
    return {
      url: candidateUrl,
      alt: primary?.alt || `${collection?.name || 'Collection'} campaign cover`,
      isFallbackAsset: false,
    };
  }

  const staticCover = collection?.slug ? STATIC_COLLECTION_COVERS[collection.slug] : null;
  if (staticCover && !failedUrls.has(staticCover)) {
    return {
      url: staticCover,
      alt: primary?.alt || `${collection?.name || 'Collection'} campaign cover`,
      isFallbackAsset: true,
    };
  }

  return null;
}

/**
 * Resolves the displayable product count for a collection without fabricating zeroes
 * when the backend does not expose draft/archived membership counts.
 */
export function resolveCollectionPieceCount(collection, counts) {
  if (Number.isSafeInteger(collection?.linkedProductCount) && collection.linkedProductCount >= 0) {
    return collection.linkedProductCount;
  }
  if (Number.isSafeInteger(collection?.memberCount) && collection.memberCount >= 0) {
    return collection.memberCount;
  }
  if (collection?.status === 'active' && counts?.bySlug instanceof Map) {
    return counts.bySlug.get(collection.slug) ?? 0;
  }
  return null;
}

export function formatPieceCountLabel(count) {
  if (!Number.isSafeInteger(count) || count < 0) return 'Count unavailable';
  return `${count} ${count === 1 ? 'piece' : 'pieces'}`;
}

export function formatCollectionUpdated(iso) {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getStorefrontCollectionPath(slug) {
  return `/collections/${encodeURIComponent(String(slug || '').trim())}`;
}

export function sortCollectionItems(items, sortKey, counts) {
  const list = [...items];
  list.sort((a, b) => {
    if (sortKey === 'nameAsc') {
      return a.name.localeCompare(b.name, 'en') || a.slug.localeCompare(b.slug);
    }
    if (sortKey === 'nameDesc') {
      return b.name.localeCompare(a.name, 'en') || a.slug.localeCompare(b.slug);
    }
    if (sortKey === 'piecesDesc') {
      const countA = resolveCollectionPieceCount(a, counts) ?? -1;
      const countB = resolveCollectionPieceCount(b, counts) ?? -1;
      return countB - countA || a.name.localeCompare(b.name, 'en');
    }
    const orderA = Number.isSafeInteger(a.sortOrder) ? a.sortOrder : 0;
    const orderB = Number.isSafeInteger(b.sortOrder) ? b.sortOrder : 0;
    return orderA - orderB || a.name.localeCompare(b.name, 'en');
  });
  return list;
}
