export const stockScopes = [
  { value: '', label: 'All variants' },
  { value: 'in_stock', label: 'In stock', tone: 'positive' },
  { value: 'out_of_stock', label: 'Out of stock', tone: 'depleted' },
  { value: 'missing', label: 'Uninitialized', tone: 'unknown' },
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
