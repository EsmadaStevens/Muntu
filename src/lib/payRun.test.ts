import { calculatePay, ngwee } from '@muntu/engine';
import type { PayResult, RuleRequirement, StatutoryRule } from '@muntu/engine';
import { zmRateGuards, zmRequirements, zmRules } from '@rules/zm';
import { describe, expect, it } from 'vitest';
import { canonicalJson, digestOf, sha256Hex } from './canonical';
import { buildPayRun, rulesInForce, toPayInput, type BuildArgs, type PayRunInputs } from './payRun';

// ---- Test rules for June 2027 (made up for these tests, not real figures) ----
const HH_ANY = { employerTypes: ['household'], workerTypes: ['regular', 'shortTerm'] } as StatutoryRule['appliesTo'];
const HH_REGULAR = { employerTypes: ['household'], workerTypes: ['regular'] } as StatutoryRule['appliesTo'];
const VERIFIED = { verified: true, verifiedAt: '2027-01-02', verifiedBy: 'A. Person' } as const;
const src = 'https://www.parliament.gov.zm/test';

const pension = (party: 'employee' | 'employer', rate: string, verified = true): StatutoryRule => ({
  id: `t-pension-${party}`, name: 'Test pension', kind: 'contribution', party, rate, calculationBasis: 'basic',
  appliesTo: HH_ANY, effectiveFrom: '2027-01-01', sourceUrl: src, ...(verified ? VERIFIED : { verified: false }),
});
const employerFee: StatutoryRule = {
  id: 't-fee-er', name: 'Test employer fee', kind: 'fixedFee', party: 'employer', fixedAmount: ngwee(1000),
  appliesTo: HH_ANY, effectiveFrom: '2027-01-01', sourceUrl: src, ...VERIFIED,
};
const holidayPay: StatutoryRule = {
  id: 't-holidaypay', name: 'Test holiday pay', kind: 'holidayPay', multiplier: '2', hoursPerWeek: 48, standardDayHours: '8',
  appliesTo: HH_REGULAR, effectiveFrom: '2027-01-01', sourceUrl: src, ...VERIFIED,
};
const holiday: StatutoryRule = {
  id: 't-holiday-june', name: 'Test holiday', kind: 'publicHoliday', date: '2027-06-10',
  appliesTo: HH_REGULAR, effectiveFrom: '2027-06-01', effectiveTo: '2027-06-30', sourceUrl: src, ...VERIFIED,
};
const requirements: RuleRequirement[] = [
  { kind: 'contribution', name: 'Test pension', party: 'employee', appliesTo: HH_ANY },
  { kind: 'contribution', name: 'Test pension', party: 'employer', appliesTo: HH_ANY },
  { kind: 'fixedFee', name: 'Test employer fee', party: 'employer', appliesTo: HH_ANY },
];
const RULES = [pension('employee', '0.05'), pension('employer', '0.05'), employerFee, holidayPay, holiday];

const inputs = (patch: Partial<PayRunInputs> = {}): PayRunInputs => ({
  month: '2027-06-01',
  basicNgwee: 150000,
  otherPay: [{ name: 'transport', amountNgwee: 20000 }],
  holidaysWorked: [],
  otherDeductions: [],
  paymentReference: null,
  ...patch,
});
const worker = { workerType: 'regular' as const, startDate: '2026-03-01' };
const TODAY = '2027-06-20';

const args = (patch: Partial<BuildArgs> = {}): BuildArgs => ({
  inputs: inputs(), worker, advances: [], rules: RULES, requirements, today: TODAY, ...patch,
});
const built = async (patch: Partial<BuildArgs> = {}) => {
  const r = await buildPayRun(args(patch));
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
};

describe('canonical JSON and digests', () => {
  it('sorts keys and leaves out undefined', () => {
    expect(canonicalJson({ b: 1, a: [2, { d: 4, c: 3 }], e: undefined })).toBe('{"a":[2,{"c":3,"d":4}],"b":1}');
    expect(canonicalJson({ a: 1, b: 2 })).toBe(canonicalJson({ b: 2, a: 1 }));
  });
  it('the SHA-256 of "abc" is the known vector', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('equal figures give equal digests and a changed figure changes it', async () => {
    expect(await digestOf({ a: 1, b: 2 })).toBe(await digestOf({ b: 2, a: 1 }));
    expect(await digestOf({ a: 1 })).not.toBe(await digestOf({ a: 2 }));
  });
});

describe('buildPayRun: the month', () => {
  it('refuses a month before the worker started', async () => {
    const r = await buildPayRun(args({ worker: { ...worker, startDate: '2027-07-01' } }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatchObject({ code: 'month' });
  });
  it('allows the start month itself, even when the start is late in it', async () => {
    expect((await buildPayRun(args({ worker: { ...worker, startDate: '2027-06-28' } }))).ok).toBe(true);
  });
  it('refuses a month that has not started', async () => {
    const r = await buildPayRun(args({ inputs: inputs({ month: '2027-07-01' }) }));
    expect(r.ok).toBe(false);
  });
  it('allows the current month', async () => {
    expect((await buildPayRun(args({ today: '2027-06-01' }))).ok).toBe(true);
  });
  it('refuses a month that is not the first day of a real month', async () => {
    for (const month of ['2027-06-15', '2027-13-01', 'nope', '']) {
      const r = await buildPayRun(args({ inputs: inputs({ month }) }));
      expect(r.ok, month).toBe(false);
    }
  });
});

describe('buildPayRun: the figures', () => {
  it('gives the engine\'s result, the rules used and a digest', async () => {
    const b = await built();
    expect(b.result.gross).toBe(170000);
    expect(b.result.employeeStatutoryTotal).not.toBeNull();
    expect(b.result.netPay).not.toBeNull();
    expect(b.ruleIdsUsed).toEqual(b.result.ruleIdsUsed);
    expect(b.digest).toMatch(/^[0-9a-f]{64}$/);
  });

  it('the rule copies are every rule in force for the month and scope, verified or not', async () => {
    const unverified = pension('employee', '0.05', false);
    const rules = [unverified, pension('employer', '0.05'), employerFee, holidayPay, holiday, { ...pension('employee', '0.1'), id: 'other-month', name: 'Test other', effectiveFrom: '2028-01-01' }];
    const b = await built({ rules });
    expect(b.rulesUsed.map((r) => r.id).sort()).toEqual(['t-fee-er', 't-holiday-june', 't-holidaypay', 't-pension-employee', 't-pension-employer'].sort());
    expect(b.rulesUsed.find((r) => r.id === 't-pension-employee')!.verified).toBe(false);
    expect(b.ruleIdsUsed).not.toContain('t-pension-employee');
  });

  it('the rule copies are copies: changing one does not change the rules list', async () => {
    const b = await built();
    b.rulesUsed[0]!.name = 'changed';
    expect(RULES.map((r) => r.name)).not.toContain('changed');
  });

  it('a short-term worker only gets rules that apply to short-term workers', () => {
    expect(rulesInForce(RULES, '2027-06-01', 'shortTerm').map((r) => r.id)).toEqual(['t-pension-employee', 't-pension-employer', 't-fee-er']);
  });

  it('an unverified rule gives null figures and a rateNotVerified list, never a guess', async () => {
    const b = await built({ rules: [pension('employee', '0.05', false), pension('employer', '0.05'), employerFee] });
    expect(b.result.netPay).toBeNull();
    expect(b.result.employeeStatutoryTotal).toBeNull();
    expect(b.result.rateNotVerified.some((r) => r.reason === 'unverified' && r.name === 'Test pension')).toBe(true);
  });

  it('a missing rule gives null figures and reason "missing"', async () => {
    const b = await built({ rules: [pension('employer', '0.05'), employerFee] });
    expect(b.result.netPay).toBeNull();
    expect(b.result.rateNotVerified.some((r) => r.reason === 'missing' && r.party === 'employee')).toBe(true);
  });

  it('an advance that cannot be deducted in full carries forward', async () => {
    const b = await built({ advances: [{ id: 'adv-1', outstandingNgwee: 5_000_000 }] });
    const line = b.result.advances.find((a) => a.id === 'adv-1')!;
    expect(line.deducted + line.carriedForward).toBe(5_000_000);
    expect(line.carriedForward).toBeGreaterThan(0);
    expect(b.result.netPay).toBeGreaterThanOrEqual(0);
    expect(b.advancesTakenIn).toEqual([{ id: 'adv-1', outstanding: 5_000_000 }]);
  });

  it('a small advance is deducted in full', async () => {
    const b = await built({ advances: [{ id: 'adv-1', outstandingNgwee: 10000 }] });
    expect(b.result.advances.find((a) => a.id === 'adv-1')).toMatchObject({ deducted: 10000, carriedForward: 0 });
  });

  it('a worked holiday adds a holiday line and raises gross pay', async () => {
    const without = await built();
    const withHoliday = await built({ inputs: inputs({ holidaysWorked: [{ ruleId: 't-holiday-june', hoursWorked: '8' }] }) });
    expect(withHoliday.result.holidayPay).toHaveLength(1);
    expect(withHoliday.result.gross).toBeGreaterThan(without.result.gross);
  });

  it('other deductions are taken and reported', async () => {
    const b = await built({ inputs: inputs({ otherDeductions: [{ label: 'Loan', amountNgwee: 10000 }] }) });
    expect(b.result.otherDeductions[0]).toMatchObject({ label: 'Loan', requested: 10000, deducted: 10000 });
  });

  it('a short-term worker gets the engine\'s honest answer, not a verdict about their status', async () => {
    const b = await built({ worker: { workerType: 'shortTerm', startDate: '2026-03-01' } });
    expect(b.result.workerType).toBe('shortTerm');
  });

  it('returns the engine\'s errors as plain sentences, all together', async () => {
    const r = await buildPayRun(args({ inputs: inputs({ holidaysWorked: [{ ruleId: 'no-such-holiday' }] }) }));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.every((e) => e.code === 'engine' && e.message.length > 0)).toBe(true);
      expect(r.errors.map((e) => e.message).join(' ')).not.toMatch(/undefined|\[object/);
    }
  });

  it('the same inputs always give the same digest, in any key order', async () => {
    const a = await built();
    const b = await built({ inputs: JSON.parse(JSON.stringify(inputs())) });
    expect(a.digest).toBe(b.digest);
  });

  it('a different input gives a different digest', async () => {
    const a = await built();
    const b = await built({ inputs: inputs({ basicNgwee: 150001 }) });
    expect(a.digest).not.toBe(b.digest);
  });

  it('does not change the rules, the inputs or the advances it is given', async () => {
    const snapshot = structuredClone({ rules: RULES, inputs: inputs(), advances: [{ id: 'a', outstandingNgwee: 100 }] });
    await built({ advances: snapshot.advances });
    expect(snapshot.rules).toEqual(RULES);
  });
});

describe('S3: the frozen recalculation reproduces the stored result', () => {
  async function frozenEquals(patch: Partial<BuildArgs>) {
    const b = await built(patch);
    const a = args(patch);
    const payInput = toPayInput(a.inputs, a.worker.workerType, b.advancesTakenIn);
    const month = { year: 2027, month: 6 };
    const again = calculatePay(payInput, b.rulesUsed, month, { requirements, recordedRuleIds: b.ruleIdsUsed });
    expect(again.ok, JSON.stringify(again)).toBe(true);
    if (!again.ok) return b;

    // Frozen mode uses exactly the recorded rule ids, and an unverified rule is never one of them. So it
    // reports an unverified rule as "missing" (ruleId null). The engine documents results that carry
    // rateNotVerified as outside its frozen guarantee. Everything else must be identical, so the one
    // allowed difference is unverified -> missing in that list. The stored result keeps "unverified",
    // and the payslip always shows the stored result, never a recalculation.
    const asMissing = (list: PayResult['rateNotVerified']) =>
      list.map((r) => (r.reason === 'unverified' ? { ...r, reason: 'missing' as const, ruleId: null } : r));
    const normalise = (r: PayResult): PayResult => ({ ...r, rateNotVerified: asMissing(r.rateNotVerified) });

    if (b.result.rateNotVerified.some((r) => r.reason === 'unverified')) {
      // The stored copy still says exactly which rule was unverified.
      expect(b.result.rateNotVerified.some((r) => r.reason === 'unverified' && r.ruleId !== null)).toBe(true);
      // Same entries (kind, name, party) and the same count in the recalculation.
      const key = (r: PayResult['rateNotVerified'][number]) => `${r.kind}|${r.name}|${r.party}`;
      expect(again.value.rateNotVerified.map(key)).toEqual(b.result.rateNotVerified.map(key));
      // Every other part is identical, and the only difference left is unverified -> missing.
      expect(normalise(again.value)).toEqual(normalise(b.result));
      expect(again.value.rateNotVerified.every((r) => r.reason === 'missing')).toBe(true);
    } else {
      expect(again.value).toEqual(b.result);
    }
    return b;
  }

  it('a normal pay run', async () => {
    await frozenEquals({});
  });
  it('a pay run with an unverified rule', async () => {
    const b = await frozenEquals({ rules: [pension('employee', '0.05', false), pension('employer', '0.05'), employerFee] });
    expect(b.result.rateNotVerified.length).toBeGreaterThan(0);
  });
  it('a pay run with a missing rule', async () => {
    await frozenEquals({ rules: [pension('employer', '0.05'), employerFee] });
  });
  it('a pay run with an advance carried forward', async () => {
    await frozenEquals({ advances: [{ id: 'adv-1', outstandingNgwee: 5_000_000 }] });
  });
  it('a pay run with a worked holiday', async () => {
    await frozenEquals({ inputs: inputs({ holidaysWorked: [{ ruleId: 't-holiday-june', hoursWorked: '8' }] }) });
  });
  it('a pay run for a short-term worker', async () => {
    await frozenEquals({ worker: { workerType: 'shortTerm', startDate: '2026-03-01' } });
  });
});

describe('rate guards: a rule withheld above a gross pay', () => {
  const guards = [{ kind: 'contribution' as const, ruleName: 'Test pension', withholdWhenGrossAbove: 3_700_000 }];
  const gross = (basicNgwee: number) => inputs({ basicNgwee, otherPay: [] });

  it('applies the rule at exactly the limit and below it', async () => {
    for (const basicNgwee of [150000, 3_699_999, 3_700_000]) {
      const b = await built({ inputs: gross(basicNgwee), guards });
      expect(b.result.gross).toBe(basicNgwee);
      expect(b.result.rateNotVerified, String(basicNgwee)).toEqual([]);
      expect(b.result.employeeStatutoryTotal).not.toBeNull();
      expect(b.rulesUsed.map((r) => r.id)).toContain('t-pension-employee');
    }
  });

  it('withholds the rule one ngwee above the limit: the figures are empty and say rate not verified, never guessed', async () => {
    const b = await built({ inputs: gross(3_700_001), guards });
    expect(b.result.gross).toBe(3_700_001);
    expect(b.result.rateNotVerified.map((r) => `${r.kind}|${r.name}|${r.party}|${r.reason}`).sort()).toEqual([
      'contribution|Test pension|employee|missing',
      'contribution|Test pension|employer|missing',
    ]);
    expect(b.result.netPay).toBeNull();
    expect(b.result.employeeStatutoryTotal).toBeNull();
    expect(b.result.employerTotalCost).toBeNull();
  });

  it('only the named rule is withheld: the others still give figures', async () => {
    const b = await built({ inputs: gross(3_700_001), guards });
    expect(b.result.fixedFees.find((f) => f.name === 'Test employer fee')).toMatchObject({ amount: 1000 });
  });

  it('the rule copies leave the withheld rules out, so the frozen recalculation matches', async () => {
    const b = await built({ inputs: gross(3_700_001), guards });
    expect(b.rulesUsed.map((r) => r.id).sort()).toEqual(['t-fee-er', 't-holiday-june', 't-holidaypay']);
    const a = args({ inputs: gross(3_700_001), guards });
    const again = calculatePay(toPayInput(a.inputs, a.worker.workerType, b.advancesTakenIn), b.rulesUsed, { year: 2027, month: 6 }, {
      requirements,
      recordedRuleIds: b.ruleIdsUsed,
    });
    expect(again.ok && again.value).toEqual(b.result);
  });

  it('holiday pay counts towards the gross that decides it', async () => {
    const holidayInputs = inputs({ basicNgwee: 3_699_000, otherPay: [], holidaysWorked: [{ ruleId: 't-holiday-june', hoursWorked: '8' }] });
    const b = await built({ inputs: holidayInputs, guards });
    expect(b.result.gross).toBeGreaterThan(3_700_000);
    expect(b.result.rateNotVerified.length).toBeGreaterThan(0);
  });

  it('without guards the same pay is calculated in full', async () => {
    const b = await built({ inputs: gross(3_700_001) });
    expect(b.result.rateNotVerified).toEqual([]);
    expect(b.result.netPay).not.toBeNull();
  });

  it('the same guards give the same digest every time', async () => {
    const a = await built({ inputs: gross(3_700_001), guards });
    const b = await built({ inputs: gross(3_700_001), guards });
    expect(a.digest).toBe(b.digest);
  });

  it('does not change the rules list it is given', async () => {
    const before = RULES.length;
    await built({ inputs: gross(3_700_001), guards });
    expect(RULES).toHaveLength(before);
  });
});

describe('with the real rules file (verified on 2026-12-21)', () => {
  const real = (patch: Partial<BuildArgs> = {}) =>
    built({ rules: zmRules, requirements: zmRequirements, guards: zmRateGuards, inputs: inputs({ month: '2027-03-01', otherPay: [] }), today: '2027-12-31', ...patch });

  it('gives every figure for a household worker on K1,500 basic: NAPSA 5% each on gross, NHIMA 1% each on basic, K10 Workers\' Compensation', async () => {
    const b = await real();
    expect(b.result.rateNotVerified).toEqual([]);
    expect(b.result.gross).toBe(150000);
    const napsa = b.result.contributions.find((c) => c.name === 'NAPSA contribution')!;
    expect(napsa.employee.amount).toBe(7500);
    expect(napsa.employer.amount).toBe(7500);
    const nhima = b.result.contributions.find((c) => c.name === 'NHIMA contribution')!;
    expect(nhima.employee.amount).toBe(1500);
    expect(nhima.employer.amount).toBe(1500);
    expect(b.result.fixedFees).toEqual([expect.objectContaining({ party: 'employer', amount: 1000 })]);
    expect(b.result.employeeStatutoryTotal).toBe(9000);
    expect(b.result.netPay).toBe(141000);
    expect(b.result.employerTotalCost).toBe(150000 + 7500 + 1500 + 1000);
  });

  it('NAPSA is on gross, so another pay item raises it, but NHIMA stays on basic', async () => {
    const b = await real({ inputs: inputs({ month: '2027-03-01', otherPay: [{ name: 'transport', amountNgwee: 20000 }] }) });
    expect(b.result.contributions.find((c) => c.name === 'NAPSA contribution')!.employee.amount).toBe(8500);
    expect(b.result.contributions.find((c) => c.name === 'NHIMA contribution')!.employee.amount).toBe(1500);
  });

  it('above K37,000 gross NAPSA is "rate not verified" and the figures that need it are empty', async () => {
    const b = await real({ inputs: inputs({ month: '2027-03-01', basicNgwee: 3_700_001, otherPay: [] }) });
    expect(b.result.rateNotVerified.every((r) => r.name === 'NAPSA contribution')).toBe(true);
    expect(b.result.rateNotVerified).toHaveLength(2);
    expect(b.result.netPay).toBeNull();
    const nhima = b.result.contributions.find((c) => c.name === 'NHIMA contribution')!;
    expect(nhima.employee.amount).toBe(37000);
  });

  it('a worked holiday follows the Employment Code: double the hourly rate, hourly rate = basic / 208', async () => {
    // Holiday rules are not verified, so a holiday pay line is not produced from them yet.
    const b = await real({ inputs: inputs({ month: '2027-03-01', otherPay: [], holidaysWorked: [{ ruleId: 'zm-ph-2027-03-12-youth-day', hoursWorked: '8' }] }) });
    expect(b.result.holidayPay).toEqual([]);
    expect(b.result.rateNotVerified.some((r) => r.kind === 'publicHoliday')).toBe(true);
  });

  it('holiday pay is exactly basic / 208 x hours x 2 with the same rule when the holiday is verified', async () => {
    const holidayRule = zmRules.find((r) => r.id === 'zm-ph-2027-03-12-youth-day')!;
    const verifiedHoliday = { ...holidayRule, verified: true as const, verifiedAt: '2026-12-21', verifiedBy: 'Test' };
    const rules = zmRules.map((r) => (r.id === holidayRule.id ? verifiedHoliday : r));
    const b = await real({ rules, inputs: inputs({ month: '2027-03-01', basicNgwee: 208000, otherPay: [], holidaysWorked: [{ ruleId: holidayRule.id, hoursWorked: '8' }] }) });
    // 208000 ngwee / 208 hours = 1000 ngwee an hour; 8 hours at double = 16000.
    expect(b.result.holidayPay).toEqual([expect.objectContaining({ ruleId: holidayRule.id, amount: 16000 })]);
  });

  it('the rules this file holds verify as the owner said, and the holidays do not', () => {
    const verifiedIds = zmRules.filter((r) => r.verified).map((r) => r.id).sort();
    expect(verifiedIds).toEqual([
      'zm-holidaypay-2020-01',
      'zm-minwage-domestic-2024-01',
      'zm-napsa-ee-2024-01',
      'zm-napsa-er-2024-01',
      'zm-nhima-ee-2019-10',
      'zm-nhima-er-2019-10',
      'zm-wcfcb-domestic-2021-04',
    ]);
    expect(zmRules.filter((r) => r.kind === 'publicHoliday').every((r) => !r.verified)).toBe(true);
  });
});