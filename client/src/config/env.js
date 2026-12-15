import { API_BASE_PATH } from '@jewellery/shared/constants';

/** Centralised, read-only view of public build-time configuration. */
export const env = Object.freeze({
  appName: import.meta.env.VITE_APP_NAME || 'Ayrish Jewels',
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || API_BASE_PATH,
  isDevelopment: import.meta.env.DEV,
});
