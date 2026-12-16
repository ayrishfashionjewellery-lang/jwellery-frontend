import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

import { Checkbox } from '../forms';
import Button from '../ui/Button.jsx';
import LocationPicker from '../address/LocationPicker.jsx';
import { CHECKOUT_PLACE_FIELDS, COUNTRY, INDIAN_STATES } from '../../services/checkout';
import { addressBody, MAX_ADDRESSES, toFormValues } from '../../services/commerce/addresses.js';
import { commerceApi } from '../../services/commerce/commerceApi.js';
import { describeCommerceError } from '../../services/commerce/messages.js';
import { HTTP_ERROR_CODES } from '../../services/http';
import { useOptionalAuth } from '../../state/authStore.js';

import FormFields from './FormFields.jsx';
import styles from './checkout.module.css';

const PLACE_KEYS = ['house', 'street', 'area', 'landmark', 'city', 'state', 'pinCode'];
const GAPS = [
  ['house', 'House / Flat / Building'],
  ['city', 'City'],
  ['state', 'State'],
  ['pinCode', 'PIN code'],
];
const PIN = /^[1-9]\d{5}$/;

function cardLines(address) {
  return [
    address.line1,
    address.street || address.line2,
    address.area,
    address.landmark,
    [address.city, address.state, address.pinCode].filter(Boolean).join(', '),
  ].filter(Boolean);
}

function fromSaved(address, current, { keepContact = false, contactEdited } = {}) {
  const next = toFormValues(address);
  const keepName = keepContact && contactEdited?.current.has('fullName');
  const keepMobile = keepContact && contactEdited?.current.has('mobile');
  return {
    ...current,
    fullName: keepName ? current.fullName : next.fullName || current.fullName,
    mobile: keepMobile ? current.mobile : next.mobile || current.mobile,
    house: next.house,
    street: next.street,
    area: next.area,
    landmark: next.landmark,
    city: next.city,
    state: next.state,
    pinCode: next.pinCode,
    country: COUNTRY.code,
    latitude: next.latitude,
    longitude: next.longitude,
    located: next.located,
  };
}

function blankPlace(current) {
  return {
    ...current,
    house: '',
    street: '',
    area: '',
    landmark: '',
    city: '',
    state: '',
    pinCode: '',
    country: COUNTRY.code,
    latitude: '',
    longitude: '',
    located: false,
  };
}

function withMissingHints(values) {
  return CHECKOUT_PLACE_FIELDS.map((field) => {
    if (!GAPS.some(([name]) => name === field.name)) return field;
    if (String(values[field.name] ?? '').trim()) return field;
    return { ...field, helper: 'Not identified for this location. Please enter it.' };
  });
}

/**
 * Delivery step for checkout. Stage one chooses a map pin. Stage two reviews the written
 * address. A new address is stored only when the customer checks the save box.
 */
const CheckoutDelivery = forwardRef(function CheckoutDelivery(
  { form, onPending, contactEdited, editedRef },
  ref,
) {
  const auth = useOptionalAuth();
  const withSession = auth?.withSession;
  const [book, setBook] = useState({ status: 'loading', addresses: [] });
  const [settled, setSettled] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [mode, setMode] = useState('new');
  const [stage, setStage] = useState('select');
  const [editing, setEditing] = useState(false);
  const [confirmed, setConfirmed] = useState(null);
  const [saveChecked, setSaveChecked] = useState(false);
  const [saveError, setSaveError] = useState('');
  const applied = useRef(false);
  const localEdited = useRef(new Set());
  const edited = editedRef ?? localEdited;
  const valuesRef = useRef(form.values);
  const saveCheckedRef = useRef(false);
  const selectedIdRef = useRef(null);
  const pending = useRef(false);
  valuesRef.current = form.values;
  saveCheckedRef.current = saveChecked;
  selectedIdRef.current = selectedId;

  useEffect(() => {
    if (!withSession) return undefined;
    const controller = new AbortController();
    withSession(() => commerceApi.getAddresses({ signal: controller.signal })).then(
      (data) =>
        !controller.signal.aborted && setBook({ status: 'ready', addresses: data.addresses }),
      () => !controller.signal.aborted && setBook({ status: 'error', addresses: [] }),
    );
    return () => controller.abort();
  }, [withSession]);

  useEffect(() => {
    if (form.attempted) setStage('details');
  }, [form.attempted]);

  useEffect(() => {
    if (applied.current || book.status === 'loading') return;
    applied.current = true;
    const current = valuesRef.current;
    const preferred =
      book.status === 'ready' ? book.addresses.find((item) => item.isDefault) : null;
    const untouched = !current.house && !current.city && !current.pinCode;
    if (preferred && untouched && !form.attempted) {
      edited.current = new Set();
      setSelectedId(preferred.id);
      setMode('saved');
      setStage('details');
      setEditing(false);
      form.replace(fromSaved(preferred, current, { keepContact: true, contactEdited }));
    } else {
      const match =
        book.status === 'ready'
          ? book.addresses.find(
              (item) =>
                item.line1 === current.house &&
                item.city === current.city &&
                item.pinCode === current.pinCode,
            )
          : null;
      if (match) {
        setSelectedId(match.id);
        setMode('saved');
        setStage('details');
        setEditing(false);
      } else if (current.house || current.city || current.pinCode || form.attempted) {
        setSelectedId(null);
        setMode('new');
        setStage('details');
        setEditing(true);
      } else {
        setSelectedId(null);
        setMode('new');
        setStage('select');
        setEditing(false);
      }
    }
    setSettled(true);
  }, [book, contactEdited, edited, form]);

  useImperativeHandle(
    ref,
    () => ({
      async persistIfRequested() {
        if (!saveCheckedRef.current || selectedIdRef.current) return true;
        if (pending.current) return false;
        pending.current = true;
        setSaveError('');
        onPending?.(true);
        try {
          const save = () =>
            commerceApi.createAddress(addressBody({ ...valuesRef.current, label: 'Home' }));
          await (withSession ? withSession(save) : save());
          setSaveChecked(false);
          return true;
        } catch (error) {
          if (error?.code === HTTP_ERROR_CODES.UNAUTHENTICATED) return false;
          setSaveError(describeCommerceError(error, 'save this address'));
          return false;
        } finally {
          pending.current = false;
          onPending?.(false);
        }
      },
    }),
    [onPending, withSession],
  );

  const placeForm = {
    values: form.values,
    errors: form.errors,
    fieldId: form.fieldId,
    setValue(name, value) {
      edited.current.add(name);
      form.setValue(name, value);
    },
  };

  const chooseAddress = (address, { openEditor = false } = {}) => {
    edited.current = new Set();
    setSelectedId(address.id);
    setMode('saved');
    setStage('details');
    setEditing(openEditor);
    setConfirmed(null);
    setSaveChecked(false);
    setSaveError('');
    form.replace(fromSaved(address, valuesRef.current));
  };

  const addNew = () => {
    edited.current = new Set();
    setSelectedId(null);
    setMode('new');
    setStage('select');
    setEditing(false);
    setConfirmed(null);
    setSaveError('');
    form.replace(blankPlace(valuesRef.current));
  };

  const confirmLocation = (suggestion) => {
    const next = { ...valuesRef.current };
    const resolved = suggestion?.resolved !== false;
    for (const name of PLACE_KEYS) {
      if (edited.current.has(name)) continue;
      const value = typeof suggestion?.[name] === 'string' ? suggestion[name].trim() : '';
      if (!resolved && !value) continue;
      if (name === 'state' && value && !INDIAN_STATES.includes(value)) continue;
      if (name === 'pinCode' && value && !PIN.test(value)) continue;
      next[name] = value;
    }
    next.country = COUNTRY.code;
    const latitude = Number(suggestion?.latitude);
    const longitude = Number(suggestion?.longitude);
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
      next.latitude = latitude;
      next.longitude = longitude;
      next.located = true;
    }
    form.replace(next);
    setConfirmed(suggestion ?? null);
    setSelectedId(null);
    setMode('new');
    setStage('details');
    setEditing(true);
    const focusName = GAPS.find(([name]) => !String(next[name] ?? '').trim())?.[0] ?? 'house';
    requestAnimationFrame(() => document.getElementById(form.fieldId(focusName))?.focus());
  };

  if (!settled) {
    return (
      <p className={styles.note} role="status">
        Loading your saved addresses…
      </p>
    );
  }

  const addresses = book.addresses;
  const canSave =
    stage === 'details' && mode === 'new' && !selectedId && addresses.length < MAX_ADDRESSES;
  const missing = GAPS.filter(([name]) => !String(form.values[name] ?? '').trim());
  const showAddressForm = mode === 'new' || editing;
  const showLocationStage = mode === 'new' && stage === 'select';

  return (
    <div className={styles.delivery} data-testid="checkout-delivery">
      {book.status === 'error' && (
        <p className={styles.warning} data-testid="saved-addresses-error">
          Your saved addresses could not be loaded. You can enter the address below.
        </p>
      )}
      {addresses.length > 0 && (
        <div data-testid="saved-address-picker" className={styles.picker}>
          <p className={styles.pickerLabel}>Saved addresses</p>
          <ul className={styles.cards} aria-label="Saved addresses">
            {addresses.map((address) => {
              const selected = address.id === selectedId && mode === 'saved';
              return (
                <li key={address.id} className={styles.card} data-selected={selected || undefined}>
                  <button
                    type="button"
                    className={styles.cardSelect}
                    aria-pressed={selected}
                    onClick={() => chooseAddress(address)}
                  >
                    <span className={styles.cardHeading}>
                      <span className={styles.cardName}>{address.fullName}</span>
                      {address.isDefault && <span className={styles.badge}>Default</span>}
                    </span>
                    {selected && <span className="visually-hidden">Selected</span>}
                    {cardLines(address).map((line, index) => (
                      <span key={`${address.id}-${index}`} className={styles.cardMeta}>
                        {line}
                      </span>
                    ))}
                    {address.mobile && <span className={styles.cardMeta}>{address.mobile}</span>}
                  </button>
                  <Button
                    variant="text"
                    onClick={() => {
                      chooseAddress(address, { openEditor: true });
                      requestAnimationFrame(() =>
                        document.getElementById(form.fieldId('house'))?.focus(),
                      );
                    }}
                    aria-label={`Edit address: ${address.line1}`}
                  >
                    Edit
                  </Button>
                </li>
              );
            })}
          </ul>
          <div className={styles.cardActions}>
            <Button variant="secondary" onClick={addNew}>
              Add New Address
            </Button>
          </div>
          {mode === 'saved' && !editing && (
            <p className={styles.selectedNote} data-testid="using-saved-address">
              Delivering to the selected address. Choose Edit to change the written details, or Add
              New Address for a different location.
            </p>
          )}
        </div>
      )}

      {(showLocationStage || showAddressForm) && (
        <div
          className={styles.stage}
          data-testid="checkout-stage"
          data-stage={showLocationStage ? 'select' : 'details'}
        >
          {showLocationStage ? (
            <>
              <h3 className={styles.stageTitle}>Select a location</h3>
              <p className={styles.note}>
                Search, drag the pin, or use your current location. Confirming the pin fills only
                the parts the map actually identified.
              </p>
              <LocationPicker
                key={selectedId ?? 'draft'}
                initial={{ latitude: form.values.latitude, longitude: form.values.longitude }}
                onUseLocation={confirmLocation}
                confirmLabel="Confirm Location"
              />
              <div className={styles.stageActions}>
                <Button
                  variant="text"
                  onClick={() => {
                    setStage('details');
                    setEditing(true);
                  }}
                >
                  Enter address manually
                </Button>
              </div>
            </>
          ) : (
            <div id="checkout-address-details">
              <div className={styles.stageHead}>
                <h3 className={styles.stageTitle}>
                  {mode === 'saved' ? 'Edit delivery details' : 'Delivery details'}
                </h3>
                {mode === 'new' ? (
                  <Button variant="text" onClick={() => setStage('select')}>
                    Change location
                  </Button>
                ) : (
                  <Button variant="text" onClick={() => setEditing(false)}>
                    Done
                  </Button>
                )}
              </div>
              {confirmed && (
                <div className={styles.locationCard} data-testid="confirmed-location">
                  <p className={styles.locationLabel}>Selected location</p>
                  <p>{confirmed.formattedAddress || 'Location confirmed'}</p>
                  {confirmed.district && confirmed.district !== confirmed.city && (
                    <p className={styles.note}>District: {confirmed.district}</p>
                  )}
                  {Number(confirmed.accuracy) > 100 && (
                    <p className={styles.note}>
                      The device location was approximate. Check the pin.
                    </p>
                  )}
                  <p className={styles.note}>This pin does not confirm that we can deliver here.</p>
                </div>
              )}
              {missing.length > 0 && (
                <div className={styles.gaps} data-testid="address-gaps">
                  <p>Still needed</p>
                  <ul>
                    {missing.map(([name, label]) => (
                      <li key={name}>{label}</li>
                    ))}
                  </ul>
                </div>
              )}
              <FormFields
                fields={mode === 'new' ? withMissingHints(form.values) : CHECKOUT_PLACE_FIELDS}
                form={placeForm}
              />
              {canSave && (
                <Checkbox
                  label="Save this address for future orders"
                  hint="Only this delivery address is saved. Your account profile is not changed."
                  checked={saveChecked}
                  onChange={(event) => setSaveChecked(event.target.checked)}
                />
              )}
            </div>
          )}
        </div>
      )}

      {mode === 'new' && addresses.length >= MAX_ADDRESSES && stage === 'details' && (
        <p className={styles.warning}>
          You have saved the maximum number of addresses. This order can still use the address you
          enter here.
        </p>
      )}
      {saveError && (
        <p className={styles.warning} role="alert" data-testid="checkout-save-error">
          {saveError}
        </p>
      )}
    </div>
  );
});

export default CheckoutDelivery;
