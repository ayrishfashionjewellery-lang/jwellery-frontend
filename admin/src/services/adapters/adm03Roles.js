/**
 * Proposed ADM-03 staff roles and capability matrix for owner review.
 *
 * These role definitions are proposed operational models for UX preview and handover;
 * server-side authentication and authorization remain unchanged until backend RBAC ships.
 */

export const PROPOSED_ROLES = Object.freeze([
  {
    id: 'store_owner',
    label: 'Store Owner',
    summary: 'Full operational control, store settings, and staff access governance.',
  },
  {
    id: 'store_manager',
    label: 'Store Manager',
    summary: 'Day-to-day catalogue, inventory, orders, customers, and promotions management.',
  },
  {
    id: 'catalogue_manager',
    label: 'Catalogue Manager',
    summary: 'Products, categories, collections, photography, and stock balances.',
  },
  {
    id: 'order_manager',
    label: 'Order Manager',
    summary: 'Order fulfilment, reconciliation, inventory adjustments, and customer lookup.',
  },
  {
    id: 'customer_support',
    label: 'Customer Support',
    summary: 'Read-only customer profiles, order history inspection, and support notes.',
  },
]);

export const PERMISSION_CAPABILITIES = Object.freeze([
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'products', label: 'Products' },
  { id: 'categories', label: 'Categories' },
  { id: 'collections', label: 'Collections' },
  { id: 'media', label: 'Media Library' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'orders', label: 'Orders' },
  { id: 'customers', label: 'Customers' },
  { id: 'discounts', label: 'Discounts' },
  { id: 'settings', label: 'Settings' },
  { id: 'staff', label: 'Staff management' },
]);

/** Access level per role (`manage` | `view` | `none`). */
export const PROPOSED_ROLE_MATRIX = Object.freeze({
  store_owner: {
    dashboard: 'view',
    products: 'manage',
    categories: 'manage',
    collections: 'manage',
    media: 'manage',
    inventory: 'manage',
    orders: 'manage',
    customers: 'manage',
    discounts: 'manage',
    settings: 'manage',
    staff: 'manage',
  },
  store_manager: {
    dashboard: 'view',
    products: 'manage',
    categories: 'manage',
    collections: 'manage',
    media: 'manage',
    inventory: 'manage',
    orders: 'manage',
    customers: 'manage',
    discounts: 'manage',
    settings: 'view',
    staff: 'none',
  },
  catalogue_manager: {
    dashboard: 'view',
    products: 'manage',
    categories: 'manage',
    collections: 'manage',
    media: 'manage',
    inventory: 'manage',
    orders: 'none',
    customers: 'none',
    discounts: 'none',
    settings: 'none',
    staff: 'none',
  },
  order_manager: {
    dashboard: 'view',
    products: 'view',
    categories: 'view',
    collections: 'view',
    media: 'none',
    inventory: 'manage',
    orders: 'manage',
    customers: 'view',
    discounts: 'none',
    settings: 'none',
    staff: 'none',
  },
  customer_support: {
    dashboard: 'view',
    products: 'view',
    categories: 'none',
    collections: 'none',
    media: 'none',
    inventory: 'view',
    orders: 'view',
    customers: 'view',
    discounts: 'view',
    settings: 'none',
    staff: 'none',
  },
});

export function getProposedRoleLabel(roleId) {
  return PROPOSED_ROLES.find((r) => r.id === roleId)?.label || 'Unassigned';
}

const SENSITIVE_CUSTOMER_FIELDS = [
  'password',
  'passwordHash',
  'googleUid',
  'firebaseToken',
  'idToken',
  'sessionId',
  'sessionDigest',
  'authVersion',
  'recovery',
  'verification',
  'adminMfaSecret',
  'adminMfaLastStep',
];

/** Returns up to two uppercase initials for customer/staff avatars. */
export function initialsForName(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return 'CU';
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

/** Ensures sensitive authentication fields are never surfaced in customer views. */
export function sanitizeCustomerRecord(record) {
  if (!record || typeof record !== 'object') return null;
  const copy = { ...record };
  for (const field of SENSITIVE_CUSTOMER_FIELDS) {
    delete copy[field];
  }
  return copy;
}
