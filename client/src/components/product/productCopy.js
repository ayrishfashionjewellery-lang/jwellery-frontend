import { COLLECTION_OPTIONS } from '../../services/catalogue/filterMeta.js';

/** Shared wording for product purchase states and gallery images (no components here). */

export const ADD_LABELS = Object.freeze({
  available: 'Add to Bag',
  incomplete: 'Add to Bag',
  unavailable: 'Unavailable in this selection',
  'product-unavailable': 'Currently unavailable',
});

/** Availability wording: factual, no stock counts, urgency or delivery promises. */
export function availabilityText(purchaseState, missingLabels) {
  switch (purchaseState.status) {
    case 'available':
      return purchaseState.demonstration
        ? 'Available to add to your bag. Purchases are not yet available.'
        : purchaseState.confirmOnOrder
          ? 'Available to order — stock confirmed by our team after you place the order.'
          : 'Available to order';
    case 'incomplete':
      return `Select ${missingLabels} to continue`;
    case 'unavailable':
      return 'This combination is currently unavailable. Choose another option.';
    default:
      return 'This piece is currently unavailable.';
  }
}

export const ROLE_LABELS = Object.freeze({
  primary: 'studio view',
  worn: 'worn view',
  lifestyle: 'styling image',
  detail: 'detail view',
});

const COLLECTION_LABELS = Object.fromEntries(COLLECTION_OPTIONS.map((o) => [o.value, o.label]));

/** Collection (when the piece belongs to one) and subcategory, from catalogue relationships. */
export function productEyebrow(product) {
  const collection =
    product.collectionNames?.[0] ?? COLLECTION_LABELS[product.collections?.[0]] ?? null;
  return [collection, product.subcategory ?? product.category].filter(Boolean).join(' · ');
}
