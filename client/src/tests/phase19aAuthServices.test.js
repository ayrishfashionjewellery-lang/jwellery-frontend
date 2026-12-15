import { describe, expect, it, vi } from 'vitest';

import { readLinkToken, safeReturnPath, signInPath } from '../services/account';
import { passwordCodePoints, validators } from '../services/checkout';
import {
  createHttpClient,
  describeHttpError,
  fieldErrorsFrom,
  HTTP_ERROR_CODES,
  HttpError,
} from '../services/http';

/** Phase 19A service-level tests. All network behaviour here is MOCKED (no backend). */

function jsonResponse(status, payload, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('HTTP client (MOCKED fetch)', () => {
  it('unwraps the envelope and sends same-origin credentials with JSON', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, { success: true, data: { a: 1 }, requestId: 'r1' }),
    );
    const http = createHttpClient({ baseUrl: '/api/v1', fetchImpl });
    const result = await http.patch('/me', { fullName: 'A' });
    expect(result.data).toEqual({ a: 1 });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('/api/v1/me');
    expect(init).toMatchObject({
      method: 'PATCH',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.body).toBe('{"fullName":"A"}');
  });

  it('trims a padded API base so requests stay on /api/v1', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, { success: true, data: {}, requestId: 'r1b' }),
    );
    const http = createHttpClient({ baseUrl: '/api/v1 ', fetchImpl });
    await http.get('/auth/session');
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/v1/auth/session');
  });

  it('normalises API errors with code, field details, request id and Retry-After', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(
        429,
        {
          success: false,
          error: { code: 'RATE_LIMITED', message: 'x' },
          requestId: 'r2',
        },
        { 'Retry-After': '120' },
      ),
    );
    const http = createHttpClient({ fetchImpl });
    const error = await http.post('/auth/login', {}).catch((e) => e);
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
      requestId: 'r2',
    });
    expect(error.retryAfter).toBe(120);
    expect(describeHttpError(error).message).toMatch(/wait about 2 minute/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('maps non-envelope responses by status (proxy 502/503, HTML 401/403)', async () => {
    for (const [status, code] of [
      [502, 'SERVICE_UNAVAILABLE'],
      [503, 'SERVICE_UNAVAILABLE'],
      [401, 'UNAUTHENTICATED'],
      [403, 'FORBIDDEN'],
      [500, 'INVALID_RESPONSE'],
    ]) {
      const http = createHttpClient({
        fetchImpl: async () => new Response('<html>', { status }),
      });
      await expect(http.get('/x')).rejects.toMatchObject({ status, code });
    }
  });

  it('retries an idempotent GET once after a network failure, never a mutation', async () => {
    const failing = vi.fn(async () => {
      throw new TypeError('offline');
    });
    const http = createHttpClient({ fetchImpl: failing });
    await expect(http.get('/auth/session')).rejects.toMatchObject({
      code: HTTP_ERROR_CODES.NETWORK_ERROR,
    });
    expect(failing).toHaveBeenCalledTimes(2);

    failing.mockClear();
    for (const call of [() => http.post('/auth/login', {}), () => http.patch('/me', {})]) {
      await expect(call()).rejects.toMatchObject({
        code: HTTP_ERROR_CODES.NETWORK_ERROR,
      });
    }
    await expect(http.delete('/x')).rejects.toBeInstanceOf(HttpError);
    expect(failing).toHaveBeenCalledTimes(3);
  });

  it('times out as TIMEOUT and lets a caller abort without a retry', async () => {
    const hanging = vi.fn(
      (url, init) =>
        new Promise((resolve, reject) => {
          init.signal.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    const http = createHttpClient({ fetchImpl: hanging, timeoutMs: 10 });
    await expect(http.post('/auth/login', {})).rejects.toMatchObject({
      code: 'TIMEOUT',
    });

    const controller = new AbortController();
    const pending = http.get('/auth/session', {
      signal: controller.signal,
      timeout: 10_000,
    });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('times out a stalled response body and keeps caller cancellation active after headers', async () => {
    let startBody;
    const fetchImpl = vi.fn(async (_url, { signal }) => ({
      json: () => {
        startBody?.();
        return new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason), {
            once: true,
          }),
        );
      },
    }));
    const http = createHttpClient({ fetchImpl, timeoutMs: 20 });
    await expect(http.post('/auth/login', {})).rejects.toMatchObject({
      code: 'TIMEOUT',
    });
    const controller = new AbortController();
    const bodyStarted = new Promise((resolve) => {
      startBody = resolve;
    });
    const pending = http.get('/auth/session', { signal: controller.signal });
    await bodyStarted;
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('maps validation details to known fields only', () => {
    const error = new HttpError({
      status: 400,
      code: 'VALIDATION_ERROR',
      details: [
        { path: 'body.email', message: 'Invalid email' },
        { path: 'body.role', message: 'Unrecognized' },
        { path: 'body.password', message: 'x'.repeat(500) },
      ],
    });
    expect(fieldErrorsFrom(error, ['email', 'password'])).toEqual({
      email: 'Invalid email',
      password: 'Check this field.',
    });
  });

  it('describes unexpected failures without raw server text', () => {
    const error = new HttpError({
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'E11000 dup',
    });
    const described = describeHttpError(error);
    expect(described.message).not.toMatch(/E11000/);
    expect(describeHttpError(new HttpError({ code: 'CSRF_REJECTED' })).message).toMatch(
      /could not be verified/,
    );
  });
});

describe('password policy (15–128 Unicode code points)', () => {
  it('counts code points, not UTF-16 units', () => {
    const emoji = '🔒';
    expect(emoji.length).toBe(2);
    expect(passwordCodePoints(emoji)).toBe(1);
    // 15 emoji = 30 UTF-16 units: accepted (15 code points).
    expect(validators.newPassword(emoji.repeat(15))).toBe('');
    // 14 emoji = 28 units would pass a naive length check but is only 14 code points.
    expect(validators.newPassword(emoji.repeat(14))).toMatch(/at least 15/);
    // 128 emoji = 256 units: accepted; 129 rejected.
    expect(validators.newPassword(emoji.repeat(128))).toBe('');
    expect(validators.newPassword(emoji.repeat(129))).toMatch(/128 characters or fewer/);
  });

  it('accepts spaces, does not trim, and has no composition rules', () => {
    expect(validators.newPassword('               ')).toBe('');
    expect(validators.newPassword('  fourteen ch  ')).toBe('');
    expect(validators.newPassword('a'.repeat(15))).toBe('');
    expect(validators.newPassword('a'.repeat(14))).not.toBe('');
    expect(validators.newPassword('a'.repeat(128))).toBe('');
    expect(validators.newPassword('a'.repeat(129))).not.toBe('');
  });

  it('rejects lone surrogates and allows any existing password length 1–128 at sign-in', () => {
    expect(validators.newPassword(`${'a'.repeat(20)}\uD800`)).toMatch(/cannot be used/);
    expect(validators.currentPassword('x')).toBe('');
    expect(validators.currentPassword('')).not.toBe('');
    expect(validators.currentPassword('a'.repeat(129))).not.toBe('');
  });
});

describe('safe return paths (open-redirect protection)', () => {
  it('keeps same-origin storefront paths', () => {
    expect(safeReturnPath('/account/profile')).toBe('/account/profile');
    expect(safeReturnPath('/shop?sort=new#top')).toBe('/shop?sort=new#top');
  });

  it('rejects external, protocol-relative, scripted and looping targets', () => {
    for (const bad of [
      'https://evil.example/',
      '//evil.example/path',
      '/\\evil.example',
      'javascript:alert(1)',
      ' /account',
      '/account\u0000',
      '/account/sign-in',
      '/account/verify-email?x=1',
      null,
      'a'.repeat(600),
    ]) {
      expect(safeReturnPath(bad)).toBe('/account');
    }
  });

  it('builds sign-in links with an encoded returnTo', () => {
    expect(signInPath({ pathname: '/account/orders', search: '' })).toBe(
      '/account/sign-in?returnTo=%2Faccount%2Forders',
    );
    expect(signInPath({ pathname: '/account', search: '' })).toBe('/account/sign-in');
    expect(signInPath({ pathname: '/account', search: '' }, { reason: 'expired' })).toBe(
      '/account/sign-in?reason=expired',
    );
  });
});

describe('link tokens', () => {
  const TOKEN = 'A'.repeat(43);

  it('reads the fragment token and returns a path without it', () => {
    expect(
      readLinkToken({
        pathname: '/account/verify-email',
        search: '?a=1',
        hash: `#token=${TOKEN}`,
      }),
    ).toEqual({
      token: TOKEN,
      present: true,
      cleanedPath: '/account/verify-email?a=1',
    });
  });

  it('accepts a query token for compatibility and rejects malformed ones', () => {
    expect(readLinkToken({ pathname: '/p', search: `?token=${TOKEN}` }).cleanedPath).toBe('/p');
    expect(readLinkToken({ pathname: '/p', search: '?token=short' })).toMatchObject({
      token: null,
      present: true,
    });
    expect(readLinkToken({ pathname: '/p' })).toEqual({
      token: null,
      present: false,
      cleanedPath: null,
    });
  });
});
