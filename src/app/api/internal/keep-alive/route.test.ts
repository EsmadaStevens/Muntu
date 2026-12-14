import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The route calls the backend through the SDK. The tests replace the SDK with a fake, so no network is used.
const fake = vi.hoisted(() => ({
  signIn: vi.fn(),
  getSession: vi.fn(),
  signOut: vi.fn(),
  createClient: vi.fn(),
}));

vi.mock('@aws-amplifygen3/backend-client-js', () => ({
  createClient: (...args: unknown[]) => {
    fake.createClient(...args);
    return { auth: { signIn: { email: fake.signIn }, getSession: fake.getSession, signOut: fake.signOut } };
  },
}));

import * as route from './route';

const TOKEN = 'test-keepalive-token-value';
const ENV = {
  KEEPALIVE_TOKEN: TOKEN,
  KEEPALIVE_EMAIL: 'keepalive.user@example.invalid',
  KEEPALIVE_PASSWORD: 'test-password-not-real',
  AMPLIFY_BACKEND_URL: 'https://backend.example.invalid',
  AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'test-publishable-key',
};

const call = (headers: Record<string, string> = {}) =>
  route.GET(new Request('https://app.example.invalid/api/internal/keep-alive', { headers }));

const withToken = (token = TOKEN) => ({ authorization: `Bearer ${token}` });

function setEnv(values: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(values)) {
    if (v === undefined) vi.stubEnv(k, undefined as unknown as string);
    else vi.stubEnv(k, v);
  }
}

beforeEach(() => {
  setEnv(ENV);
  fake.createClient.mockClear();
  fake.signIn.mockReset().mockResolvedValue({ data: { session: { user: { email: ENV.KEEPALIVE_EMAIL } } }, error: null });
  fake.getSession.mockReset().mockResolvedValue({ data: { session: { user: { email: ENV.KEEPALIVE_EMAIL } } }, error: null });
  fake.signOut.mockReset().mockResolvedValue({ error: null });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('GET /api/internal/keep-alive: the token', () => {
  it('answers 401 with no Authorization header', async () => {
    const res = await call();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
  });

  it('answers 401 with a wrong token', async () => {
    const res = await call(withToken('wrong-token'));
    expect(res.status).toBe(401);
  });

  it('answers 401 for a token that is the right one with something added or removed', async () => {
    for (const t of [TOKEN + 'x', TOKEN.slice(0, -1), TOKEN.toUpperCase(), ` ${TOKEN}`, '']) {
      expect((await call(withToken(t))).status, JSON.stringify(t)).toBe(401);
    }
  });

  it('answers 401 for other schemes and for the bare token', async () => {
    expect((await call({ authorization: TOKEN })).status).toBe(401);
    expect((await call({ authorization: `Basic ${TOKEN}` })).status).toBe(401);
    expect((await call({ authorization: 'Bearer' })).status).toBe(401);
  });

  it('answers 401 for a very long token and for accented text, without throwing', async () => {
    expect((await call(withToken('a'.repeat(100_000)))).status).toBe(401);
    expect((await call(withToken('tökén-ñ-é'))).status).toBe(401);
  });

  it('does not sign in or touch the backend when the token is missing or wrong', async () => {
    await call();
    await call(withToken('wrong'));
    expect(fake.createClient).not.toHaveBeenCalled();
    expect(fake.signIn).not.toHaveBeenCalled();
  });
});

describe('GET /api/internal/keep-alive: not configured', () => {
  it('answers 503 when KEEPALIVE_TOKEN is not set, whatever the request carries', async () => {
    setEnv({ KEEPALIVE_TOKEN: undefined });
    for (const headers of [{}, withToken(), withToken('anything')]) {
      const res = await call(headers);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: 'Not configured' });
    }
    expect(fake.signIn).not.toHaveBeenCalled();
  });

  it('answers 503 when KEEPALIVE_TOKEN is empty', async () => {
    setEnv({ KEEPALIVE_TOKEN: '' });
    expect((await call(withToken(''))).status).toBe(503);
  });

  it.each(['KEEPALIVE_EMAIL', 'KEEPALIVE_PASSWORD', 'AMPLIFY_BACKEND_URL', 'AMPLIFY_BACKEND_PUBLISHABLE_KEY'])(
    'answers 503 with a valid token when %s is not set, and does not sign in',
    async (name) => {
      setEnv({ [name]: undefined });
      const res = await call(withToken());
      expect(res.status).toBe(503);
      expect(fake.signIn).not.toHaveBeenCalled();
    },
  );

  it('still checks the token first: a wrong token with a missing user setting is 401', async () => {
    setEnv({ KEEPALIVE_EMAIL: undefined });
    expect((await call(withToken('wrong'))).status).toBe(401);
  });
});

describe('GET /api/internal/keep-alive: success', () => {
  it('answers 200 { ok: true } and nothing else', async () => {
    const res = await call(withToken());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('signs in as the keep-alive user with the configured address and key, checks the session, then signs out', async () => {
    await call(withToken());
    expect(fake.createClient).toHaveBeenCalledWith(ENV.AMPLIFY_BACKEND_URL, ENV.AMPLIFY_BACKEND_PUBLISHABLE_KEY);
    expect(fake.signIn).toHaveBeenCalledTimes(1);
    expect(fake.signIn).toHaveBeenCalledWith({ email: ENV.KEEPALIVE_EMAIL, password: ENV.KEEPALIVE_PASSWORD });
    expect(fake.getSession).toHaveBeenCalledTimes(1);
    expect(fake.signOut).toHaveBeenCalledTimes(1);
  });

  it('returns no user data: the body and the headers hold no email, password, token or key', async () => {
    const res = await call(withToken());
    const text = JSON.stringify(await res.json()) + JSON.stringify([...res.headers.entries()]);
    for (const secret of [ENV.KEEPALIVE_EMAIL, ENV.KEEPALIVE_PASSWORD, TOKEN, ENV.AMPLIFY_BACKEND_PUBLISHABLE_KEY, 'session', 'user']) {
      expect(text).not.toContain(secret);
    }
  });

  it('is never cached', async () => {
    expect((await call(withToken())).headers.get('cache-control')).toBe('no-store');
    expect((await call()).headers.get('cache-control')).toBe('no-store');
  });

  it('still answers 200 when signing out fails', async () => {
    fake.signOut.mockRejectedValue(new Error('network'));
    expect((await call(withToken())).status).toBe(200);
  });

  it('can be called again and again, and signs in each time', async () => {
    await call(withToken());
    await call(withToken());
    expect(fake.signIn).toHaveBeenCalledTimes(2);
  });
});

describe('GET /api/internal/keep-alive: sign-in failure', () => {
  it('answers 500 { ok: false } when sign-in is refused', async () => {
    fake.signIn.mockResolvedValue({ data: null, error: { status: 401, code: 'INVALID_EMAIL_OR_PASSWORD', message: 'bad password for keepalive.user' } });
    const res = await call(withToken());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false });
  });

  it('answers 500 when the backend cannot be reached (a paused backend)', async () => {
    fake.signIn.mockResolvedValue({ data: null, error: { status: 0, code: 'AuthRetryableFetchError', message: 'Failed to fetch' } });
    expect((await call(withToken())).status).toBe(500);
  });

  it('answers 500 when the backend answers with an error status', async () => {
    fake.signIn.mockResolvedValue({ data: null, error: { status: 503, code: 'DATABASE_UNAVAILABLE', message: 'x' } });
    expect((await call(withToken())).status).toBe(500);
  });

  it('answers 500 when sign-in throws', async () => {
    fake.signIn.mockRejectedValue(new Error('socket hang up'));
    expect((await call(withToken())).status).toBe(500);
  });

  it('answers 500 when sign-in works but the session check fails or finds no session', async () => {
    fake.getSession.mockResolvedValue({ data: { session: null }, error: null });
    expect((await call(withToken())).status).toBe(500);
    fake.getSession.mockResolvedValue({ data: null, error: { status: 401, code: 'x', message: 'y' } });
    expect((await call(withToken())).status).toBe(500);
  });

  it('answers 500 when the sign-in takes too long', async () => {
    vi.useFakeTimers();
    fake.signIn.mockReturnValue(new Promise(() => undefined)); // never answers
    const pending = call(withToken());
    await vi.advanceTimersByTimeAsync(15_001);
    const res = await pending;
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false });
  });

  it('never returns or logs the email, password, token or the SDK message', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fake.signIn.mockResolvedValue({ data: null, error: { status: 401, code: 'X', message: `no user ${ENV.KEEPALIVE_EMAIL} ${ENV.KEEPALIVE_PASSWORD}` } });
    const res = await call(withToken());
    const everything = JSON.stringify(await res.json()) + JSON.stringify(log.mock.calls);
    for (const secret of [ENV.KEEPALIVE_EMAIL, ENV.KEEPALIVE_PASSWORD, TOKEN, ENV.AMPLIFY_BACKEND_PUBLISHABLE_KEY, 'no user']) {
      expect(everything).not.toContain(secret);
    }
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('does not call getSession or signOut after a failed sign-in', async () => {
    fake.signIn.mockResolvedValue({ data: null, error: { status: 401, code: 'X', message: 'y' } });
    await call(withToken());
    expect(fake.getSession).not.toHaveBeenCalled();
    expect(fake.signOut).not.toHaveBeenCalled();
  });
});

describe('the route module', () => {
  it('exports only GET, so every other method is refused by Next.js', () => {
    const methods = Object.keys(route).filter((k) => /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(k));
    expect(methods).toEqual(['GET']);
  });

  it('is rendered on every request', () => {
    expect(route.dynamic).toBe('force-dynamic');
  });
});
