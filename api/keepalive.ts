import { timingSafeEqual } from 'node:crypto';

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function isAuthorized(authHeader: string | null, secret: string): boolean {
  if (authHeader === null) {
    return false;
  }
  const expected = `Bearer ${secret}`;
  const actualBuf = Buffer.from(authHeader, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Vercel Cron endpoint that performs a lightweight read-only PostgREST query
 * against Supabase to keep Free-tier projects active.
 */
export async function GET(request: Request): Promise<Response> {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const rawSupabaseUrl = process.env.SUPABASE_URL?.trim() || process.env.VITE_SUPABASE_URL?.trim();
  const supabaseUrl = rawSupabaseUrl?.replace(/\/+$/, '');
  const supabaseSecretKey =
    process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!cronSecret || !supabaseUrl || !supabaseSecretKey) {
    return jsonResponse({ ok: false, error: 'keepalive_not_configured' }, 503);
  }

  if (!isAuthorized(request.headers.get('authorization'), cronSecret)) {
    return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
  }

  const upstreamHeaders: Record<string, string> = {
    apikey: supabaseSecretKey,
    Accept: 'application/json',
  };
  if (!supabaseSecretKey.startsWith('sb_secret_')) {
    upstreamHeaders.Authorization = `Bearer ${supabaseSecretKey}`;
  }

  try {
    const upstream = await fetch(`${supabaseUrl}/rest/v1/instance_settings?select=id&limit=1`, {
      method: 'GET',
      headers: upstreamHeaders,
      signal: AbortSignal.timeout(10_000),
    });

    if (!upstream.ok) {
      return jsonResponse(
        { ok: false, error: 'supabase_ping_failed', status: upstream.status },
        502,
      );
    }

    return jsonResponse({ ok: true, checkedAt: new Date().toISOString() }, 200);
  } catch {
    return jsonResponse({ ok: false, error: 'supabase_ping_error' }, 502);
  }
}
