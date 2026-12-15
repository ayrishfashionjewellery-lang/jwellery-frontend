import { API_BASE_PATH, ERROR_CODES } from '@jewellery/shared/constants';

/**
 * Storefront HTTP client (Phase 19A). Client-local on purpose: `@jewellery/shared/api` is shared
 * with the admin app and stays unchanged.
 *
 * - JSON envelope `{ success, data, meta?, requestId }` / `{ success: false, error }`.
 * - Session cookies are HttpOnly and set by the API on the same origin (reverse proxy), so
 *   requests use `credentials: 'same-origin'`. No token is ever read, stored or sent by script.
 * - CSRF: the API requires an exact trusted `Origin` on mutations, which the browser sends itself.
 *   There is no CSRF token to fetch; a rejection surfaces as `CSRF_REJECTED`.
 * - Timeouts and caller cancellation share one AbortController. A caller abort rethrows the
 *   AbortError; a timeout becomes `TIMEOUT`.
 * - Retries: only idempotent GETs, once, after a network failure or timeout. Mutations are never
 *   retried automatically.
 * - Nothing here logs request bodies, cookies or responses.
 */
export const HTTP_ERROR_CODES = Object.freeze({
  ...ERROR_CODES,
  TIMEOUT: 'TIMEOUT',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  TOKEN_INVALID: 'TOKEN_INVALID',
  CSRF_REJECTED: 'CSRF_REJECTED',
});

export class HttpError extends Error {
  constructor({ message, status = 0, code, details = [], requestId, retryAfter = null }) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code ?? HTTP_ERROR_CODES.INTERNAL_ERROR;
    this.details = Array.isArray(details) ? details : [];
    this.requestId = requestId;
    this.retryAfter = retryAfter;
  }
}

export const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * Extra request headers are allow-listed: only `Idempotency-Key` (Phase 17 merges). Credentials
 * and authorization headers can never be set by script, so session handling stays cookie-only.
 */
const ALLOWED_HEADERS = new Set(['Idempotency-Key']);
function safeHeaders(headers) {
  if (!headers) return {};
  return Object.fromEntries(
    Object.entries(headers).filter(
      ([name, value]) => ALLOWED_HEADERS.has(name) && typeof value === 'string',
    ),
  );
}

function joinUrl(baseUrl, path) {
  const base = String(baseUrl).trim().replace(/\/+$/, '');
  const suffix = String(path).trim().replace(/^\/+/, '');
  return `${base}/${suffix}`;
}

function retryAfterSeconds(response) {
  const value = Number(response.headers?.get?.('Retry-After'));
  return Number.isFinite(value) && value > 0 ? value : null;
}

async function readJson(response, signal) {
  try {
    return await response.json();
  } catch (error) {
    if (signal.aborted || error?.name === 'AbortError') throw error;
    return undefined;
  }
}

/** Maps a status without a usable envelope to a stable code (proxies, gateways, HTML errors). */
function codeForStatus(status) {
  if (status === 401) return HTTP_ERROR_CODES.UNAUTHENTICATED;
  if (status === 403) return HTTP_ERROR_CODES.FORBIDDEN;
  if (status === 404) return HTTP_ERROR_CODES.NOT_FOUND;
  if (status === 429) return HTTP_ERROR_CODES.RATE_LIMITED;
  if (status === 502 || status === 503 || status === 504) {
    return HTTP_ERROR_CODES.SERVICE_UNAVAILABLE;
  }
  return HTTP_ERROR_CODES.INVALID_RESPONSE;
}

export function createHttpClient({
  baseUrl = API_BASE_PATH,
  fetchImpl,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  async function once(path, { method, body, signal, timeout, headers }) {
    const doFetch = fetchImpl ?? globalThis.fetch;
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeout);
    const onAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }

    let response;
    let payload;
    try {
      response = await doFetch(joinUrl(baseUrl, path), {
        method,
        signal: controller.signal,
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...safeHeaders(headers),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      payload = await readJson(response, controller.signal);
      controller.signal.throwIfAborted();
    } catch (error) {
      if (signal?.aborted) throw error;
      if (timedOut) {
        throw new HttpError({
          message: 'The request took too long',
          code: HTTP_ERROR_CODES.TIMEOUT,
        });
      }
      throw new HttpError({
        message: 'Unable to reach the server',
        code: HTTP_ERROR_CODES.NETWORK_ERROR,
      });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }

    if (!payload || typeof payload.success !== 'boolean') {
      throw new HttpError({
        message: 'Unexpected response from the server',
        status: response.status,
        code: codeForStatus(response.status),
        retryAfter: retryAfterSeconds(response),
      });
    }
    if (!response.ok || !payload.success) {
      throw new HttpError({
        message: payload.error?.message ?? 'Request failed',
        status: response.status,
        code: payload.error?.code ?? codeForStatus(response.status),
        details: payload.error?.details,
        requestId: payload.requestId,
        retryAfter: retryAfterSeconds(response),
      });
    }
    return payload;
  }

  async function request(
    path,
    { method = 'GET', body, signal, timeout = timeoutMs, headers } = {},
  ) {
    try {
      return await once(path, { method, body, signal, timeout, headers });
    } catch (error) {
      const retryable =
        method === 'GET' &&
        error instanceof HttpError &&
        (error.code === HTTP_ERROR_CODES.NETWORK_ERROR || error.code === HTTP_ERROR_CODES.TIMEOUT);
      if (!retryable || signal?.aborted) throw error;
      return once(path, { method, body, signal, timeout, headers });
    }
  }

  return {
    request,
    get: (path, options) => request(path, { ...options, method: 'GET' }),
    post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
    put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
    patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
    delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
  };
}

/**
 * Field errors from a `VALIDATION_ERROR`: `[{ path: 'body.email', message }]` →
 * `{ email: message }`, keeping only names the form knows (never echoing unknown fields).
 */
export function fieldErrorsFrom(error, knownFields, messages = {}) {
  if (!(error instanceof HttpError) || error.code !== HTTP_ERROR_CODES.VALIDATION_ERROR) return {};
  const result = {};
  for (const detail of error.details) {
    const name = String(detail?.path ?? '').replace(/^(body|query|params)\./, '');
    if (!knownFields.includes(name) || result[name]) continue;
    const serverMessage =
      typeof detail?.message === 'string' && detail.message.length <= 160 ? detail.message : '';
    result[name] = messages[name] ?? (serverMessage || 'Check this field.');
  }
  return result;
}
