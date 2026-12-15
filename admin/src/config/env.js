import { normalizeApiBaseUrl } from '@jewellery/shared/constants';

/**
 * Resolves public build-time admin configuration.
 *
 * Preview mode is compiled strictly for non-production environments: whenever `isProduction` is
 * true, `dataMode` locks to `'api'` and `allowDevPreview` locks to `false` regardless of env flags.
 */
export function resolveAdminEnv(metaEnv = import.meta.env) {
  const isProduction = Boolean(metaEnv?.PROD);
  const isDevelopment = Boolean(metaEnv?.DEV) && !isProduction;
  const requestedMode = metaEnv?.VITE_ADMIN_DATA_MODE === 'preview' ? 'preview' : 'api';
  const dataMode = isProduction ? 'api' : requestedMode;

  return Object.freeze({
    appName: metaEnv?.VITE_APP_NAME || 'Ayrish Jewels Admin',
    apiBaseUrl: normalizeApiBaseUrl(metaEnv?.VITE_API_BASE_URL),
    isDevelopment,
    isProduction,
    dataMode,
    allowDevPreview: isDevelopment && dataMode === 'preview',
    allowDevBusinessIntegration: isDevelopment && metaEnv?.VITE_ADM03_DATA_MODE === 'integration',
    allowDevBusinessPreview:
      isDevelopment && (dataMode === 'preview' || metaEnv?.VITE_ADM03_DATA_MODE === 'preview'),
  });
}

export const env = resolveAdminEnv();
