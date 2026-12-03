import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  apiBlob,
  apiFetch,
  buildUrl,
  clearToken,
  getToken,
  resolveApiBaseUrl,
  setToken,
  setUnauthorizedHandler,
} from './client.js';
import { parseFilename } from '../lib/download.js';

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

describe('api client and download helpers', () => {
  beforeEach(() => {
    clearToken();
    setUnauthorizedHandler(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearToken();
    setUnauthorizedHandler(null);
  });

  it('attaches Authorization Bearer and Content-Type JSON headers', async () => {
    setToken('secret-jwt');
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    const data = await apiFetch('/api/openings', { method: 'POST', body: { title: 'SWE' } });

    expect(data).toEqual({ ok: true });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBe('Bearer secret-jwt');
    expect(init.headers['Content-Type']).toBe('application/json');
  });

  it('buildUrl skips empty values and encodes parameters', () => {
    const url = buildUrl('http://localhost:5000/', '/api/applications', {
      q: 'Priya & Co',
      stage: 'APPLIED,SCREENING',
      empty: '',
      missing: undefined,
      nothing: null,
      page: 2,
    });

    expect(url).toBe(
      'http://localhost:5000/api/applications?q=Priya+%26+Co&stage=APPLIED%2CSCREENING&page=2',
    );
  });

  it('resolveApiBaseUrl strips trailing slash, falls back in dev, and throws in prod when missing', () => {
    expect(resolveApiBaseUrl({ VITE_API_URL: 'https://api.example.com///', DEV: false })).toBe(
      'https://api.example.com',
    );
    expect(resolveApiBaseUrl({ VITE_API_URL: '', DEV: true })).toBe('http://localhost:5000');
    expect(() => resolveApiBaseUrl({ VITE_API_URL: '', DEV: false })).toThrow(ApiError);
  });

  it('converts error envelopes into ApiError and defaults absent details to null', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(403, { error: { code: 'FORBIDDEN', message: 'Recruiters only' } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiFetch('/api/openings')).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      code: 'FORBIDDEN',
      message: 'Recruiters only',
      details: null,
    });
  });

  it('runs unauthorized handler once for normal 401s and never for login or health', async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    setToken('expired-jwt');

    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      apiFetch('/api/auth/login', { method: 'POST', body: { email: 'a@b.com', password: 'bad' } }),
    ).rejects.toBeInstanceOf(ApiError);
    await expect(apiFetch('/api/health')).rejects.toBeInstanceOf(ApiError);
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(getToken()).toBe('expired-jwt');

    await expect(apiFetch('/api/applications')).rejects.toBeInstanceOf(ApiError);
    await expect(apiFetch('/api/openings')).rejects.toBeInstanceOf(ApiError);

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(getToken()).toBeNull();
  });

  it('returns NETWORK ApiError on rejected fetch without retrying GET', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiFetch('/api/applications')).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK',
      message: 'Cannot reach the server. Check your connection and try again.',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('converts non-JSON 502 HTML body into Server error (502)', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      headers: new Headers({ 'content-type': 'text/html' }),
      text: async () => '<html><body>502 Bad Gateway</body></html>',
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiFetch('/api/dashboard')).rejects.toMatchObject({
      status: 502,
      message: 'Server error (502)',
    });
  });

  it('apiBlob returns blob and parses quoted, unquoted, missing, and spaced filenames', async () => {
    const csvBlob = new Blob(['a,b\r\n1,2\r\n'], { type: 'text/csv' });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({
          'content-disposition': 'attachment; filename="pipeline-2026-12-02.csv"',
        }),
        blob: async () => csvBlob,
      }),
    );

    const res = await apiBlob('/api/exports/pipeline.csv');
    expect(res.blob).toBe(csvBlob);
    expect(res.filename).toBe('pipeline-2026-12-02.csv');
    expect(parseFilename('attachment; filename=snapshot.csv')).toBe('snapshot.csv');
    expect(parseFilename('attachment; filename="my pipeline export.csv"')).toBe(
      'my pipeline export.csv',
    );
    expect(parseFilename(null)).toBe('pipeline.csv');
  });
});