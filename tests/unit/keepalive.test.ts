// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../../api/keepalive';

const TEST_URL = 'https://example.supabase.co';
const TEST_SECRET_KEY = 'sb_secret_test_key';
const TEST_LEGACY_KEY = 'legacy-jwt-service-role-key';
const TEST_CRON_SECRET = 'test-cron-secret';

function createRequest(authHeader?: string): Request {
  const headers = new Headers();
  if (authHeader !== undefined) {
    headers.set('authorization', authHeader);
  }
  return new Request('https://example.vercel.app/api/keepalive', {
    method: 'GET',
    headers,
  });
}

function stubValidEnv(overrides: Record<string, string> = {}): void {
  vi.stubEnv('CRON_SECRET', TEST_CRON_SECRET);
  vi.stubEnv('SUPABASE_URL', TEST_URL);
  vi.stubEnv('VITE_SUPABASE_URL', '');
  vi.stubEnv('SUPABASE_SECRET_KEY', TEST_SECRET_KEY);
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
  for (const [key, value] of Object.entries(overrides)) {
    vi.stubEnv(key, value);
  }
}

describe('GET /api/keepalive', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('returns 503 when CRON_SECRET is missing without calling fetch', async () => {
    stubValidEnv({ CRON_SECRET: '' });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET(createRequest(`Bearer ${TEST_CRON_SECRET}`));
    const body = (await response.json()) as { ok: boolean; error: string };

    expect(response.status).toBe(503);
    expect(body).toEqual({ ok: false, error: 'keepalive_not_configured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns 503 when both secret keys or Supabase URL are missing without calling fetch', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    stubValidEnv({ SUPABASE_SECRET_KEY: '', SUPABASE_SERVICE_ROLE_KEY: '' });
    const missingKeyResponse = await GET(createRequest(`Bearer ${TEST_CRON_SECRET}`));
    expect(missingKeyResponse.status).toBe(503);
    expect(await missingKeyResponse.json()).toEqual({
      ok: false,
      error: 'keepalive_not_configured',
    });

    stubValidEnv({ SUPABASE_URL: '', VITE_SUPABASE_URL: '' });
    const missingUrlResponse = await GET(createRequest(`Bearer ${TEST_CRON_SECRET}`));
    expect(missingUrlResponse.status).toBe(503);
    expect(await missingUrlResponse.json()).toEqual({
      ok: false,
      error: 'keepalive_not_configured',
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns 401 when authorization header is missing, malformed, or wrong', async () => {
    stubValidEnv();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const cases = [
      undefined,
      TEST_CRON_SECRET,
      `Basic ${TEST_CRON_SECRET}`,
      'Bearer wrong-secret-val', // same length as TEST_CRON_SECRET
      'Bearer wrong', // different length
    ];

    for (const header of cases) {
      const response = await GET(createRequest(header));
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ ok: false, error: 'unauthorized' });
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends only apikey header (no Authorization) for sb_secret_ keys and strips trailing slashes', async () => {
    stubValidEnv({ SUPABASE_URL: `${TEST_URL}///` });
    const fetchMock = vi.fn().mockResolvedValue(new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET(createRequest(`Bearer ${TEST_CRON_SECRET}`));
    const body = (await response.json()) as { ok: boolean; checkedAt: string };

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(body.ok).toBe(true);
    expect(Number.isNaN(Date.parse(body.checkedAt))).toBe(false);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toBe(`${TEST_URL}/rest/v1/instance_settings?select=id&limit=1`);
    expect(init.method).toBe('GET');
    expect(init.headers).toEqual({
      apikey: TEST_SECRET_KEY,
      Accept: 'application/json',
    });
  });

  it('supports backward-compatible fallback to legacy SUPABASE_SERVICE_ROLE_KEY with Bearer header', async () => {
    stubValidEnv({
      SUPABASE_SECRET_KEY: '',
      SUPABASE_SERVICE_ROLE_KEY: TEST_LEGACY_KEY,
    });
    const fetchMock = vi.fn().mockResolvedValue(new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET(createRequest(`Bearer ${TEST_CRON_SECRET}`));
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.headers).toEqual({
      apikey: TEST_LEGACY_KEY,
      Authorization: `Bearer ${TEST_LEGACY_KEY}`,
      Accept: 'application/json',
    });
  });

  it('falls back to VITE_SUPABASE_URL when SUPABASE_URL is unset', async () => {
    stubValidEnv({
      SUPABASE_URL: '',
      VITE_SUPABASE_URL: `${TEST_URL}/`,
    });

    const fetchMock = vi.fn().mockResolvedValue(new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET(createRequest(`Bearer ${TEST_CRON_SECRET}`));
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toBe(`${TEST_URL}/rest/v1/instance_settings?select=id&limit=1`);
  });

  it('returns 502 when upstream responds with HTTP 500', async () => {
    stubValidEnv();
    const fetchMock = vi.fn().mockResolvedValue(new Response('error', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET(createRequest(`Bearer ${TEST_CRON_SECRET}`));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      ok: false,
      error: 'supabase_ping_failed',
      status: 500,
    });
  });

  it('returns 502 when fetch rejects with a network error', async () => {
    stubValidEnv();
    const fetchMock = vi.fn().mockRejectedValue(new Error('network failure'));
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET(createRequest(`Bearer ${TEST_CRON_SECRET}`));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      ok: false,
      error: 'supabase_ping_error',
    });
  });
});
