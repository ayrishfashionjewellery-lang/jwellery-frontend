import { describe, expect, it, vi } from 'vitest';

import { ApiClientError, createApiClient } from '../api/createApiClient.js';

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('createApiClient', () => {
  it('returns the payload of a successful response', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        jsonResponse(200, { success: true, data: { status: 'healthy' }, requestId: 'r1' }),
      );
    const client = createApiClient({ baseUrl: '/api/v1/', fetchImpl });

    const payload = await client.get('/health');

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/v1/health',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(payload.data.status).toBe('healthy');
  });

  it('throws an ApiClientError carrying the API error contract', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse(503, {
        success: false,
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Service is not ready', details: [] },
        requestId: 'r2',
      }),
    );
    const client = createApiClient({ baseUrl: '/api/v1', fetchImpl });

    await expect(client.get('/ready')).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      requestId: 'r2',
    });
  });

  it('reports network failures as NETWORK_ERROR', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const client = createApiClient({ baseUrl: '/api/v1', fetchImpl });

    const error = await client.get('/health').catch((caught) => caught);

    expect(error).toBeInstanceOf(ApiClientError);
    expect(error.code).toBe('NETWORK_ERROR');
  });

  it('reports non-JSON responses as INVALID_RESPONSE', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('<html>', { status: 502 }));
    const client = createApiClient({ baseUrl: '/api/v1', fetchImpl });

    await expect(client.get('/health')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('includes configured defaultHeaders such as admin session isolation headers', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(jsonResponse(200, { success: true, data: {}, requestId: 'r3' }));
    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl,
      defaultHeaders: { 'X-Ayra-Session': 'admin' },
    });

    await client.get('/auth/session');

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/v1/auth/session',
      expect.objectContaining({
        credentials: 'same-origin',
        headers: expect.objectContaining({ 'X-Ayra-Session': 'admin' }),
      }),
    );
  });

  it('drops surrounding whitespace so a padded base still hits /api/v1', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(jsonResponse(200, { success: true, data: {}, requestId: 'r4' }));
    const client = createApiClient({ baseUrl: '/api/v1 ', fetchImpl });

    await client.get('/auth/session');

    expect(fetchImpl).toHaveBeenCalledWith('/api/v1/auth/session', expect.any(Object));
  });
});
