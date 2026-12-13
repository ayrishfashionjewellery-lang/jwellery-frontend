import { describe, expect, it, vi } from 'vitest';

import { recoverFromAssetLoadFailure } from '../utils/recoverFromAssetLoadFailure.js';

function preloadError(message = 'Failed to fetch dynamically imported module: /assets/Modal.js') {
  return Object.assign(new Event('vite:preloadError', { cancelable: true }), {
    payload: new TypeError(message),
  });
}

function browserTab() {
  const values = new Map();
  return {
    location: { pathname: '/admin/collections', search: '?page=2', reload: vi.fn() },
    sessionStorage: {
      getItem: (key) => values.get(key),
      setItem: (key, value) => values.set(key, value),
    },
  };
}

describe('production asset load recovery', () => {
  it('reloads the current page once and lets a persistent asset failure reach the error boundary', () => {
    const browser = browserTab();
    const first = preloadError();
    const persistent = preloadError();

    recoverFromAssetLoadFailure(first, browser);
    recoverFromAssetLoadFailure(persistent, browser);

    expect(browser.location.reload).toHaveBeenCalledTimes(1);
    expect(first.defaultPrevented).toBe(true);
    expect(persistent.defaultPrevented).toBe(false);
  });

  it('leaves module code errors and failures in tabs without storage to the error boundary', () => {
    const browser = browserTab();
    const codeError = preloadError('Cannot read properties of undefined');
    const missingAsset = preloadError('Unable to preload CSS for /assets/Modal.css');
    browser.sessionStorage.getItem = () => {
      throw new DOMException('Storage is disabled', 'SecurityError');
    };

    recoverFromAssetLoadFailure(codeError, browser);
    recoverFromAssetLoadFailure(missingAsset, browser);

    expect(browser.location.reload).not.toHaveBeenCalled();
    expect(codeError.defaultPrevented).toBe(false);
    expect(missingAsset.defaultPrevented).toBe(false);
  });
});
