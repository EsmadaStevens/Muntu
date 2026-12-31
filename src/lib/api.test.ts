import { describe, expect, it } from 'vitest';
import {
  ADVANCE_COLUMNS,
  FINAL_RUN_COLUMNS,
  PAY_RUN_COLUMNS,
  SHARE_COLUMNS,
  WORKERS_SELECT,
  createAppApi,
  mapError,
  type AddWorkerPayload,
  type BackendLike,
} from './api';
import type { PayRunInputs } from './payRun';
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
      eq: (...a: unknown[]) => (rec('eq', a), b),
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
      token: async () => (calls.push({ op: 'token', args: [] }), (await answer('auth.token')) as never),
    },
    from: (table: string) => ({
      delete: () => {
        calls.push({ op: `${table}.delete`, args: [] });
        return thenable(`${table}.delete`, (op, args) => calls.push({ op: `${table}.delete.${op}`, args }));
      },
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
  p_lives_beyond_3km_no_transport: 'unsure',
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
    lives_beyond_3km_no_transport: 'unsure',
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
        'id,name,role,worker_type,start_date,napsa_registered,is_guard,lives_beyond_3km_no_transport,pay_changes(effective_month,basic_ngwee,transport_ngwee,housing_ngwee,meals_ngwee,other_allowance_ngwee)',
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
          isGuard: false, livesBeyond3kmNoTransport: 'unsure',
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
  it('reads the transport answer, and treats a missing or unknown one as a failure', async () => {
    for (const answer of ['yes', 'no', 'unsure'] as const) {
      const { backend } = fakeBackend({ 'workers.select': [ok([{ ...row, lives_beyond_3km_no_transport: answer }])] });
      const r = await createAppApi(backend).workers.list();
      expect(r.ok && r.data[0]!.livesBeyond3kmNoTransport).toBe(answer);
    }
    for (const bad of [undefined, null, 'maybe', true]) {
      const { backend } = fakeBackend({ 'workers.select': [ok([{ ...row, lives_beyond_3km_no_transport: bad }])] });
      expect(await createAppApi(backend).workers.list()).toMatchObject({ ok: false, kind: 'failed' });
    }
  });
  it('treats an unknown worker type as a failure', async () => {
    const { backend } = fakeBackend({ 'workers.select': [ok([{ ...row, worker_type: 'casual' }])] });
    expect(await createAppApi(backend).workers.list()).toMatchObject({ ok: false, kind: 'failed' });
  });
});

describe('workers.update', () => {
  const row = {
    id: 'w1', name: 'Mary', role: 'Guard or watchperson', worker_type: 'shortTerm', start_date: '2026-03-01', napsa_registered: false, is_guard: true,
    lives_beyond_3km_no_transport: 'yes', pay_changes: [],
  };
  it('sends the role, the guard flag, the job type, the NAPSA answer and the transport answer in one update, for one worker', async () => {
    const { backend, calls } = fakeBackend({ 'workers.update': [ok(row)] });
    const r = await createAppApi(backend).workers.update('w1', { role: 'Guard or watchperson', workerType: 'shortTerm', napsaRegistered: false, livesBeyond3kmNoTransport: 'yes' });
    expect(r).toMatchObject({ ok: true, data: { id: 'w1', role: 'Guard or watchperson', isGuard: true, livesBeyond3kmNoTransport: 'yes', workerType: 'shortTerm', napsaRegistered: false } });
    const updates = calls.filter((c) => c.op === 'workers.update');
    expect(updates).toHaveLength(1);
    expect(updates[0]!.args[0]).toEqual({ role: 'Guard or watchperson', is_guard: true, worker_type: 'shortTerm', napsa_registered: false, lives_beyond_3km_no_transport: 'yes' });
    expect(calls.find((c) => c.op === 'workers.update.eq')!.args).toEqual(['id', 'w1']);
  });
  it('sets the guard flag to false for any other role, including one typed as Guard', async () => {
    for (const role of ['Cook', 'Guard', 'watchperson']) {
      const { backend, calls } = fakeBackend({ 'workers.update': [ok({ ...row, role, is_guard: false })] });
      await createAppApi(backend).workers.update('w1', { role, workerType: 'regular', napsaRegistered: null, livesBeyond3kmNoTransport: 'unsure' });
      expect((calls.find((c) => c.op === 'workers.update')!.args[0] as { is_guard: boolean }).is_guard).toBe(false);
    }
  });
  it('gives a plain failure when the update is refused', async () => {
    const { backend } = fakeBackend({ 'workers.update': [err(0)] });
    expect(await createAppApi(backend).workers.update('w1', { role: 'Cook', workerType: 'regular', napsaRegistered: null, livesBeyond3kmNoTransport: 'unsure' })).toMatchObject({ ok: false });
  });
});
describe('workers.add', () => {
  it('calls rpc add_worker_v3 once with snake_case names and whole-ngwee numbers', async () => {
    const { backend, calls } = fakeBackend({ 'rpc.add_worker_v3': [ok('new-id')] });
    const r = await createAppApi(backend).workers.add(payload);
    expect(r).toEqual({ ok: true, data: { id: 'new-id' } });
    const rpcCalls = calls.filter((c) => c.op === 'rpc.add_worker_v3');
    expect(rpcCalls).toHaveLength(1);
    const sent = rpcCalls[0]!.args[0] as Record<string, unknown>;
    expect(Object.keys(sent).sort()).toEqual(Object.keys(payload).sort());
    for (const key of Object.keys(sent)) expect(key).toMatch(/^p_[a-z0-9_]+$/);
    for (const key of ['p_basic_ngwee', 'p_transport_ngwee', 'p_housing_ngwee', 'p_meals_ngwee', 'p_other_allowance_ngwee']) {
      expect(Number.isSafeInteger(sent[key])).toBe(true);
    }
  });
  it('does not call the backend when an amount is not whole ngwee', async () => {
    for (const bad of [1.5, -1, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      const { backend, calls } = fakeBackend({ 'rpc.add_worker_v3': [ok('x')] });
      const r = await createAppApi(backend).workers.add({ ...payload, p_basic_ngwee: bad });
      expect(r).toMatchObject({ ok: false, kind: 'refused' });
      expect(calls).toEqual([]);
    }
  });
  it('maps a missing id in the answer to a failure', async () => {
    const { backend } = fakeBackend({ 'rpc.add_worker_v3': [ok(null)] });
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
    // No filter by owner or employer to stand in for RLS. A filter may only name one row (`id`) or narrow a list to
    // one worker's records (`worker_id`, `pay_run_id`, `month`, `status`): row level security still decides who sees them.
    expect(text).not.toMatch(/\.match\(|\.filter\(\s*['"]employer|\.eq\(\s*['"](employer_id|owner_id)/);
    const filters = [...text.matchAll(/\.eq\(([^)]*)\)/g)].map((m) => m[1]!.trim());
    const allowed = new Set(["'id', id", "'worker_id', workerId", "'month', month", "'status', 'final'", "'pay_run_id', payRunId"]);
    expect(filters.length).toBeGreaterThan(0);
    for (const f of filters) expect(allowed.has(f), f).toBe(true);
  });
});

// ---- Advances, pay runs and shares ----

const ADV_ROW = { id: 'a1', worker_id: 'w1', amount_ngwee: 50000, date_given: '2026-12-05', note: 'Bus fare', acknowledged_on: null, repay_per_month_ngwee: null, cancelled_at: null };
const ADV = { id: 'a1', workerId: 'w1', amountNgwee: 50000, dateGiven: '2026-12-05', note: 'Bus fare', acknowledgedOn: null, repayPerMonthNgwee: null, cancelledAt: null };

describe('advances', () => {
  it('list sends the exact select, the worker filter and the order', async () => {
    const { backend, calls } = fakeBackend({ 'advances.select': [ok([ADV_ROW])] });
    const r = await createAppApi(backend).advances.list('w1');
    expect(r).toEqual({ ok: true, data: [ADV] });
    expect(calls[0]).toEqual({ op: 'advances.select', args: [ADVANCE_COLUMNS] });
    expect(calls.find((c) => c.op === 'advances.eq')?.args).toEqual(['worker_id', 'w1']);
    expect(calls.find((c) => c.op === 'advances.order')?.args).toEqual(['date_given', { ascending: true }]);
  });
  it('create sends only worker_id, amount_ngwee, date_given and note', async () => {
    const { backend, calls } = fakeBackend({ 'advances.insert': [ok(ADV_ROW)] });
    const r = await createAppApi(backend).advances.create({ workerId: 'w1', amountNgwee: 50000, dateGiven: '2026-12-05', note: 'Bus fare' });
    expect(r).toEqual({ ok: true, data: ADV });
    expect(calls.find((c) => c.op === 'advances.insert')!.args[0]).toEqual({ worker_id: 'w1', amount_ngwee: 50000, date_given: '2026-12-05', note: 'Bus fare' });
  });
  it('create sends the agreed repayment only when there is one, and refuses one that is not whole ngwee above zero', async () => {
    const { backend, calls } = fakeBackend({ 'advances.insert': [ok({ ...ADV_ROW, repay_per_month_ngwee: 10000 })] });
    const r = await createAppApi(backend).advances.create({ workerId: 'w1', amountNgwee: 50000, dateGiven: '2026-12-05', note: '', repayPerMonthNgwee: 10000 });
    expect(r).toMatchObject({ ok: true, data: { repayPerMonthNgwee: 10000 } });
    expect(calls.find((c) => c.op === 'advances.insert')!.args[0]).toEqual({ worker_id: 'w1', amount_ngwee: 50000, date_given: '2026-12-05', note: '', repay_per_month_ngwee: 10000 });
    for (const bad of [0, -1, 1.5, Number.NaN]) {
      const f = fakeBackend({ 'advances.insert': [ok(ADV_ROW)] });
      expect(await createAppApi(f.backend).advances.create({ workerId: 'w1', amountNgwee: 50000, dateGiven: '2026-12-05', note: '', repayPerMonthNgwee: bad })).toMatchObject({ ok: false, kind: 'refused' });
      expect(f.calls).toEqual([]);
    }
  });
  it('setRepayment updates only repay_per_month_ngwee for one id, and null clears it', async () => {
    const { backend, calls } = fakeBackend({ 'advances.update': [ok({ ...ADV_ROW, repay_per_month_ngwee: 20000 }), ok(ADV_ROW)] });
    const api = createAppApi(backend);
    expect(await api.advances.setRepayment('a1', 20000)).toMatchObject({ ok: true, data: { repayPerMonthNgwee: 20000 } });
    expect(await api.advances.setRepayment('a1', null)).toMatchObject({ ok: true, data: { repayPerMonthNgwee: null } });
    const bodies = calls.filter((c) => c.op === 'advances.update').map((c) => c.args[0]);
    expect(bodies).toEqual([{ repay_per_month_ngwee: 20000 }, { repay_per_month_ngwee: null }]);
    expect(calls.filter((c) => c.op === 'advances.update.eq').map((c) => c.args)).toEqual([['id', 'a1'], ['id', 'a1']]);
    for (const bad of [0, 1.5, -2]) expect(await api.advances.setRepayment('a1', bad)).toMatchObject({ ok: false, kind: 'refused' });
  });
  it('cancel updates only cancelled_at, for one id', async () => {
    const { backend, calls } = fakeBackend({ 'advances.update': [ok({ ...ADV_ROW, cancelled_at: '2026-12-16T10:00:00.000Z' })] });
    const api = createAppApi(backend, { now: () => new Date('2026-12-16T10:00:00.000Z') });
    expect(await api.advances.cancel('a1')).toMatchObject({ ok: true, data: { cancelledAt: '2026-12-16T10:00:00.000Z' } });
    expect(calls.find((c) => c.op === 'advances.update')!.args[0]).toEqual({ cancelled_at: '2026-12-16T10:00:00.000Z' });
    expect(calls.find((c) => c.op === 'advances.update.eq')!.args).toEqual(['id', 'a1']);
  });
  it('create refuses an amount that is not whole ngwee, or is zero, without calling the backend', async () => {
    for (const bad of [0, 1.5, -1, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      const { backend, calls } = fakeBackend({ 'advances.insert': [ok(ADV_ROW)] });
      const r = await createAppApi(backend).advances.create({ workerId: 'w1', amountNgwee: bad, dateGiven: '2026-12-05', note: '' });
      expect(r).toMatchObject({ ok: false, kind: 'refused' });
      expect(calls).toEqual([]);
    }
  });
  it('acknowledge updates only acknowledged_on, for one id', async () => {
    const { backend, calls } = fakeBackend({ 'advances.update': [ok({ ...ADV_ROW, acknowledged_on: '2026-12-06' })] });
    const r = await createAppApi(backend).advances.acknowledge('a1', '2026-12-06');
    expect(r).toEqual({ ok: true, data: { ...ADV, acknowledgedOn: '2026-12-06' } });
    expect(calls.find((c) => c.op === 'advances.update')!.args[0]).toEqual({ acknowledged_on: '2026-12-06' });
    expect(calls.find((c) => c.op === 'advances.update.eq')!.args).toEqual(['id', 'a1']);
  });
  it('a row that does not look right is a failure', async () => {
    const { backend } = fakeBackend({ 'advances.select': [ok([{ ...ADV_ROW, amount_ngwee: 'many' }])] });
    expect(await createAppApi(backend).advances.list('w1')).toMatchObject({ ok: false, kind: 'failed' });
  });
});

const INPUTS: PayRunInputs = {
  month: '2026-11-01',
  basicNgwee: 130000,
  otherPay: [{ name: 'Bonus', amountNgwee: 5000 }],
  holidaysWorked: [{ ruleId: 'h1', hoursWorked: '8' }],
  otherDeductions: [],
  paymentReference: null,
};
const RUN_ROW = {
  id: 'p1',
  worker_id: 'w1',
  month: '2026-11-01',
  status: 'draft',
  basic_ngwee: 130000,
  other_pay: [{ name: 'Bonus', amountNgwee: 5000 }],
  holidays_worked: [{ ruleId: 'h1', hoursWorked: '8' }],
  other_deductions: [],
  payment_reference: null,
  result: null,
  rules_used: null,
  rule_ids_used: null,
  employer_name: null,
  worker_name: null,
  worker_role: null,
  finalised_at: null,
};

describe('payRuns', () => {
  it('get and getById send the exact select and filters, and map a draft', async () => {
    const a = fakeBackend({ 'pay_runs.select': [ok(RUN_ROW)] });
    const r = await createAppApi(a.backend).payRuns.get('w1', '2026-11-01');
    expect(a.calls[0]).toEqual({ op: 'pay_runs.select', args: [PAY_RUN_COLUMNS] });
    expect(a.calls.filter((c) => c.op === 'pay_runs.eq').map((c) => c.args)).toEqual([['worker_id', 'w1'], ['month', '2026-11-01']]);
    expect(r).toMatchObject({ ok: true, data: { id: 'p1', status: 'draft', basicNgwee: 130000, result: null, holidaysWorked: [{ ruleId: 'h1', hoursWorked: '8' }] } });
    const b = fakeBackend({ 'pay_runs.select': [ok(null)] });
    expect(await createAppApi(b.backend).payRuns.getById('p1')).toEqual({ ok: true, data: null });
    expect(b.calls.find((c) => c.op === 'pay_runs.eq')!.args).toEqual(['id', 'p1']);
  });
  it('never selects advances_taken_in, and the select holds no token or hash', () => {
    expect(PAY_RUN_COLUMNS).not.toMatch(/advances_taken_in|token/);
    expect(SHARE_COLUMNS).not.toMatch(/token/);
  });
  it('maps a final row with its frozen figures', async () => {
    const final = { ...RUN_ROW, status: 'final', result: { gross: 135000 }, rules_used: [{ id: 'r1' }], rule_ids_used: ['r1'], employer_name: 'Zimba household', worker_name: 'Mary', worker_role: 'Cook', finalised_at: '2026-12-01T10:00:00Z' };
    const { backend } = fakeBackend({ 'pay_runs.select': [ok(final)] });
    const r = await createAppApi(backend).payRuns.getById('p1');
    expect(r).toMatchObject({ ok: true, data: { status: 'final', ruleIdsUsed: ['r1'], employerName: 'Zimba household', workerName: 'Mary', workerRole: 'Cook' } });
  });
  it('listFinalForWorker selects month and result for final runs only, oldest first', async () => {
    const { backend, calls } = fakeBackend({ 'pay_runs.select': [ok([{ month: '2026-10-01', result: { advances: [{ id: 'a1', deducted: 1000 }] } }])] });
    const r = await createAppApi(backend).payRuns.listFinalForWorker('w1');
    expect(r).toEqual({ ok: true, data: [{ month: '2026-10-01', result: { advances: [{ id: 'a1', deducted: 1000 }] } }] });
    expect(calls[0]).toEqual({ op: 'pay_runs.select', args: [FINAL_RUN_COLUMNS] });
    expect(calls.filter((c) => c.op === 'pay_runs.eq').map((c) => c.args)).toEqual([['worker_id', 'w1'], ['status', 'final']]);
    expect(calls.find((c) => c.op === 'pay_runs.order')!.args).toEqual(['month', { ascending: true }]);
  });
  it('saveDraft inserts only the input columns, never a frozen column or status', async () => {
    const { backend, calls } = fakeBackend({ 'pay_runs.insert': [ok({ id: 'p9' })] });
    const r = await createAppApi(backend).payRuns.saveDraft({ id: null, workerId: 'w1', inputs: INPUTS });
    expect(r).toEqual({ ok: true, data: { id: 'p9' } });
    const sent = calls.find((c) => c.op === 'pay_runs.insert')!.args[0] as Record<string, unknown>;
    expect(Object.keys(sent).sort()).toEqual(['basic_ngwee', 'holidays_worked', 'month', 'other_deductions', 'other_pay', 'payment_reference', 'worker_id']);
    for (const banned of ['status', 'result', 'rules_used', 'rule_ids_used', 'employer_name', 'worker_name', 'worker_role', 'finalised_at', 'advances_taken_in']) {
      expect(sent).not.toHaveProperty(banned);
    }
  });
  it('saveDraft with an id updates the input columns only, and not the month or worker', async () => {
    const { backend, calls } = fakeBackend({ 'pay_runs.update': [ok({ id: 'p1' })] });
    await createAppApi(backend).payRuns.saveDraft({ id: 'p1', workerId: 'w1', inputs: INPUTS });
    const sent = calls.find((c) => c.op === 'pay_runs.update')!.args[0] as Record<string, unknown>;
    expect(Object.keys(sent).sort()).toEqual(['basic_ngwee', 'holidays_worked', 'other_deductions', 'other_pay', 'payment_reference']);
    expect(calls.find((c) => c.op === 'pay_runs.update.eq')!.args).toEqual(['id', 'p1']);
  });
  it('saveDraft refuses an amount that is not whole ngwee without calling the backend', async () => {
    const { backend, calls } = fakeBackend({ 'pay_runs.insert': [ok({ id: 'x' })] });
    const r = await createAppApi(backend).payRuns.saveDraft({ id: null, workerId: 'w1', inputs: { ...INPUTS, basicNgwee: 1.5 } });
    expect(r).toMatchObject({ ok: false, kind: 'refused' });
    expect(calls).toEqual([]);
  });
  it('deleteDraft deletes by id', async () => {
    const { backend, calls } = fakeBackend({ 'pay_runs.delete': [ok(null)] });
    expect(await createAppApi(backend).payRuns.deleteDraft('p1')).toEqual({ ok: true, data: null });
    expect(calls.find((c) => c.op === 'pay_runs.delete.eq')!.args).toEqual(['id', 'p1']);
  });
});

describe('payRuns.finalise', () => {
  const backendWithToken = (token: Queued = ok({ token: 'jwt-123' })) => fakeBackend({ 'auth.token': [token] });
  it('gets the token from auth.token() and sends the action exactly the allowed fields', async () => {
    const { backend, calls } = backendWithToken();
    const seen: unknown[] = [];
    const api = createAppApi(backend, { finalise: async (req) => (seen.push(req), { ok: true, payRunId: 'p5', alreadyFinal: false }) });
    const r = await api.payRuns.finalise('w1', INPUTS, 'abc');
    expect(r).toEqual({ ok: true, data: { kind: 'final', payRunId: 'p5', alreadyFinal: false } });
    expect(calls.map((c) => c.op)).toEqual(['token']);
    expect(seen).toEqual([{ accessToken: 'jwt-123', workerId: 'w1', inputs: INPUTS, previewDigest: 'abc' }]);
    expect(Object.keys(seen[0] as object).sort()).toEqual(['accessToken', 'inputs', 'previewDigest', 'workerId']);
  });
  it('maps a changed answer to data with the server figures', async () => {
    const { backend } = backendWithToken();
    const figures = { digest: 'new' } as never;
    const api = createAppApi(backend, { finalise: async () => ({ ok: false, kind: 'changed', figures, message: 'The figures changed.' }) });
    expect(await api.payRuns.finalise('w1', INPUTS, 'abc')).toEqual({ ok: true, data: { kind: 'changed', figures, message: 'The figures changed.' } });
  });
  it('maps each failed outcome to a failure with its own sentence', async () => {
    for (const [kind, expected] of [['signedOut', 'signedOut'], ['refused', 'refused'], ['invalid', 'refused'], ['failed', 'failed']] as const) {
      const { backend } = backendWithToken();
      const api = createAppApi(backend, { finalise: async () => ({ ok: false, kind, message: 'A plain sentence.' }) });
      expect(await api.payRuns.finalise('w1', INPUTS, 'abc')).toEqual({ ok: false, kind: expected, message: 'A plain sentence.' });
    }
  });
  it('is signed out, and does not call the action, when there is no token', async () => {
    for (const bad of [ok(null), err(401), ok({ token: '' })]) {
      const { backend } = backendWithToken(bad);
      let called = 0;
      const api = createAppApi(backend, { finalise: async () => (called++, { ok: true, payRunId: 'x', alreadyFinal: false }) });
      expect(await api.payRuns.finalise('w1', INPUTS, 'abc')).toEqual({ ok: false, kind: 'signedOut', message: copy.errors.signedOut });
      expect(called).toBe(0);
    }
  });
  it('a thrown action is a network problem, and a missing action is a failure', async () => {
    const a = createAppApi(backendWithToken().backend, { finalise: async () => { throw new Error('boom'); } });
    expect(await a.payRuns.finalise('w1', INPUTS, 'abc')).toEqual({ ok: false, kind: 'network', message: copy.errors.network });
    const b = createAppApi(backendWithToken().backend);
    expect(await b.payRuns.finalise('w1', INPUTS, 'abc')).toEqual({ ok: false, kind: 'failed', message: copy.errors.failed });
  });
});

const HASH = 'a'.repeat(64);
const SHARE_ROW = { id: 's1', pay_run_id: 'p1', expires_at: '2027-01-20T00:00:00Z', revoked_at: null, created_at: '2026-12-21T00:00:00Z' };
const SHARE = { id: 's1', payRunId: 'p1', expiresAt: '2027-01-20T00:00:00Z', revokedAt: null, createdAt: '2026-12-21T00:00:00Z' };

describe('shares', () => {
  it('list never selects token_hash, filters by pay run and shows the newest first', async () => {
    const { backend, calls } = fakeBackend({ 'payslip_shares.select': [ok([SHARE_ROW])] });
    expect(await createAppApi(backend).shares.list('p1')).toEqual({ ok: true, data: [SHARE] });
    expect(calls[0]).toEqual({ op: 'payslip_shares.select', args: [SHARE_COLUMNS] });
    expect(SHARE_COLUMNS).not.toContain('token_hash');
    expect(calls.find((c) => c.op === 'payslip_shares.eq')!.args).toEqual(['pay_run_id', 'p1']);
    expect(calls.find((c) => c.op === 'payslip_shares.order')!.args).toEqual(['created_at', { ascending: false }]);
  });
  it('create sends only pay_run_id and token_hash', async () => {
    const { backend, calls } = fakeBackend({ 'payslip_shares.insert': [ok(SHARE_ROW)] });
    expect(await createAppApi(backend).shares.create('p1', HASH)).toEqual({ ok: true, data: SHARE });
    expect(calls.find((c) => c.op === 'payslip_shares.insert')!.args[0]).toEqual({ pay_run_id: 'p1', token_hash: HASH });
  });
  it('create refuses anything that is not a SHA-256 hex hash, so a raw token cannot be stored', async () => {
    for (const bad of ['abc', 'A'.repeat(64), 'x'.repeat(43), '']) {
      const { backend, calls } = fakeBackend({ 'payslip_shares.insert': [ok(SHARE_ROW)] });
      expect(await createAppApi(backend).shares.create('p1', bad)).toMatchObject({ ok: false, kind: 'refused' });
      expect(calls).toEqual([]);
    }
  });
  it('revoke updates only revoked_at, for one id', async () => {
    const { backend, calls } = fakeBackend({ 'payslip_shares.update': [ok({ ...SHARE_ROW, revoked_at: '2026-12-22T08:00:00.000Z' })] });
    const api = createAppApi(backend, { now: () => new Date('2026-12-22T08:00:00.000Z') });
    const r = await api.shares.revoke('s1');
    expect(r).toMatchObject({ ok: true, data: { revokedAt: '2026-12-22T08:00:00.000Z' } });
    expect(calls.find((c) => c.op === 'payslip_shares.update')!.args[0]).toEqual({ revoked_at: '2026-12-22T08:00:00.000Z' });
    expect(calls.find((c) => c.op === 'payslip_shares.update.eq')!.args).toEqual(['id', 's1']);
  });
});

describe('error mapping for the guards', () => {
  it.each([
    ['pay_run_final', copy.errors.payRunFinal],
    ['already_final', copy.errors.alreadyFinal],
    ['share_limit', copy.errors.shareLimit],
    ['share_revoked', copy.errors.shareRevoked],
    ['advance_date_in_future', copy.errors.advanceDateInFuture],
    ['advance_ack_in_future', copy.errors.advanceDateInFuture],
    ['advance_ack_set', copy.errors.advanceAckSet],
    ['advance_has_deductions', copy.errors.advanceHasDeductions],
    ['advance_confirmed', copy.errors.advanceConfirmed],
    ['advance_cancelled', copy.errors.advanceCancelled],
  ])('%s has its own sentence and shows no code', (word, sentence) => {
    expect(mapError({ status: 400, code: 'P0001', message: word })).toEqual({ kind: 'refused', message: sentence });
    expect(sentence).not.toMatch(/_|P0001|\d{3}/);
  });
  it('an unknown guard word is a plain failure', () => {
    expect(mapError({ status: 400, code: 'P0001', message: 'something_else' })).toEqual({ kind: 'failed', message: copy.errors.failed });
  });
});

describe('auth.token', () => {
  it('returns the token text only', async () => {
    const { backend } = fakeBackend({ 'auth.token': [ok({ token: 'jwt-1' })] });
    expect(await createAppApi(backend).auth.token()).toEqual({ ok: true, data: 'jwt-1' });
  });
});

describe('the household-wide lists', () => {
  it('reads every advance, oldest first, with no household filter (row level security decides)', async () => {
    const { backend, calls } = fakeBackend({ 'advances.select': [ok([])] });
    expect(await createAppApi(backend).advances.listAll()).toEqual({ ok: true, data: [] });
    expect(calls[0]).toEqual({ op: 'advances.select', args: ['id,worker_id,amount_ngwee,date_given,note,acknowledged_on,repay_per_month_ngwee,cancelled_at'] });
    expect(calls.some((c) => c.op.endsWith('.eq'))).toBe(false);
  });
  it('reads every pay run newest first, with only the "rate not verified" part of the result', async () => {
    const { backend, calls } = fakeBackend({
      'pay_runs.select': [ok([{ id: 'p1', worker_id: 'w1', month: '2026-11-01', status: 'final', rate_not_verified: [{ kind: 'holidayPay' }] }, { id: 'p2', worker_id: 'w1', month: '2026-10-01', status: 'draft', rate_not_verified: null }])],
    });
    const r = await createAppApi(backend).payRuns.listAll();
    expect(r).toEqual({ ok: true, data: [
      { id: 'p1', workerId: 'w1', month: '2026-11-01', status: 'final', rateNotVerified: true },
      { id: 'p2', workerId: 'w1', month: '2026-10-01', status: 'draft', rateNotVerified: false },
    ] });
    expect(calls[0]!.args[0]).toBe('id,worker_id,month,status,rate_not_verified:result->rateNotVerified');
    expect(calls.find((c) => c.op === 'pay_runs.order')?.args).toEqual(['month', { ascending: false }]);
  });
});
