import { ERROR_CODES } from '../constants/api.js';

/** Error thrown for every failed API call, normalised to the API error contract. */
export class ApiClientError extends Error {
  constructor({ message, status = 0, code = ERROR_CODES.INTERNAL_ERROR, details = [], requestId }) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

function joinUrl(baseUrl, path) {
  const base = String(baseUrl).trim().replace(/\/+$/, '');
  const suffix = String(path).trim().replace(/^\/+/, '');
  return `${base}/${suffix}`;
}

async function parseJson(response) {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/**
 * Minimal fetch-based client for the REST API. Framework-agnostic: server-state caching
 * (TanStack Query) can wrap it later without changing call sites.
 */
export function createApiClient({ baseUrl, fetchImpl, defaultHeaders = {} } = {}) {
  if (!baseUrl) {
    throw new Error('createApiClient requires a baseUrl');
  }

  async function request(path, { method = 'GET', body, headers = {}, signal } = {}) {
    const doFetch = fetchImpl ?? globalThis.fetch;
    let response;

    try {
      response = await doFetch(joinUrl(baseUrl, path), {
        method,
        signal,
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...defaultHeaders,
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      throw new ApiClientError({
        message: 'Unable to reach the server',
        code: ERROR_CODES.NETWORK_ERROR,
      });
    }

    const payload = await parseJson(response);

    if (!payload || typeof payload.success !== 'boolean') {
      throw new ApiClientError({
        message: 'Unexpected response from the server',
        status: response.status,
        code: ERROR_CODES.INVALID_RESPONSE,
      });
    }

    if (!response.ok || !payload.success) {
      throw new ApiClientError({
        message: payload.error?.message ?? 'Request failed',
        status: response.status,
        code: payload.error?.code ?? ERROR_CODES.INTERNAL_ERROR,
        details: payload.error?.details ?? [],
        requestId: payload.requestId,
      });
    }

    return payload;
  }

  return {
    request,
    get: (path, options) => request(path, { ...options, method: 'GET' }),
  };
}
