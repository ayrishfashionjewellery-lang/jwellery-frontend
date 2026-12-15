import { normalizeApiBaseUrl } from '@jewellery/shared/constants';

/** Centralised, read-only view of public build-time configuration. */
export const env = Object.freeze({
  appName: import.meta.env.VITE_APP_NAME || 'Ayrish Jewels',
  apiBaseUrl: normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL),
  isDevelopment: import.meta.env.DEV,
});
