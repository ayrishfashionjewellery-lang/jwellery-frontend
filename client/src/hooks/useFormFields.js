import { useCallback, useState } from 'react';

import { hasErrors, validateValues } from '../services/checkout';

/**
 * In-memory form state with local validation. Values live only in React state (never Web
 * Storage, never logged). Errors appear after the first submit attempt and then update as the
 * customer types. `submit()` returns the errors and focuses the first invalid field.
 */
export function useFormFields({ initialValues, schema, idPrefix }) {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [attempted, setAttempted] = useState(false);

  const fieldId = useCallback((name) => `${idPrefix}-${name}`, [idPrefix]);

  const setValue = (name, value) => {
    const next = { ...values, [name]: value };
    setValues(next);
    if (attempted) setErrors(validateValues(next, schema));
  };

  const submit = () => {
    const next = validateValues(values, schema);
    setErrors(next);
    setAttempted(true);
    if (hasErrors(next)) {
      const first = Object.keys(schema).find((name) => next[name]);
      requestAnimationFrame(() => document.getElementById(fieldId(first))?.focus());
    }
    return next;
  };

  /** Shows errors returned by the API (already mapped to field names) and focuses the first. */
  const setServerErrors = (serverErrors) => {
    setErrors(serverErrors);
    setAttempted(true);
    const first = Object.keys(schema).find((name) => serverErrors[name]);
    if (first) requestAnimationFrame(() => document.getElementById(fieldId(first))?.focus());
  };

  const reset = (nextValues = initialValues) => {
    setValues(nextValues);
    setErrors({});
    setAttempted(false);
  };

  /** Replaces values without clearing a submit attempt, so a location confirm keeps errors current. */
  const replace = (nextValues) => {
    setValues(nextValues);
    setErrors((current) => (attempted ? validateValues(nextValues, schema) : current));
  };

  return { values, errors, attempted, setValue, submit, reset, replace, fieldId, setServerErrors };
}
