import { createApiClient, ApiClientError } from '@jewellery/shared/api';
import { ERROR_CODES } from '@jewellery/shared/constants';

import { env } from '../config/env.js';

export const ADMIN_SESSION_HEADER = 'X-Ayra-Session';

const baseClient = createApiClient({
  baseUrl: env.apiBaseUrl,
  defaultHeaders: { [ADMIN_SESSION_HEADER]: 'admin' },
});

const unauthorizedListeners = new Set();

/** Registers a callback fired whenever an API call fails with 401 UNAUTHENTICATED. */
export function onApiUnauthorized(listener) {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

function notifyUnauthorizedIfNeeded(path, error) {
  if (
    error?.status === 401 &&
    error?.code === 'UNAUTHENTICATED' &&
    !String(path).startsWith('/auth/login')
  ) {
    unauthorizedListeners.forEach((fn) => fn(error));
  }
}

function joinApiUrl(baseUrl, path) {
  const base = String(baseUrl).trim().replace(/\/+$/, '');
  const suffix = String(path).trim().replace(/^\/+/, '');
  return `${base}/${suffix}`;
}

/**
 * Wraps the shared API client cleanly so protected endpoints returning 401 notify
 * AuthContext immediately and prevent stale administrator views from lingering after expiry.
 */
export const apiClient = {
  async request(path, options) {
    try {
      return await baseClient.request(path, options);
    } catch (error) {
      notifyUnauthorizedIfNeeded(path, error);
      throw error;
    }
  },
  async requestRaw(path, { method = 'POST', body, contentType, headers = {}, signal } = {}) {
    let response;
    try {
      response = await globalThis.fetch(joinApiUrl(env.apiBaseUrl, path), {
        method,
        signal,
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          [ADMIN_SESSION_HEADER]: 'admin',
          ...(contentType ? { 'Content-Type': contentType } : {}),
          ...headers,
        },
        body,
      });
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      throw new ApiClientError({
        message: 'Unable to reach the server',
        code: ERROR_CODES.NETWORK_ERROR,
      });
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      payload = undefined;
    }

    if (!payload || typeof payload.success !== 'boolean') {
      throw new ApiClientError({
        message: 'Unexpected response from the server',
        status: response.status,
        code: ERROR_CODES.INVALID_RESPONSE,
      });
    }

    if (!response.ok || !payload.success) {
      const apiErr = new ApiClientError({
        message: payload.error?.message ?? 'Request failed',
        status: response.status,
        code: payload.error?.code ?? ERROR_CODES.INTERNAL_ERROR,
        details: payload.error?.details ?? [],
        requestId: payload.requestId,
      });
      notifyUnauthorizedIfNeeded(path, apiErr);
      throw apiErr;
    }

    return payload;
  },
  get(path, options) {
    return this.request(path, { ...options, method: 'GET' });
  },
  post(path, body, options) {
    return this.request(path, { ...options, method: 'POST', body });
  },
  put(path, body, options) {
    return this.request(path, { ...options, method: 'PUT', body });
  },
  patch(path, body, options) {
    return this.request(path, { ...options, method: 'PATCH', body });
  },
  delete(path, options) {
    return this.request(path, { ...options, method: 'DELETE' });
  },
};
