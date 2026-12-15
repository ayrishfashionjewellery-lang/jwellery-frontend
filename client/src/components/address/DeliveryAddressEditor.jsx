import { useRef, useState } from 'react';

import FormMessage from '../account/FormMessage.jsx';
import { ErrorSummary } from '../checkout';
import { Checkbox, FormField, Select, TextInput } from '../forms';
import Button from '../ui/Button.jsx';
import { useFormFields } from '../../hooks/useFormFields.js';
import { addressBody } from '../../services/commerce/addresses.js';
import { COUNTRY, INDIAN_STATES, hasErrors, validators } from '../../services/checkout';
import { fieldErrorsFrom, HTTP_ERROR_CODES } from '../../services/http';
import { describeCommerceError } from '../../services/commerce/messages.js';

import LocationPicker from './LocationPicker.jsx';
import styles from './address.module.css';

const LABELS = ['Home', 'Work', 'Other'];
const SCHEMA = {
  fullName: [validators.required('full name'), validators.maxLength('Full name', 100)],
  mobile: [validators.required('mobile number'), validators.mobile],
  house: [validators.required('house or building'), validators.maxLength('House', 120)],
  street: [validators.maxLength('Street', 120)],
  area: [validators.maxLength('Area', 120)],
  landmark: [validators.maxLength('Landmark', 120)],
  city: [validators.required('city'), validators.maxLength('City', 60)],
  state: [validators.choice('state', INDIAN_STATES)],
  pinCode: [validators.required('PIN code'), validators.pinCode],
};
const FIELDS = [
  ['fullName', 'Full name'],
  ['mobile', 'Mobile number'],
  ['house', 'House / Flat / Building'],
  ['street', 'Street / Road'],
  ['area', 'Area / Locality'],
  ['landmark', 'Landmark'],
  ['city', 'City'],
  ['state', 'State'],
  ['pinCode', 'PIN code'],
];

const SUGGESTABLE = ['house', 'street', 'area', 'landmark', 'city', 'state', 'pinCode'];

/**
 * Map plus delivery form. A pin or reverse-geocode result only fills fields the customer has
 * not edited, and saving requires an explicit confirmation of the written address.
 */
export default function DeliveryAddressEditor({
  initial,
  onSubmit,
  onCancel,
  submitLabel,
  mapMount,
  services,
}) {
  const form = useFormFields({ initialValues: initial, schema: SCHEMA, idPrefix: 'address' });
  const edited = useRef(new Set());
  const [label, setLabel] = useState(initial.label || 'Home');
  const [isDefault, setDefault] = useState(initial.isDefault === true);
  const [confirmed, setConfirmed] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const pendingRef = useRef(false);

  const change = (name, value) => {
    edited.current.add(name);
    form.setValue(name, value);
  };

  const useLocation = (suggestion) => {
    const next = { ...form.values, located: true };
    for (const name of SUGGESTABLE) {
      if (edited.current.has(name)) continue;
      const value = suggestion[name];
      if (typeof value === 'string' && value) next[name] = value;
    }
    if (Number.isFinite(suggestion.latitude) && Number.isFinite(suggestion.longitude)) {
      next.latitude = suggestion.latitude;
      next.longitude = suggestion.longitude;
      next.located = true;
    }
    form.reset(next);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (pendingRef.current) return;
    setError(null);
    const errors = form.submit();
    if (!confirmed) setConfirmError('Confirm this delivery address before saving.');
    else setConfirmError('');
    if (hasErrors(errors) || !confirmed) return;
    pendingRef.current = true;
    setPending(true);
    try {
      await onSubmit(addressBody({ ...form.values, label, isDefault }));
    } catch (failure) {
      if (failure?.code === HTTP_ERROR_CODES.UNAUTHENTICATED) return;
      const fieldErrors = fieldErrorsFrom(failure, Object.keys(SCHEMA), {});
      if (Object.keys(fieldErrors).length) form.setServerErrors(fieldErrors);
      setError(describeCommerceError(failure, 'save this address'));
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  return (
    <div className={styles.editor}>
      <LocationPicker
        initial={initial}
        onUseLocation={useLocation}
        mapMount={mapMount}
        services={services}
      />
      <form noValidate onSubmit={submit} className={styles.form} data-testid="address-form">
        <ErrorSummary
          errors={{ ...form.errors, ...(confirmError ? { confirmed: confirmError } : {}) }}
          fields={[
            ...FIELDS.map(([name, labelText]) => ({ name, label: labelText })),
            { name: 'confirmed', label: 'Delivery confirmation' },
          ]}
          fieldId={(name) => (name === 'confirmed' ? 'address-confirm' : form.fieldId(name))}
        />
        <p className={styles.legend}>Review the address before saving. A map pin is only a suggestion.</p>
        <div className={styles.types} role="group" aria-label="Address type">
          {LABELS.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={label === item}
              onClick={() => setLabel(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <div className={styles.fields}>
          <FormField id={form.fieldId('fullName')} label="Full name" required error={form.errors.fullName} className={styles.wide}>
            <TextInput
              name="fullName"
              autoComplete="name"
              value={form.values.fullName}
              onChange={(event) => change('fullName', event.target.value)}
            />
          </FormField>
          <FormField
            id={form.fieldId('mobile')}
            label="Mobile number"
            required
            helper="10-digit Indian mobile number."
            error={form.errors.mobile}
            className={styles.wide}
          >
            <TextInput
              name="mobile"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              value={form.values.mobile}
              onChange={(event) => change('mobile', event.target.value)}
            />
          </FormField>
          <FormField
            id={form.fieldId('house')}
            label="House / Flat / Building"
            required
            error={form.errors.house}
            className={styles.wide}
          >
            <TextInput
              name="house"
              autoComplete="address-line1"
              value={form.values.house}
              onChange={(event) => change('house', event.target.value)}
            />
          </FormField>
          <FormField
            id={form.fieldId('street')}
            label="Street / Road"
            optional
            error={form.errors.street}
            className={styles.wide}
          >
            <TextInput
              name="street"
              autoComplete="address-line2"
              value={form.values.street}
              onChange={(event) => change('street', event.target.value)}
            />
          </FormField>
          <FormField id={form.fieldId('area')} label="Area / Locality" optional error={form.errors.area}>
            <TextInput value={form.values.area} onChange={(event) => change('area', event.target.value)} />
          </FormField>
          <FormField id={form.fieldId('landmark')} label="Landmark" optional error={form.errors.landmark}>
            <TextInput
              value={form.values.landmark}
              onChange={(event) => change('landmark', event.target.value)}
            />
          </FormField>
          <FormField id={form.fieldId('city')} label="City" required error={form.errors.city}>
            <TextInput
              autoComplete="address-level2"
              value={form.values.city}
              onChange={(event) => change('city', event.target.value)}
            />
          </FormField>
          <FormField id={form.fieldId('state')} label="State" required error={form.errors.state}>
            <Select
              autoComplete="address-level1"
              value={form.values.state}
              placeholder="Select state"
              options={INDIAN_STATES.map((state) => ({ value: state, label: state }))}
              onChange={(event) => change('state', event.target.value)}
            />
          </FormField>
          <FormField id={form.fieldId('pinCode')} label="PIN code" required error={form.errors.pinCode}>
            <TextInput
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={6}
              value={form.values.pinCode}
              onChange={(event) => change('pinCode', event.target.value)}
            />
          </FormField>
          <FormField label="Country" helper="We currently deliver within India only.">
            <Select
              id="address-country"
              value={COUNTRY.code}
              options={[{ value: COUNTRY.code, label: COUNTRY.name }]}
              disabled
            />
          </FormField>
        </div>
        <Checkbox
          label="Default address"
          checked={isDefault}
          onChange={(event) => setDefault(event.target.checked)}
        />
        <Checkbox
          id="address-confirm"
          label="I confirm this is the delivery address"
          checked={confirmed}
          onChange={(event) => {
            setConfirmed(event.target.checked);
            if (event.target.checked) setConfirmError('');
          }}
          aria-invalid={confirmError ? true : undefined}
        />
        {confirmError && (
          <p className={styles.warning} role="alert">
            {confirmError}
          </p>
        )}
        <div className={styles.actions}>
          <Button type="submit" loading={pending} loadingLabel="Saving the address">
            {submitLabel}
          </Button>
          <Button variant="text" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
        </div>
        <div aria-live="polite">
          {error && (
            <FormMessage tone="error" title="Address not saved" testId="address-error">
              <p>{error}</p>
            </FormMessage>
          )}
        </div>
      </form>
    </div>
  );
}
