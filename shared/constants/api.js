export const API_VERSION = 'v1';
export const API_BASE_PATH = `/api/${API_VERSION}`;
export const REQUEST_ID_HEADER = 'X-Request-Id';

/**
 * Build-time API bases are inlined as-is. A trailing space still passes a truthiness check and
 * then misses the `/api/v1` mount (`/api/v1%20/...` → 404). Trim, and fall back when nothing remains.
 */
export function normalizeApiBaseUrl(value, fallback = API_BASE_PATH) {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed || fallback;
}

/** Machine-readable error codes shared by the API and its clients. */
export const ERROR_CODES = Object.freeze({
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_JSON: 'INVALID_JSON',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  NOT_FOUND: 'NOT_FOUND',
  RATE_LIMITED: 'RATE_LIMITED',
  CORS_REJECTED: 'CORS_REJECTED',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  NETWORK_ERROR: 'NETWORK_ERROR',
  INVALID_RESPONSE: 'INVALID_RESPONSE',
});
