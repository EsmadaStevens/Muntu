import { describe, expect, it } from 'vitest';
import { WORKERS_SELECT, createAppApi, mapError, type AddWorkerPayload, type BackendLike } from './api';
import { copy } from './copy';

type Resp = { data: unknown; error: { code?: string; message?: string; status?: number } | null; status: number };
type Queued = Resp | Error;

/** A small fake of the SDK client. It records every call and answers from queues, one answer per call. */
function fakeBackend(queues: Record<string, Queued[]> = {}) {
  const calls: { op: string; args: unknown[] }[] = [];
  const answer = (key: string): Promise<Resp> => {
    const queue = queues[key] ?? [];
    const next = queue.length > 1 ? queue.shift()! : queue[0];
    if (!next) throw new Error(`The fake has no answer for ${key}.`);
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  };
  const thenable = (key: string, rec: (op: string, args: unknown[]) => void) => {
    const b: Record<string, unknown> = {
      order: (...a: unknown[]) => (rec('order', a), b),
      maybeSingle: () => (rec('maybeSingle', []), answer(key)),
      single: () => (rec('single', []), answer(key)),
      then: (res: (v: Resp) => unknown, rej: (e: unknown) => unknown) => answer(key).then(res, rej),
    };
    return b;
  };
  const backend = {
    auth: {
      getSession: async () => (await answer('auth.getSession')) as never,
      signIn: { email: async (a: unknown) => (calls.push({ op: 'signIn', args: [a] }), (await answer('auth.signIn')) as never) },
      signUp: { email: async (a: unknown) => (calls.push({ op: 'signUp', args: [a] }), (await answer('auth.signUp')) as never) },
      signOut: async () => {
        calls.push({ op: 'signOut', args: [] });
      },
    },
    from: (table: string) => ({
      select: (cols: string) => {
        calls.push({ op: `${table}.select`, args: [cols] });
        return thenable(`${table}.select`, (op, args) => calls.push({ op: `${table}.${op}`, args }));
      },
      insert: (row: unknown) => {
        calls.push({ op: `${table}.insert`, args: [row] });
        return {
          select: (cols: string) => {
            calls.push({ op: `${table}.insert.select`, args: [cols] });
            return thenable(`${table}.insert`, (op, args) => calls.push({ op: `${table}.insert.${op}`, args }));
          },
        };
      },
      update: (row: unknown) => {
        calls.push({ op: `${table}.update`, args: [row] });
        return {
          eq: (col: string, value: string) => {
            calls.push({ op: `${table}.update.eq`, args: [col, value] });
            return {
              select: (cols: string) => {
                calls.push({ op: `${table}.update.select`, args: [cols] });
                return thenable(`${table}.update`, (op, args) => calls.push({ op: `${table}.update.${op}`, args }));
              },
            };
          },
        };
      },
    }),
    rpc: (fn: string, args: object) => {
      calls.push({ op: `rpc.${fn}`, args: [args] });
      return answer(`rpc.${fn}`);
    },
  } as unknown as BackendLike;
  return { backend, calls };
}

const ok = (data: unknown, status = 200): Resp => ({ data, error: null, status });
const err = (status: number, code = '', message = 'raw database text'): Resp => ({
  data: null,
  error: { code, message },
  status,
});

const HOUSEHOLD_ROW = { id: 'h1', employer_type: 'household', is_demo: false, expires_at: null, display_name: null };
const HOUSEHOLD = { id: 'h1', employerType: 'household', isDemo: false, expiresAt: null, displayName: null };

const payload: AddWorkerPayload = {
  p_name: 'Test Worker',
  p_role: 'Cook',
  p_worker_type: 'regular',
  p_start_date: '2026-12-01',
  p_napsa_registered: null,
  p_is_guard: false,
  p_effective_month: '2026-12-01',
  p_basic_ngwee: 130000,
  p_transport_ngwee: 0,
  p_housing_ngwee: 0,
  p_meals_ngwee: 0,
  p_other_allowance_ngwee: 0,
};

describe('household.get', () => {
  it('returns null when the user has no household', async () => {
    const { backend, calls } = fakeBackend({ 'employers.select': [ok(null)] });
    const r = await createAppApi(backend).household.get();
    expect(r).toEqual({ ok: true, data: null });
    expect(calls[0]).toEqual({ op: 'employers.select', args: ['id,employer_type,is_demo,expires_at,display_name'] });
  });
  it('returns the household when there is one', async () => {
    const { backend } = fakeBackend({ 'employers.select': [ok(HOUSEHOLD_ROW)] });
    expect(await createAppApi(backend).household.get()).toEqual({ ok: true, data: HOUSEHOLD });
  });
  it('maps a demo household', async () => {
    const row = { ...HOUSEHOLD_ROW, is_demo: true, expires_at: '2026-12-17T10:00:00+00:00' };
    const { backend } = fakeBackend({ 'employers.select': [ok(row)] });
    expect(await createAppApi(backend).household.get()).toEqual({
      ok: true,
      data: { ...HOUSEHOLD, isDemo: true, expiresAt: '2026-12-17T10:00:00+00:00' },
    });
  });
  it('reports a row it cannot read as a failure, not as a household', async () => {
    const { backend } = fakeBackend({ 'employers.select': [ok({ id: 5 })] });
    const r = await createAppApi(backend).household.get();
    expect(r).toMatchObject({ ok: false, kind: 'failed' });
  });
});

describe('household.create', () => {
  it('sends only { employer_type: "household" }', async () => {
    const { backend, calls } = fakeBackend({ 'employers.insert': [ok(HOUSEHOLD_ROW, 201)] });
    const r = await createAppApi(backend).household.create();
    expect(r).toEqual({ ok: true, data: HOUSEHOLD });
    const insert = calls.find((c) => c.op === 'employers.insert')!;
    expect(insert.args).toEqual([{ employer_type: 'household' }]);
    expect(Object.keys(insert.args[0] as object)).toEqual(['employer_type']);
  });
  it('on a 409 re-reads and returns the existing household as success', async () => {
    const { backend, calls } = fakeBackend({
      'employers.insert': [err(409, '23505')],
      'employers.select': [ok(HOUSEHOLD_ROW)],
    });
    const r = await createAppApi(backend).household.create();
    expect(r).toEqual({ ok: true, data: HOUSEHOLD });
    expect(calls.map((c) => c.op)).toContain('employers.select');
  });
  it('on a 409 with nothing to re-read, says it was refused', async () => {
    const { backend } = fakeBackend({ 'employers.insert': [err(409, '23505')], 'employers.select': [ok(null)] });
    expect(await createAppApi(backend).household.create()).toMatchObject({ ok: false, kind: 'refused' });
  });
  it('maps another failure without re-reading', async () => {
    const { backend, calls } = fakeBackend({ 'employers.insert': [err(0, '', 'FetchError')] });
    const r = await createAppApi(backend).household.create();
    expect(r).toMatchObject({ ok: false, kind: 'network' });
    expect(calls.map((c) => c.op)).not.toContain('employers.select');
  });
});

describe('household display name', () => {
  it('create with a name sends employer_type and display_name, and only those', async () => {
    const { backend, calls } = fakeBackend({ 'employers.insert': [ok({ ...HOUSEHOLD_ROW, display_name: 'Zimba household' }, 201)] });
    const r = await createAppApi(backend).household.create('Zimba household');
    expect(r).toEqual({ ok: true, data: { ...HOUSEHOLD, displayName: 'Zimba household' } });
    expect(calls.find((c) => c.op === 'employers.insert')!.args).toEqual([{ employer_type: 'household', display_name: 'Zimba household' }]);
  });
  it('create with no name, an empty name or null sends no display_name', async () => {
    for (const name of [undefined, null, '']) {
      const { backend, calls } = fakeBackend({ 'employers.insert': [ok(HOUSEHOLD_ROW, 201)] });
      await createAppApi(backend).household.create(name);
      expect(calls.find((c) => c.op === 'employers.insert')!.args).toEqual([{ employer_type: 'household' }]);
    }
  });
  it('updateName updates only display_name, for the one household id, and reads the row back', async () => {
    const { backend, calls } = fakeBackend({ 'employers.update': [ok({ ...HOUSEHOLD_ROW, display_name: 'New name' })] });
    const r = await createAppApi(backend).household.updateName('h1', 'New name');
    expect(r).toEqual({ ok: true, data: { ...HOUSEHOLD, displayName: 'New name' } });
    expect(calls.find((c) => c.op === 'employers.update')!.args).toEqual([{ display_name: 'New name' }]);
    expect(calls.find((c) => c.op === 'employers.update.eq')!.args).toEqual(['id', 'h1']);
    expect(calls.find((c) => c.op === 'employers.update.select')!.args).toEqual(['id,employer_type,is_demo,expires_at,display_name']);
  });
  it('updateName with null clears the name', async () => {
    const { backend, calls } = fakeBackend({ 'employers.update': [ok(HOUSEHOLD_ROW)] });
    await createAppApi(backend).household.updateName('h1', null);
    expect(calls.find((c) => c.op === 'employers.update')!.args).toEqual([{ display_name: null }]);
  });
  it('updateName maps a failure to a plain sentence', async () => {
    const { backend } = fakeBackend({ 'employers.update': [err(0)] });
    expect(await createAppApi(backend).household.updateName('h1', 'x')).toMatchObject({ ok: false, kind: 'network' });
  });
  it('a row whose display_name is not text is a failure', async () => {
    const { backend } = fakeBackend({ 'employers.select': [ok({ ...HOUSEHOLD_ROW, display_name: 5 })] });
    expect(await createAppApi(backend).household.get()).toMatchObject({ ok: false, kind: 'failed' });
  });
});

describe('workers.list', () => {
  const row = {
    id: 'w1',
    name: 'Mary',
    role: 'Cook',
    worker_type: 'shortTerm',
    start_date: '2026-03-01',
    napsa_registered: true,
    is_guard: false,
    pay_changes: [
      {
        effective_month: '2026-03-01',
        basic_ngwee: 130000,
        transport_ngwee: 5000,
        housing_ngwee: 0,
        meals_ngwee: 0,
        other_allowance_ngwee: 0,
      },
    ],
  };
  it('sends the exact select and the order by name', async () => {
    const { backend, calls } = fakeBackend({ 'workers.select': [ok([])] });
    await createAppApi(backend).workers.list();
    expect(calls[0]).toEqual({
      op: 'workers.select',
      args: [
        'id,name,role,worker_type,start_date,napsa_registered,is_guard,pay_changes(effective_month,basic_ngwee,transport_ngwee,housing_ngwee,meals_ngwee,other_allowance_ngwee)',
      ],
    });
    expect(WORKERS_SELECT).toBe(calls[0]!.args[0]);
    expect(calls.find((c) => c.op === 'workers.order')?.args).toEqual(['name', { ascending: true }]);
  });
  it('maps rows to camelCase with whole-ngwee numbers', async () => {
    const { backend } = fakeBackend({ 'workers.select': [ok([row])] });
    const r = await createAppApi(backend).workers.list();
    expect(r).toEqual({
      ok: true,
      data: [
        {
          id: 'w1',
          name: 'Mary',
          role: 'Cook',
          workerType: 'shortTerm',
          startDate: '2026-03-01',
          napsaRegistered: true,
          isGuard: false,
          payChanges: [
            { effectiveMonth: '2026-03-01', basicNgwee: 130000, transportNgwee: 5000, housingNgwee: 0, mealsNgwee: 0, otherAllowanceNgwee: 0 },
          ],
        },
      ],
    });
  });
  it('keeps null for "not sure" and returns an empty list', async () => {
    const { backend } = fakeBackend({ 'workers.select': [ok([{ ...row, napsa_registered: null }])] });
    const r = await createAppApi(backend).workers.list();
    expect(r.ok && r.data[0]!.napsaRegistered).toBeNull();
    const empty = fakeBackend({ 'workers.select': [ok([])] });
    expect(await createAppApi(empty.backend).workers.list()).toEqual({ ok: true, data: [] });
  });
  it('treats a pay figure that is not a safe whole number as a failure', async () => {
    const bad = { ...row, pay_changes: [{ ...row.pay_changes[0], basic_ngwee: 1.5 }] };
    const { backend } = fakeBackend({ 'workers.select': [ok([bad])] });
    expect(await createAppApi(backend).workers.list()).toMatchObject({ ok: false, kind: 'failed' });
  });
  it('reads the guard flag, and treats a missing or non-boolean flag as a failure', async () => {
    const on = fakeBackend({ 'workers.select': [ok([{ ...row, is_guard: true }])] });
    const r = await createAppApi(on.backend).workers.list();
    expect(r.ok && r.data[0]!.isGuard).toBe(true);
    for (const bad of [undefined, null, 'true', 1]) {
      const { backend } = fakeBackend({ 'workers.select': [ok([{ ...row, is_guard: bad }])] });
      expect(await createAppApi(backend).workers.list()).toMatchObject({ ok: false, kind: 'failed' });
    }
  });
  it('treats an unknown worker type as a failure', async () => {
    const { backend } = fakeBackend({ 'workers.select': [ok([{ ...row, worker_type: 'casual' }])] });
    expect(await createAppApi(backend).workers.list()).toMatchObject({ ok: false, kind: 'failed' });
  });
});

describe('workers.add', () => {
  it('calls rpc add_worker_v2 once with snake_case names and whole-ngwee numbers', async () => {
    const { backend, calls } = fakeBackend({ 'rpc.add_worker_v2': [ok('new-id')] });
    const r = await createAppApi(backend).workers.add(payload);
    expect(r).toEqual({ ok: true, data: { id: 'new-id' } });
    const rpcCalls = calls.filter((c) => c.op === 'rpc.add_worker_v2');
    expect(rpcCalls).toHaveLength(1);
    const sent = rpcCalls[0]!.args[0] as Record<string, unknown>;
    expect(Object.keys(sent).sort()).toEqual(Object.keys(payload).sort());
    for (const key of Object.keys(sent)) expect(key).toMatch(/^p_[a-z_]+$/);
    for (const key of ['p_basic_ngwee', 'p_transport_ngwee', 'p_housing_ngwee', 'p_meals_ngwee', 'p_other_allowance_ngwee']) {
      expect(Number.isSafeInteger(sent[key])).toBe(true);
    }
  });
  it('does not call the backend when an amount is not whole ngwee', async () => {
    for (const bad of [1.5, -1, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      const { backend, calls } = fakeBackend({ 'rpc.add_worker_v2': [ok('x')] });
      const r = await createAppApi(backend).workers.add({ ...payload, p_basic_ngwee: bad });
      expect(r).toMatchObject({ ok: false, kind: 'refused' });
      expect(calls).toEqual([]);
    }
  });
  it('maps a missing id in the answer to a failure', async () => {
    const { backend } = fakeBackend({ 'rpc.add_worker_v2': [ok(null)] });
    expect(await createAppApi(backend).workers.add(payload)).toMatchObject({ ok: false, kind: 'failed' });
  });
});

describe('error mapping', () => {
  const kindOf = (status: number, code = '', message = 'raw database text') => mapError({ status, code, message });

  it('network: status 0', () => {
    expect(kindOf(0)).toEqual({ kind: 'network', message: copy.errors.network });
  });
  it('signed out: 401 and 403', () => {
    expect(kindOf(401)).toEqual({ kind: 'signedOut', message: copy.errors.signedOut });
    expect(kindOf(403)).toEqual({ kind: 'signedOut', message: copy.errors.signedOut });
  });
  it('refused: 409, and 403 with a permission code', () => {
    expect(kindOf(409)).toEqual({ kind: 'refused', message: copy.errors.refused });
    expect(kindOf(403, '42501')).toEqual({ kind: 'refused', message: copy.errors.refused });
    expect(kindOf(400, '23514')).toEqual({ kind: 'refused', message: copy.errors.refused });
    expect(kindOf(400, '23505')).toEqual({ kind: 'refused', message: copy.errors.refused });
  });
  it("the function's no_household and pay_before_start have their own sentences", () => {
    expect(kindOf(400, 'P0001', 'no_household')).toEqual({ kind: 'refused', message: copy.errors.noHousehold });
    expect(kindOf(400, 'P0001', 'pay_before_start')).toEqual({ kind: 'refused', message: copy.errors.payBeforeStart });
  });
  it('anything else is a plain failure', () => {
    expect(kindOf(500)).toEqual({ kind: 'failed', message: copy.errors.failed });
    expect(kindOf(400, '22P02')).toEqual({ kind: 'failed', message: copy.errors.failed });
    expect(kindOf(418)).toEqual({ kind: 'failed', message: copy.errors.failed });
  });
  it('an exception thrown by the client is a network problem', async () => {
    const { backend } = fakeBackend({ 'workers.select': [new TypeError('Failed to fetch')] });
    expect(await createAppApi(backend).workers.list()).toEqual({ ok: false, kind: 'network', message: copy.errors.network });
  });
  it('no message carries a code, a status or database text', () => {
    const samples = [
      kindOf(0), kindOf(401), kindOf(403), kindOf(409), kindOf(500),
      kindOf(403, '42501', 'new row violates row-level security policy for table "workers"'),
      kindOf(400, 'P0001', 'no_household'), kindOf(400, 'P0001', 'pay_before_start'),
      kindOf(400, '23505', 'duplicate key value violates unique constraint "employers_owner_key"'),
    ];
    for (const s of samples) {
      expect(s.message).not.toMatch(/\d{3}|42501|23505|P0001|violates|constraint|row-level|policy|duplicate|no_household|pay_before_start|raw database/);
    }
  });
  it('every API failure is one of the plain sentences', async () => {
    const plain = new Set<string>(Object.values(copy.errors));
    const cases: [string, Queued][] = [
      ['workers.select', err(0)],
      ['workers.select', err(401)],
      ['workers.select', err(409, '23505', 'duplicate key')],
      ['workers.select', err(500, 'XX000', 'internal error detail')],
    ];
    for (const [key, answer] of cases) {
      const { backend } = fakeBackend({ [key]: [answer] });
      const r = await createAppApi(backend).workers.list();
      expect(r.ok).toBe(false);
      if (!r.ok) expect(plain.has(r.message)).toBe(true);
    }
  });
});

describe('auth', () => {
  it('getSession returns the email, or null when signed out', async () => {
    const a = fakeBackend({ 'auth.getSession': [ok({ session: { user: { email: 'a@b.org' } } })] });
    expect(await createAppApi(a.backend).auth.getSession()).toEqual({ ok: true, data: { email: 'a@b.org' } });
    const b = fakeBackend({ 'auth.getSession': [ok(null)] });
    expect(await createAppApi(b.backend).auth.getSession()).toEqual({ ok: true, data: null });
  });
  it('signIn returns the email and maps a wrong password to a plain sentence', async () => {
    const good = fakeBackend({ 'auth.signIn': [ok({ session: { user: { email: 'a@b.org' } } })] });
    expect(await createAppApi(good.backend).auth.signIn('a@b.org', 'password1')).toEqual({ ok: true, data: { email: 'a@b.org' } });
    const bad = fakeBackend({ 'auth.signIn': [{ data: null, error: { code: 'INVALID_EMAIL_OR_PASSWORD', status: 401 }, status: 401 }] });
    expect(await createAppApi(bad.backend).auth.signIn('a@b.org', 'x')).toEqual({ ok: false, kind: 'refused', message: copy.errors.invalidLogin });
  });
  it('signUp creates the account, then signs in', async () => {
    const f = fakeBackend({
      'auth.signUp': [ok({})],
      'auth.signIn': [ok({ session: { user: { email: 'n@b.org' } } })],
    });
    expect(await createAppApi(f.backend).auth.signUp('n@b.org', 'password1')).toEqual({ ok: true, data: { email: 'n@b.org' } });
    expect(f.calls.map((c) => c.op)).toEqual(['signUp', 'signIn']);
  });
  it('signUp maps an existing account and a short password', async () => {
    const taken = fakeBackend({
      'auth.signUp': [{ data: null, error: { code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL', status: 422 }, status: 422 }],
    });
    expect(await createAppApi(taken.backend).auth.signUp('a@b.org', 'password1')).toMatchObject({ message: copy.errors.emailTaken });
    expect(taken.calls.map((c) => c.op)).toEqual(['signUp']);
    const short = fakeBackend({ 'auth.signUp': [{ data: null, error: { code: 'PASSWORD_TOO_SHORT', status: 400 }, status: 400 }] });
    expect(await createAppApi(short.backend).auth.signUp('a@b.org', 'abc')).toMatchObject({ message: copy.errors.passwordTooShort });
  });
  it('signOut calls the client', async () => {
    const f = fakeBackend();
    await createAppApi(f.backend).auth.signOut();
    expect(f.calls).toEqual([{ op: 'signOut', args: [] }]);
  });
});

describe('the source', () => {
  it('has no service-role access, no AWS credentials and no filter by employer', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const text = readFileSync(join(__dirname, 'api.ts'), 'utf8').replace(/\/\/.*$/gm, '');
    expect(text).not.toMatch(/service_role|awsCredentialsProvider|createServerAdmin/);
    // No filter by owner or employer to stand in for RLS. An update must name its row, so `.eq('id', ...)` is the one allowed filter.
    expect(text).not.toMatch(/\.match\(|\.filter\(\s*['"]employer|\.eq\(\s*['"](employer_id|owner_id|worker_id)/);
    const filters = [...text.matchAll(/\.eq\(([^)]*)\)/g)].map((m) => m[1]!.trim());
    expect(filters).toEqual(["'id', id"]);
  });
});
