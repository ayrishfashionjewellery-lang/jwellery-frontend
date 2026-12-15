import { ADDRESS_FIELDS, CONTACT_FIELDS, COUNTRY, normalizeMobile } from '../checkout/index.js';

/**
 * Saved-address helpers shared by Account → Addresses and checkout. Values live in component
 * memory only; nothing here touches Web Storage.
 */
export const SAVED_ADDRESS_FIELDS = [
  ...CONTACT_FIELDS.filter((field) => field.name !== 'email'),
  ...ADDRESS_FIELDS,
].map((field) =>
  field.name === 'line1' || field.name === 'line2' ? { ...field, wide: true } : field,
);
export const MAX_ADDRESSES = 20;

const LABELS = new Set(['Home', 'Work', 'Other']);

function coordinate(value) {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

/**
 * Form values → saved-address body. `line1` remains the house line so addresses saved before
 * the map fields still round-trip. Coordinates are omitted unless both were chosen on the map.
 * The request never names an owner; the server uses the session.
 */
export function addressBody(values) {
  const latitude = coordinate(values.latitude);
  const longitude = coordinate(values.longitude);
  const located = latitude !== null && longitude !== null && values.located === true;
  return {
    fullName: values.fullName.trim(),
    mobile: normalizeMobile(values.mobile),
    line1: (values.house ?? values.line1).trim(),
    line2: (values.street ?? values.line2 ?? '').trim() || null,
    street: (values.street ?? '').trim() || null,
    area: (values.area ?? '').trim() || null,
    landmark: (values.landmark ?? '').trim() || null,
    city: values.city.trim(),
    state: values.state,
    pinCode: values.pinCode.trim(),
    country: COUNTRY.code,
    ...(LABELS.has(values.label) ? { label: values.label } : {}),
    ...(located ? { latitude, longitude } : {}),
    ...(values.isDefault ? { isDefault: true } : {}),
  };
}

export function toFormValues(address) {
  const latitude = coordinate(address.latitude);
  const longitude = coordinate(address.longitude);
  return {
    fullName: address.fullName ?? '',
    mobile: normalizeMobile(address.mobile ?? ''),
    house: address.line1 ?? '',
    street: address.street || address.line2 || '',
    area: address.area ?? '',
    landmark: address.landmark ?? '',
    line1: address.line1 ?? '',
    line2: address.street || address.line2 || '',
    city: address.city ?? '',
    state: address.state ?? '',
    pinCode: address.pinCode ?? '',
    country: address.country || COUNTRY.code,
    label: LABELS.has(address.label) ? address.label : 'Home',
    isDefault: address.isDefault === true,
    latitude: latitude ?? '',
    longitude: longitude ?? '',
    located: latitude !== null && longitude !== null,
  };
}

export function formatAddressLines(address) {
  const street = address.street || address.line2;
  return [
    address.fullName,
    address.mobile,
    address.line1,
    street,
    address.area,
    address.landmark,
    [address.city, address.state, address.pinCode].filter(Boolean).join(', '),
    COUNTRY.name,
  ].filter(Boolean);
}
