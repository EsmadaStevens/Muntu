import { createHash, timingSafeEqual } from 'node:crypto';
import { createClient } from '@aws-amplifygen3/backend-client-js';

export const dynamic = 'force-dynamic';

/** How long the sign-in may take before it counts as a failure. The caller's own limit is 30 seconds. */
const SIGN_IN_TIMEOUT_MS = 15_000;

const NO_STORE = { 'cache-control': 'no-store' } as const;

function reply(body: Record<string, unknown>, status: number): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

/** Compare two secrets in constant time. Hashing first gives both sides the same length. */
function tokensMatch(given: string, expected: string): boolean {
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Keep-alive check, called on a schedule by an outside service (cron-job.org).
 *
 * It keeps the backend from being paused for lack of use, and it tells us when the backend is
 * paused or sign-in is broken, because then it answers 500 and the scheduler sends an alert.
 *
 *  - 503: KEEPALIVE_TOKEN is not set. The route fails closed: nobody can call it.
 *  - 401: no token, or the wrong one.
 *  - 503: the token is right but the keep-alive user or the backend address is not configured.
 *  - 200 { ok: true }: signed in as the keep-alive user and the session is valid.
 *  - 500 { ok: false }: sign-in or the session check failed, or took too long. This includes a paused backend.
 *
 * Nothing about the user, the session or the cause of a failure is returned. The token and the
 * keep-alive password are never logged or returned.
 */
export async function GET(request: Request) {
  const expected = process.env.KEEPALIVE_TOKEN;
  if (!expected) return reply({ error: 'Not configured' }, 503);

  const header = request.headers.get('authorization') ?? '';
  const given = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  if (!given || !tokensMatch(given, expected)) return reply({ error: 'Unauthorized' }, 401);

  const url = process.env.AMPLIFY_BACKEND_URL;
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  const email = process.env.KEEPALIVE_EMAIL;
  const password = process.env.KEEPALIVE_PASSWORD;
  if (!url || !key || !email || !password) return reply({ error: 'Not configured' }, 503);

  try {
    const backend = createClient(url, key);
    const signedIn = await withTimeout(backend.auth.signIn.email({ email, password }), SIGN_IN_TIMEOUT_MS);
    if (signedIn.error) return failed('sign-in', signedIn.error.status);

    const session = await withTimeout(backend.auth.getSession(), SIGN_IN_TIMEOUT_MS);
    if (session.error || !session.data?.session) return failed('session', session.error?.status);

    // Tidy up. A failure here does not matter, so it is not reported.
    await withTimeout(backend.auth.signOut(), SIGN_IN_TIMEOUT_MS).catch(() => undefined);
    return reply({ ok: true }, 200);
  } catch (e) {
    return failed(e instanceof Error && e.message === 'timeout' ? 'timeout' : 'exception');
  }
}

/** Log only the kind of failure and a status number. Never an email, a token or the SDK's message. */
function failed(kind: 'sign-in' | 'session' | 'timeout' | 'exception', status?: number): Response {
  console.error(`keep-alive failed: ${kind}${typeof status === 'number' ? ` (status ${status})` : ''}`);
  return reply({ ok: false }, 500);
}
