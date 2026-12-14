import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import * as frontendApi from '../constants/api.js';

/*
 * The backend owns its own copy of the API contract constants so that each project installs and
 * runs on its own (ADR-029). When both folders are checked out together, this test fails if the
 * two copies drift. In a frontend-only checkout it is skipped.
 */
const backendConstants =
  process.env.BACKEND_API_CONSTANTS_PATH ||
  fileURLToPath(new URL('../../../backend/src/constants/api.js', import.meta.url));
const backendPresent = existsSync(backendConstants);

describe.skipIf(!backendPresent)('API contract parity with the backend', () => {
  it('base path, request-id header and error codes match', async () => {
    const backendApi = await import(pathToFileURL(backendConstants).href);
    expect(backendApi.API_VERSION).toBe(frontendApi.API_VERSION);
    expect(backendApi.API_BASE_PATH).toBe(frontendApi.API_BASE_PATH);
    expect(backendApi.REQUEST_ID_HEADER).toBe(frontendApi.REQUEST_ID_HEADER);
    expect(backendApi.ERROR_CODES).toEqual(frontendApi.ERROR_CODES);
  });
});
