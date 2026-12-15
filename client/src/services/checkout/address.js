import { COUNTRY, INDIAN_STATES } from './indianStates.js';
import { validators } from './validation.js';

/** Contact fields (checkout step 1 and the account profile). */
export const CONTACT_FIELDS = Object.freeze([
  {
    name: 'fullName',
    label: 'Full name',
    autoComplete: 'name',
    rules: [validators.required('full name'), validators.maxLength('Full name', 100)],
  },
  {
    name: 'email',
    label: 'Email',
    type: 'email',
    autoComplete: 'email',
    inputMode: 'email',
    rules: [validators.required('email address'), validators.email],
  },
  {
    name: 'mobile',
    label: 'Mobile number',
    type: 'tel',
    autoComplete: 'tel-national',
    inputMode: 'tel',
    helper: '10-digit Indian mobile number.',
    rules: [validators.required('mobile number'), validators.mobile],
  },
]);

/** Delivery address fields (checkout step 1 and account addresses). India only. */
export const ADDRESS_FIELDS = Object.freeze([
  {
    name: 'line1',
    label: 'Address line 1',
    autoComplete: 'address-line1',
    helper: 'House or flat number, building and street.',
    rules: [validators.required('address'), validators.maxLength('Address line 1', 120)],
  },
  {
    name: 'line2',
    label: 'Address line 2',
    autoComplete: 'address-line2',
    optional: true,
    helper: 'Area, landmark (optional).',
    rules: [validators.maxLength('Address line 2', 120)],
  },
  {
    name: 'city',
    label: 'City',
    autoComplete: 'address-level2',
    rules: [validators.required('city'), validators.maxLength('City', 60)],
  },
  {
    name: 'state',
    label: 'State',
    autoComplete: 'address-level1',
    kind: 'select',
    options: INDIAN_STATES.map((state) => ({ value: state, label: state })),
    rules: [validators.choice('state', INDIAN_STATES)],
  },
  {
    name: 'pinCode',
    label: 'PIN code',
    autoComplete: 'postal-code',
    inputMode: 'numeric',
    maxLength: 6,
    rules: [validators.required('PIN code'), validators.pinCode],
  },
  {
    name: 'country',
    label: 'Country',
    autoComplete: 'country',
    kind: 'select',
    options: [{ value: COUNTRY.code, label: COUNTRY.name }],
    helper: 'We currently deliver within India only.',
    rules: [validators.choice('country', [COUNTRY.code])],
  },
]);

/**
 * Checkout delivery fields. A confirmed pin can fill a house number, street, area, landmark,
 * city, state and PIN when the geocoder actually returned them. `ADDRESS_FIELDS` stays the
 * line1/line2 contract.
 */
export const CHECKOUT_PLACE_FIELDS = Object.freeze([
  {
    name: 'house',
    label: 'House / Flat / Building',
    autoComplete: 'address-line1',
    wide: true,
    helper: 'House, flat or building number.',
    rules: [
      validators.required('house or flat number'),
      validators.maxLength('House or flat', 120),
    ],
  },
  {
    name: 'street',
    label: 'Street / Road',
    autoComplete: 'address-line2',
    optional: true,
    wide: true,
    rules: [validators.maxLength('Street', 120)],
  },
  {
    name: 'area',
    label: 'Area / Locality',
    optional: true,
    rules: [validators.maxLength('Area', 120)],
  },
  {
    name: 'landmark',
    label: 'Landmark',
    optional: true,
    helper: 'A nearby landmark, if you have one.',
    rules: [validators.maxLength('Landmark', 120)],
  },
  ...ADDRESS_FIELDS.slice(2),
]);

export function schemaFor(fields) {
  return Object.fromEntries(fields.map((field) => [field.name, field.rules]));
}

export function emptyValues(fields) {
  return Object.fromEntries(
    fields.map((field) => [field.name, field.name === 'country' ? COUNTRY.code : '']),
  );
}
