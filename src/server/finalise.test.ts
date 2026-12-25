import { ngwee, type RuleRequirement, type StatutoryRule } from '@muntu/engine';
import { describe, expect, it, vi } from 'vitest';
import { copy } from '@/lib/copy';
import { buildPayRun, type PayRunInputs } from '@/lib/payRun';
import { finalisePayRunCore, parseFinaliseRequest, type FinaliseDeps, type FinaliseWorker, type FinaliseWrite, type SourceResult, type UserSource } from './finalise';

// ---- Test rules for December 2026 (made up for these tests) ----
const ANY = { employerTypes: ['household'], workerTypes: ['regular', 'shortTerm'] } as StatutoryRule['appliesTo'];
const VERIFIED = { verified: true, verifiedAt: '2026-12-01', verifiedBy: 'A. Person' } as const;
const src = 'https://www.parliament.gov.zm/test';
const pension = (party: 'employee' | 'employer'): StatutoryRule => ({
  id: `t-pension-${party}`, name: 'Test pension', kind: 'contribution', party, rate: '0.05', calculationBasis: 'basic',
  appliesTo: ANY, effectiveFrom: '2026-01-01', sourceUrl: src, ...VERIFIED,
});
const fee: StatutoryRule = { id: 't-fee', name: 'Test fee', kind: 'fixedFee', party: 'employer', fixedAmount: ngwee(1000), appliesTo: ANY, effectiveFrom: '2026-01-01', sourceUrl: src, ...VERIFIED };
const RULES = [pension('employee'), pension('employer'), fee];
const REQUIREMENTS: RuleRequirement[] = [
  { kind: 'contribution', name: 'Test pension', party: 'employee', appliesTo: ANY },
  { kind: 'contribution', name: 'Test pension', party: 'employer', appliesTo: ANY },
];

const TOKEN = 'aaaa.bbbb.cccc';
const WORKER_ID = '11111111-1111-4111-8111-111111111111';
const DIGEST_X = 'f'.repeat(64);
const INPUTS: PayRunInputs = { month: '2026-12-01', basicNgwee: 130000, otherPay: [{ name: 'Transport', amountNgwee: 20000 }], holidaysWorked: [], otherDeductions: [], paymentReference: null };
const WORKER: FinaliseWorker = { id: WORKER_ID, name: 'Mary Banda', role: 'Cook', workerType: 'regular', startDate: '2026-03-01', isGuard: false };
const TODAY = '2026-12-16';

const okR = <T,>(data: T): SourceResult<T> => ({ ok: true, data });

function setup(parts: { source?: Partial<UserSource>; write?: FinaliseDeps['writeFinal'] } = {}) {
  const logs: string[] = [];
  const writes: FinaliseWrite[] = [];
  const tokens: string[] = [];
  const source: UserSource = {
    worker: async () => okR<FinaliseWorker | null>(WORKER),
    displayName: async () => okR<string | null>('Zimba household'),
    advances: async () => okR([]),
    finalRuns: async () => okR([]),
    ...parts.source,
  };
  const deps: FinaliseDeps = {
    today: () => TODAY,
    rules: RULES,
    requirements: REQUIREMENTS,
    guards: [],
    userSource: (t) => (tokens.push(t), source),
    writeFinal: parts.write ?? (async (w) => (writes.push(w), { ok: true, id: 'new-run' })),
    log: (k) => logs.push(k),
  };
  return { deps, logs, writes, tokens };
}

/** What the browser does for the preview: the same shared function, then the digest. */
async function previewDigest(inputs: PayRunInputs, advances: { id: string; outstandingNgwee: number; repayPerMonthNgwee?: number | null }[] = []) {
  const r = await buildPayRun({ inputs, worker: { workerType: 'regular', startDate: WORKER.startDate, isGuard: false }, advances, rules: RULES, requirements: REQUIREMENTS, guards: [], today: TODAY });
  if (!r.ok) throw new Error('preview failed');
  return r.value;
}
const request = (patch: Record<string, unknown> = {}, inputs: PayRunInputs = INPUTS, digest = DIGEST_X) => ({ accessToken: TOKEN, workerId: WORKER_ID, inputs, previewDigest: digest, ...patch });

describe('the request is checked and trimmed', () => {
  it.each([
    ['no token', { accessToken: '' }],
    ['a token that is not a JWT', { accessToken: 'not a token' }],
    ['a worker id that is not a UUID', { workerId: 'w1' }],
    ['a digest that is not SHA-256 hex', { previewDigest: 'abc' }],
    ['a month that is not the first of a month', { inputs: { ...INPUTS, month: '2026-12-05' } }],
    ['a negative amount', { inputs: { ...INPUTS, basicNgwee: -1 } }],
    ['an amount with decimals', { inputs: { ...INPUTS, basicNgwee: 1.5 } }],
    ['too many items', { inputs: { ...INPUTS, otherPay: Array.from({ length: 41 }, () => ({ name: 'x', amountNgwee: 1 })) } }],
    ['a reference over 40 characters', { inputs: { ...INPUTS, paymentReference: 'x'.repeat(41) } }],
    ['hours of zero', { inputs: { ...INPUTS, holidaysWorked: [{ ruleId: 'h', hoursWorked: '0' }] } }],
  ])('refuses %s', (_name, patch) => {
    expect(parseFinaliseRequest(request(patch))).toBeNull();
  });
  it('drops every field it does not know, at the top and inside the inputs', () => {
    const parsed = parseFinaliseRequest({
      ...request(),
      result: { gross: 1 }, rulesUsed: [], advances: [{ id: 'a', outstanding: 1 }], workerName: 'Someone Else', employerName: 'X',
      inputs: { ...INPUTS, result: 1, status: 'final', otherPay: [{ name: 'Transport', amountNgwee: 20000, extra: 1 }] },
    });
    expect(parsed).not.toBeNull();
    expect(Object.keys(parsed!).sort()).toEqual(['accessToken', 'inputs', 'previewDigest', 'workerId']);
    expect(Object.keys(parsed!.inputs).sort()).toEqual(['basicNgwee', 'holidaysWorked', 'month', 'otherDeductions', 'otherPay', 'paymentReference']);
    expect(parsed!.inputs.otherPay).toEqual([{ name: 'Transport', amountNgwee: 20000 }]);
  });
  it('a malformed request gives "invalid", reads nothing and writes nothing', async () => {
    const s = setup();
    const r = await finalisePayRunCore({ accessToken: 5 }, s.deps);
    expect(r).toEqual({ ok: false, kind: 'invalid', message: copy.finalise.invalid });
    expect(s.tokens).toEqual([]);
    expect(s.writes).toEqual([]);
  });
});

describe('who and what', () => {
  it('reads as the user with the token it was given', async () => {
    const s = setup();
    await finalisePayRunCore(request(), s.deps);
    expect(s.tokens).toEqual([TOKEN]);
  });
  it('refuses a worker the user cannot see, and writes nothing', async () => {
    const s = setup({ source: { worker: async () => okR<FinaliseWorker | null>(null) } });
    expect(await finalisePayRunCore(request(), s.deps)).toEqual({ ok: false, kind: 'refused', message: copy.finalise.refused });
    expect(s.writes).toEqual([]);
  });
  it('maps a signed-out source to signedOut, and any other source failure to a plain failure', async () => {
    const out = setup({ source: { worker: async () => ({ ok: false, kind: 'signedOut' }) } });
    expect(await finalisePayRunCore(request(), out.deps)).toEqual({ ok: false, kind: 'signedOut', message: copy.errors.signedOut });
    for (const part of ['displayName', 'advances', 'finalRuns'] as const) {
      const s = setup({ source: { [part]: async () => ({ ok: false, kind: 'failed' }) } });
      expect(await finalisePayRunCore(request(), s.deps)).toEqual({ ok: false, kind: 'failed', message: copy.errors.failed });
      expect(s.writes).toEqual([]);
    }
    const thrown = setup({ source: { worker: async () => { throw new Error('secret detail'); } } });
    expect(await finalisePayRunCore(request(), thrown.deps)).toEqual({ ok: false, kind: 'failed', message: copy.errors.failed });
  });
  it('refuses a month before the start month and a month that has not started', async () => {
    for (const month of ['2026-02-01', '2027-01-01']) {
      const s = setup();
      const r = await finalisePayRunCore(request({ inputs: { ...INPUTS, month } }), s.deps);
      expect(r).toMatchObject({ ok: false, kind: 'invalid' });
      expect(s.writes).toEqual([]);
    }
  });
  it('takes the worker, the name, the role and the household name from the source, never from the request', async () => {
    const s = setup();
    const d = await previewDigest(INPUTS);
    await finalisePayRunCore({ ...request({}, INPUTS, d.digest), workerName: 'Hacker', workerRole: 'Boss', employerName: 'Fake household', workerType: 'shortTerm' }, s.deps);
    expect(s.writes).toHaveLength(1);
    expect(s.writes[0]).toMatchObject({ p_worker_id: WORKER_ID, p_worker_name: 'Mary Banda', p_worker_role: 'Cook', p_employer_name: 'Zimba household' });
  });
});

describe('the figures', () => {
  const CASES: { name: string; inputs: PayRunInputs; advances?: { id: string; amount: number; given: string }[] }[] = [
    { name: 'plain', inputs: INPUTS },
    { name: 'with other pay and a deduction', inputs: { ...INPUTS, otherPay: [{ name: 'Bonus', amountNgwee: 5000 }], otherDeductions: [{ label: 'Loan', amountNgwee: 3000 }], paymentReference: 'REF-1' } },
    { name: 'with an advance', inputs: INPUTS, advances: [{ id: 'a1', amount: 50000, given: '2026-12-05' }] },
    { name: 'with an advance larger than net pay', inputs: { ...INPUTS, basicNgwee: 30000, otherPay: [] }, advances: [{ id: 'a1', amount: 900000, given: '2026-12-05' }] },
    { name: 'for the first month', inputs: { ...INPUTS, month: '2026-03-01' } },
  ];
  it.each(CASES)('the preview and the action agree on every figure and the digest: $name', async ({ inputs, advances }) => {
    const stored = (advances ?? []).map((a) => ({ id: a.id, amountNgwee: a.amount, dateGiven: a.given }));
    const preview = await previewDigest(inputs, stored.map((a) => ({ id: a.id, outstandingNgwee: a.amountNgwee })));
    const s = setup({ source: { advances: async () => okR(stored) } });
    const r = await finalisePayRunCore(request({}, inputs, preview.digest), s.deps);
    expect(r).toEqual({ ok: true, payRunId: 'new-run', alreadyFinal: false });
    const w = s.writes[0]!;
    expect(w.p_result).toEqual(preview.result);
    expect(w.p_rules_used).toEqual(preview.rulesUsed);
    expect(w.p_rule_ids_used).toEqual(preview.ruleIdsUsed);
    expect(w.p_advances_taken_in).toEqual(preview.advancesTakenIn);
  });
  it('writes exactly once, with the inputs and the frozen names', async () => {
    const s = setup();
    const d = await previewDigest(INPUTS);
    await finalisePayRunCore(request({}, INPUTS, d.digest), s.deps);
    expect(s.writes).toHaveLength(1);
    expect(s.writes[0]).toMatchObject({
      p_month: '2026-12-01', p_basic_ngwee: 130000, p_other_pay: INPUTS.otherPay, p_holidays_worked: [], p_other_deductions: [], p_payment_reference: null,
    });
  });
  it('a different digest returns "changed" with the server figures and writes nothing', async () => {
    const s = setup();
    const r = await finalisePayRunCore(request(), s.deps);
    expect(r).toMatchObject({ ok: false, kind: 'changed', message: 'The figures changed since you looked. Please check them and confirm again.' });
    if (!r.ok && r.kind === 'changed') expect(r.figures.digest).toBe((await previewDigest(INPUTS)).digest);
    expect(s.writes).toEqual([]);
  });
  it('the server works out advances from the database: an advance the browser never saw changes the digest', async () => {
    const preview = await previewDigest(INPUTS);
    const s = setup({ source: { advances: async () => okR([{ id: 'a1', amountNgwee: 50000, dateGiven: '2026-12-05' }]) } });
    expect(await finalisePayRunCore(request({}, INPUTS, preview.digest), s.deps)).toMatchObject({ ok: false, kind: 'changed' });
    expect(s.writes).toEqual([]);
  });
});

describe('advances with agreed terms, and cancelled advances', () => {
  it('holds an advance to its agreed monthly repayment, the same way the preview does, and stores what the engine was given', async () => {
    const stored = [{ id: 'a1', amountNgwee: 50000, dateGiven: '2026-12-05', repayPerMonthNgwee: 10000 }];
    const preview = await previewDigest(INPUTS, [{ id: 'a1', outstandingNgwee: 50000, repayPerMonthNgwee: 10000 }]);
    const s = setup({ source: { advances: async () => okR(stored) } });
    expect(await finalisePayRunCore(request({}, INPUTS, preview.digest), s.deps)).toEqual({ ok: true, payRunId: 'new-run', alreadyFinal: false });
    const w = s.writes[0]!;
    expect(w.p_advances_taken_in).toEqual([{ id: 'a1', outstanding: 10000, fullOutstanding: 50000 }]);
    expect(w.p_result).toEqual(preview.result);
    expect((w.p_result as { advances: { deducted: number; carriedForward: number }[] }).advances[0]).toMatchObject({ deducted: 10000, carriedForward: 40000 });
  });
  it('a browser that did not know the agreed amount gets "changed", and nothing is written', async () => {
    const withoutTerms = await previewDigest(INPUTS, [{ id: 'a1', outstandingNgwee: 50000 }]);
    const s = setup({ source: { advances: async () => okR([{ id: 'a1', amountNgwee: 50000, dateGiven: '2026-12-05', repayPerMonthNgwee: 10000 }]) } });
    expect(await finalisePayRunCore(request({}, INPUTS, withoutTerms.digest), s.deps)).toMatchObject({ ok: false, kind: 'changed' });
    expect(s.writes).toEqual([]);
  });
  it('never takes a cancelled advance from pay', async () => {
    const none = await previewDigest(INPUTS);
    const s = setup({ source: { advances: async () => okR([{ id: 'a1', amountNgwee: 50000, dateGiven: '2026-12-05', cancelledAt: '2026-12-06T00:00:00Z' }]) } });
    expect(await finalisePayRunCore(request({}, INPUTS, none.digest), s.deps)).toMatchObject({ ok: true });
    expect(s.writes[0]!.p_advances_taken_in).toEqual([]);
    expect((s.writes[0]!.p_result as { advances: unknown[] }).advances).toEqual([]);
  });
});

describe('twice', () => {
  it('an existing final run for the month returns it without writing', async () => {
    const s = setup({ source: { finalRuns: async () => okR([{ id: 'old-run', month: '2026-12-01', result: { advances: [] } }]) } });
    expect(await finalisePayRunCore(request(), s.deps)).toEqual({ ok: true, payRunId: 'old-run', alreadyFinal: true });
    expect(s.writes).toEqual([]);
  });
  it('a race (already_final from the database) returns the pay run that won', async () => {
    let reads = 0;
    const d = await previewDigest(INPUTS);
    const s = setup({
      source: { finalRuns: async () => okR(++reads > 1 ? [{ id: 'winner', month: '2026-12-01', result: { advances: [] } }] : []) },
      write: async () => ({ ok: false, code: 'already_final' }),
    });
    expect(await finalisePayRunCore(request({}, INPUTS, d.digest), s.deps)).toEqual({ ok: true, payRunId: 'winner', alreadyFinal: true });
  });
  it('any other write failure is a plain failure and nothing is final', async () => {
    const d = await previewDigest(INPUTS);
    const s = setup({ write: async () => ({ ok: false, code: 'failed' }) });
    expect(await finalisePayRunCore(request({}, INPUTS, d.digest), s.deps)).toEqual({ ok: false, kind: 'failed', message: copy.errors.failed });
    const thrown = setup({ write: async () => { throw new Error('db down'); } });
    expect(await finalisePayRunCore(request({}, INPUTS, d.digest), thrown.deps)).toEqual({ ok: false, kind: 'failed', message: copy.errors.failed });
  });
});

describe('the log', () => {
  it('holds only the kind of failure, never the token, a name or an amount', async () => {
    const all: string[] = [];
    const d = await previewDigest(INPUTS);
    const scenarios = [
      setup({ source: { worker: async () => okR<FinaliseWorker | null>(null) } }),
      setup({ source: { worker: async () => { throw new Error(`${TOKEN} Mary Banda 130000`); } } }),
      setup({ write: async () => ({ ok: false, code: 'failed' }) }),
      setup(),
    ];
    for (const s of scenarios) {
      await finalisePayRunCore(request({}, INPUTS, s === scenarios[2] ? d.digest : DIGEST_X), s.deps);
      all.push(...s.logs);
    }
    await finalisePayRunCore({ accessToken: TOKEN }, scenarios[3]!.deps);
    all.push(...scenarios[3]!.logs);
    expect(all.length).toBeGreaterThan(3);
    for (const line of all) {
      expect(line).toMatch(/^[a-z-]+$/);
      expect(line).not.toContain(TOKEN);
      expect(line).not.toMatch(/Mary|Banda|\d{4}/);
    }
    expect(vi.isMockFunction(console.error)).toBe(false);
  });
});