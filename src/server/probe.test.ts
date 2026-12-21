import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { bearerOf, handleProbe, looksLikeJwt, reasonOf, type ProbeDeps } from './probe';

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyIn0.c2lnbmF0dXJl';
const req = (headers: Record<string, string> = {}) => new Request('https://muntu.example/api/internal/probe', { headers });
const withToken = (token = JWT) => req({ authorization: `Bearer ${token}` });

function deps(user: Awaited<ReturnType<ProbeDeps['readAsUser']>>, admin: Awaited<ReturnType<ProbeDeps['countAsAdmin']>>) {
  return {
    readAsUser: vi.fn(async () => user),
    countAsAdmin: vi.fn(async () => admin),
  } satisfies ProbeDeps;
}
const OK = { failed: false } as const;

describe('the probe answers nothing without a plausible user token', () => {
  it.each([
    ['no header', {}],
    ['not a bearer', { authorization: `Basic ${JWT}` }],
    ['an empty bearer', { authorization: 'Bearer ' }],
    ['a token with two parts', { authorization: 'Bearer abc.def' }],
    ['a token with a space', { authorization: 'Bearer abc def.ghi.jkl' }],
    ['a token with symbols', { authorization: 'Bearer a$b.c.d' }],
    ['a very long token', { authorization: `Bearer ${'a'.repeat(5000)}.b.c` }],
  ])('%s gives 404 with no body and calls nothing', async (_label, headers) => {
    const d = deps(OK, OK);
    const res = await handleProbe(req(headers), d);
    expect(res.status).toBe(404);
    expect(await res.text()).toBe('');
    expect(d.readAsUser).not.toHaveBeenCalled();
    expect(d.countAsAdmin).not.toHaveBeenCalled();
  });
  it('helpers agree', () => {
    expect(looksLikeJwt(JWT)).toBe(true);
    expect(bearerOf(withToken())).toBe(JWT);
    expect(bearerOf(req())).toBeNull();
  });
});

describe('the probe answers', () => {
  it('both ok', async () => {
    const d = deps(OK, OK);
    const res = await handleProbe(withToken(), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: { ok: true }, admin: { ok: true } });
    expect(d.readAsUser).toHaveBeenCalledWith(JWT);
  });
  it('the server-only step is not tried when the user step fails (S2 failed)', async () => {
    const d = deps({ failed: true, status: 401, code: 'invalid_credential' }, OK);
    const body = await (await handleProbe(withToken(), d)).json();
    expect(body).toEqual({ user: { ok: false, reason: 'code_invalid_credential' }, admin: { ok: false, reason: 'skipped' } });
    expect(d.countAsAdmin).not.toHaveBeenCalled();
  });
  it('the user step works and the server-only step is refused (S1 failed)', async () => {
    const d = deps(OK, { failed: true, status: 403 });
    expect(await (await handleProbe(withToken(), d)).json()).toEqual({ user: { ok: true }, admin: { ok: false, reason: 'http_403' } });
  });
  it('a thrown error becomes a short code, never its text', async () => {
    const d = {
      readAsUser: vi.fn(async () => OK),
      countAsAdmin: vi.fn(async () => {
        throw new Error('Could not load credentials from any providers: secret detail');
      }),
    } satisfies ProbeDeps;
    const text = JSON.stringify(await (await handleProbe(withToken(), d)).json());
    expect(text).toContain('threw');
    expect(text).not.toMatch(/credentials|secret|detail/);
  });
  it('a missing setting is reported as not_configured', async () => {
    const d = {
      readAsUser: vi.fn(async () => {
        throw new Error('The backend address is not set.');
      }),
      countAsAdmin: vi.fn(async () => OK),
    } satisfies ProbeDeps;
    expect(await (await handleProbe(withToken(), d)).json()).toMatchObject({ user: { ok: false, reason: 'not_configured' } });
  });
  it('never returns the token, a row or a count, and sends no-store and noindex', async () => {
    const res = await handleProbe(withToken(), deps(OK, OK));
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(JSON.stringify(await res.json())).not.toContain(JWT.slice(0, 12));
  });
  it('reasonOf drops anything that is not plain letters and digits', () => {
    expect(reasonOf({ code: 'PGRST301' })).toBe('code_PGRST301');
    expect(reasonOf({ code: 'bad code! <script>' })).toBe('failed');
    expect(reasonOf({ code: '', status: 500 })).toBe('http_500');
    expect(reasonOf({})).toBe('failed');
  });
});

describe('the probe source', () => {
  const src = (name: string) => readFileSync(join(__dirname, name), 'utf8').replace(/\/\/.*$/gm, '');
  it('never logs and never echoes the token', () => {
    for (const text of [src('probe.ts'), readFileSync(join(__dirname, '..', 'app', 'api', 'internal', 'probe', 'route.ts'), 'utf8').replace(/\/\/.*$/gm, '')]) {
      expect(text).not.toMatch(/console\./);
    }
  });
  it('the route is marked temporary', () => {
    const route = readFileSync(join(__dirname, '..', 'app', 'api', 'internal', 'probe', 'route.ts'), 'utf8');
    expect(route).toContain('TEMPORARY');
  });
});
