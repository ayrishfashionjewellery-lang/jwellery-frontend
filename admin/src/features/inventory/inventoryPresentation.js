export const stockScopes = [
  { value: '', label: 'All variants' },
  { value: 'in_stock', label: 'In stock', tone: 'positive' },
  { value: 'out_of_stock', label: 'Out of stock', tone: 'depleted' },
  { value: 'missing', label: 'Uninitialized', tone: 'unknown' },
];

export const lowStockScope = { value: 'low_stock', label: 'Low stock', tone: 'low' };

export const filterStockScopes = [
  stockScopes[0],
  stockScopes[1],
  lowStockScope,
  stockScopes[2],
  stockScopes[3],
];

export const stockNumber = new Intl.NumberFormat('en-IN');
const time = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

export function stockState(row) {
  if (
    row.initialized === false ||
    row.stockStatus === 'missing' ||
    !isStockQuantity(row.availableStock)
  )
    return 'missing';
  return row.availableStock > 0 ? 'in_stock' : 'out_of_stock';
}

export function isLowStock(row) {
  if (stockState(row) !== 'in_stock') return false;
  if (typeof row?.lowStock === 'boolean') return row.lowStock;
  const threshold = Number.isSafeInteger(row?.lowStockThreshold) ? row.lowStockThreshold : 3;
  return row.availableStock > 0 && row.availableStock <= threshold;
}

export function isStockQuantity(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

export function variantDescription(options) {
  if (!options) return '';
  return [
    options.finish,
    options.size ? `Size ${options.size}` : '',
    options.lengthMm ? `${options.lengthMm} mm` : '',
    ...(Array.isArray(options.other) ? options.other : []).map(({ name, value }) =>
      [name, value].filter(Boolean).join(' '),
    ),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function signedUnits(value) {
  const delta = Number(value);
  if (!Number.isSafeInteger(delta)) return 'Unavailable';
  return `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${stockNumber.format(Math.abs(delta))} units`;
}

export function adjustmentTime(value) {
  const date = new Date(value ?? '');
  return Number.isFinite(date.getTime()) ? time.format(date) : 'Time unavailable';
}
