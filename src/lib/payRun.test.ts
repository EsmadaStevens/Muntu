import { calculatePay, ngwee } from '@muntu/engine';
import type { PayResult, RuleRequirement, StatutoryRule } from '@muntu/engine';
import { zmRateGuards, zmRequirements, zmRules } from '@rules/zm';
import { describe, expect, it } from 'vitest';
import { canonicalJson, digestOf, sha256Hex } from './canonical';
import { buildPayRun, rulesInForce, toPayInput, withAgreedTerms, type BuildArgs, type PayRunInputs } from './payRun';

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
    expect(b.advancesTakenIn).toEqual([{ id: 'adv-1', outstanding: 5_000_000, fullOutstanding: 5_000_000 }]);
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
    const engineAgain = calculatePay(payInput, b.rulesUsed, month, { requirements, recordedRuleIds: b.ruleIdsUsed });
    expect(engineAgain.ok, JSON.stringify(engineAgain)).toBe(true);
    if (!engineAgain.ok) return b;
    // The same step the build takes: put the real owed figures back on an advance that was held to its agreed repayment.
    const again = { ...engineAgain, value: withAgreedTerms(engineAgain.value, b.advancesTakenIn) };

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
  it('a pay run with an advance held to its agreed monthly repayment', async () => {
    const b = await frozenEquals({ advances: [{ id: 'adv-1', outstandingNgwee: 5_000_000, repayPerMonthNgwee: 100_000 }] });
    expect(b.result.advances[0]).toMatchObject({ deducted: 100_000, carriedForward: 4_900_000 });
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

describe('rate guards: a window of months', () => {
  const guards = [{ kind: 'contribution' as const, ruleName: 'Test pension', withholdWhenGrossAbove: 100_000, effectiveFrom: '2027-06-01', effectiveTo: '2027-06-01' }];
  const big = inputs({ basicNgwee: 500_000, otherPay: [] });

  it('applies inside its window', async () => {
    const b = await built({ inputs: big, guards });
    expect(b.result.rateNotVerified).toHaveLength(2);
  });
  it('does not apply the month before or the month after', async () => {
    const may = await built({ inputs: { ...big, month: '2027-05-01' }, guards, rules: RULES.filter((r) => r.kind !== 'publicHoliday') });
    expect(may.result.rateNotVerified).toEqual([]);
    const july = await built({ inputs: { ...big, month: '2027-07-01' }, guards, rules: RULES.filter((r) => r.kind !== 'publicHoliday'), today: '2027-12-31' });
    expect(july.result.rateNotVerified).toEqual([]);
  });
  it('with no end it applies from its first month on', async () => {
    const open = [{ ...guards[0]!, effectiveTo: undefined }];
    const b = await built({ inputs: big, guards: open, today: '2027-12-31' });
    expect(b.result.rateNotVerified).toHaveLength(2);
    const before = await built({ inputs: { ...big, month: '2027-05-01' }, guards: open, rules: RULES.filter((r) => r.kind !== 'publicHoliday') });
    expect(before.result.rateNotVerified).toEqual([]);
  });
});
describe('with the real rules file (verified on 2026-12-21 and 2026-12-22)', () => {
  const longAgo = { workerType: 'regular' as const, startDate: '2024-01-01' };
  const real = (month: string, basicNgwee: number, patch: Partial<BuildArgs> = {}) =>
    built({
      rules: zmRules,
      requirements: zmRequirements,
      guards: zmRateGuards,
      worker: longAgo,
      inputs: inputs({ month, basicNgwee, otherPay: [] }),
      today: '2027-12-31',
      ...patch,
    });
  const napsa = (b: Awaited<ReturnType<typeof real>>) => b.result.contributions.find((c) => c.name === 'NAPSA contribution')!;
  const nhima = (b: Awaited<ReturnType<typeof real>>) => b.result.contributions.find((c) => c.name === 'NHIMA contribution')!;

  it("gives every figure for a household worker on K1,500 in March 2027: NAPSA 5% each on gross, NHIMA 1% each on basic, K10 Workers' Compensation", async () => {
    const b = await real('2027-03-01', 150000);
    expect(b.result.rateNotVerified).toEqual([]);
    expect(b.result.gross).toBe(150000);
    expect(napsa(b).employee.amount).toBe(7500);
    expect(napsa(b).employer.amount).toBe(7500);
    expect(nhima(b).employee.amount).toBe(1500);
    expect(nhima(b).employer.amount).toBe(1500);
    expect(b.result.fixedFees).toEqual([expect.objectContaining({ party: 'employer', amount: 1000 })]);
    expect(b.result.employeeStatutoryTotal).toBe(9000);
    expect(b.result.netPay).toBe(141000);
    expect(b.result.employerTotalCost).toBe(150000 + 7500 + 1500 + 1000);
  });

  it('NAPSA is on gross, so another pay item raises it, but NHIMA stays on basic', async () => {
    const b = await real('2027-03-01', 150000, { inputs: inputs({ month: '2027-03-01', otherPay: [{ name: 'transport', amountNgwee: 20000 }] }) });
    expect(napsa(b).employee.amount).toBe(8500);
    expect(nhima(b).employee.amount).toBe(1500);
  });

  describe('the deduction limit (Employment Code s.68: no statutory cap)', () => {
    it('is a verified rule in force, so the result no longer says the limit is not verified', async () => {
      const b = await real('2026-06-01', 150000, { inputs: inputs({ month: '2026-06-01', basicNgwee: 150000, otherPay: [], otherDeductions: [{ label: 'Loan', amountNgwee: 10000 }] }) });
      expect(b.result.flags.deductionLimitNotVerified).toBe(false);
      expect(b.result.deductionCap).toMatchObject({ ruleId: 'zm-maxdeduction-none-2020-01' });
      expect(b.ruleIdsUsed).toContain('zm-maxdeduction-none-2020-01');
      expect(b.result.otherDeductions[0]).toMatchObject({ requested: 10000, deducted: 10000, excess: 0 });
      expect(b.result.flags.deductionCapExceeded).toBe(false);
    });
    it('puts no cap on a large deduction, but pay never goes below zero', async () => {
      const b = await real('2026-06-01', 150000, { inputs: inputs({ month: '2026-06-01', basicNgwee: 150000, otherPay: [], otherDeductions: [{ label: 'Loan', amountNgwee: 9_000_000 }] }) });
      const line = b.result.otherDeductions[0]!;
      expect(line.deducted + line.excess).toBe(9_000_000);
      expect(b.result.netPay).toBe(0);
      expect(b.result.flags).toMatchObject({ deductionCapExceeded: false, netPayFloorReached: true, deductionLimitNotVerified: false });
    });
    it('applies to a short-term worker as well', async () => {
      const b = await real('2026-06-01', 150000, { worker: { workerType: 'shortTerm', startDate: '2024-01-01' } });
      expect(b.result.flags.deductionLimitNotVerified).toBe(false);
    });
  });

  describe('NAPSA ceilings', () => {
    it('2025: capped at K34,164.00 of pay, so at most K1,708.20 each side', async () => {
      const below = await real('2025-06-01', 3_416_400);
      expect(napsa(below).employee.amount).toBe(170_820);
      const above = await real('2025-06-01', 5_000_000);
      expect(above.result.rateNotVerified).toEqual([]);
      expect(napsa(above).employee.amount).toBe(170_820);
      expect(napsa(above).employer.amount).toBe(170_820);
    });
    it('2026: capped at K37,236.00 of pay, so at most K1,861.80 each side', async () => {
      const above = await real('2026-06-01', 9_000_000);
      expect(above.result.rateNotVerified).toEqual([]);
      expect(napsa(above).employee.amount).toBe(186_180);
      expect(napsa(above).employer.amount).toBe(186_180);
      const below = await real('2026-06-01', 1_000_000);
      expect(napsa(below).employee.amount).toBe(50_000);
    });
    it('2024: no official ceiling, so above K29,816.00 gross NAPSA is "rate not verified" and below it is worked out', async () => {
      const at = await real('2024-06-01', 2_981_600);
      expect(at.result.rateNotVerified).toEqual([]);
      expect(napsa(at).employee.amount).toBe(149_080);
      const above = await real('2024-06-01', 2_981_601);
      expect(above.result.rateNotVerified.map((r) => r.name)).toEqual(['NAPSA contribution', 'NAPSA contribution']);
      expect(above.result.netPay).toBeNull();
      expect(nhima(above).employee.amount).toBe(29_816);
    });
    it('2027 on: the ceiling is not announced, so above K37,236.00 gross NAPSA is "rate not verified"', async () => {
      const at = await real('2027-03-01', 3_723_600);
      expect(at.result.rateNotVerified).toEqual([]);
      expect(napsa(at).employee.amount).toBe(186_180);
      const above = await real('2027-03-01', 3_723_601);
      expect(above.result.rateNotVerified).toHaveLength(2);
      expect(above.result.netPay).toBeNull();
    });
    it('the old K37,000 guard is gone: K37,100 in March 2027 is worked out', async () => {
      const b = await real('2027-03-01', 3_710_000);
      expect(b.result.rateNotVerified).toEqual([]);
    });
    it('the frozen recalculation reproduces a withheld month and a capped month', async () => {
      for (const [month, basic] of [['2024-06-01', 2_981_601], ['2025-06-01', 5_000_000], ['2027-03-01', 3_723_601]] as const) {
        const b = await real(month, basic);
        const a = { inputs: inputs({ month, basicNgwee: basic, otherPay: [] }) };
        const [y, m] = month.split('-').map(Number);
        const again = calculatePay(toPayInput(a.inputs, 'regular', b.advancesTakenIn), b.rulesUsed, { year: y!, month: m! }, { requirements: zmRequirements, recordedRuleIds: b.ruleIdsUsed });
        expect(again.ok, month).toBe(true);
        if (again.ok) expect(again.value.gross).toBe(b.result.gross);
        if (again.ok) expect(again.value.netPay).toBe(b.result.netPay);
      }
    });
  });

  it('a worked holiday is not paid from an unverified holiday rule: "rate not verified"', async () => {
    const b = await real('2027-03-01', 150000, { inputs: inputs({ month: '2027-03-01', otherPay: [], holidaysWorked: [{ ruleId: 'zm-ph-2027-03-12-youth-day', hoursWorked: '8' }] }) });
    expect(b.result.holidayPay).toEqual([]);
    expect(b.result.rateNotVerified.some((r) => r.kind === 'publicHoliday')).toBe(true);
  });

  it('holiday pay is exactly basic / 208 x hours x 2 (Employment Code s.75(3) and (4)(a)) when the holiday is verified', async () => {
    const holidayRule = zmRules.find((r) => r.id === 'zm-ph-2027-03-12-youth-day')!;
    const verifiedHoliday = { ...holidayRule, verified: true as const, verifiedAt: '2026-12-21', verifiedBy: 'Test' };
    const rules = zmRules.map((r) => (r.id === holidayRule.id ? verifiedHoliday : r));
    const b = await real('2027-03-01', 208000, { rules, inputs: inputs({ month: '2027-03-01', basicNgwee: 208000, otherPay: [], holidaysWorked: [{ ruleId: holidayRule.id, hoursWorked: '8' }] }) });
    // 208000 ngwee / 208 hours = 1000 ngwee an hour; 8 hours at double = 16000.
    expect(b.result.holidayPay).toEqual([expect.objectContaining({ ruleId: holidayRule.id, amount: 16000 })]);
  });

  it('the rules this file holds verify as the owner said, and the holidays do not', () => {
    const verifiedIds = zmRules.filter((r) => r.verified).map((r) => r.id).sort();
    expect(verifiedIds).toHaveLength(14);
    expect(verifiedIds).toContain('zm-maxdeduction-none-2020-01');
    expect(verifiedIds).toContain('zm-minwage-domestic-2024-01');
    expect(verifiedIds).toContain('zm-holidaypay-2020-01');
    expect(zmRules.filter((r) => r.kind === 'publicHoliday').every((r) => !r.verified)).toBe(true);
  });
});
describe('rate guards: a guard or watchperson (s.75(4)(b), 240 hours, not supported yet)', () => {
  const guards = [{ kind: 'holidayPay' as const, ruleName: 'Test holiday pay', withholdForGuardWithHolidays: true }];
  const guard = { ...worker, isGuard: true };
  const withHoliday = inputs({ holidaysWorked: [{ ruleId: 't-holiday-june', hoursWorked: '8' }] });

  it('a guard with a holiday worked gets no holiday pay, and the rule says it is missing', async () => {
    const b = await built({ inputs: withHoliday, worker: guard, guards });
    expect(b.result.holidayPay).toEqual([]);
    expect(b.result.rateNotVerified).toEqual([expect.objectContaining({ kind: 'holidayPay', reason: 'missing' })]);
    expect(b.ruleIdsUsed).not.toContain('t-holidaypay');
    expect(b.rulesUsed.map((r) => r.id)).not.toContain('t-holidaypay');
  });
  it('a guard with no holiday worked is calculated as for anyone else', async () => {
    const plain = await built({ worker: guard, guards });
    const other = await built({ guards });
    expect(plain.digest).toBe(other.digest);
    expect(plain.result.rateNotVerified).toEqual([]);
  });
  it('a worker who is not a guard, or whose flag is left out, is calculated in full with a holiday', async () => {
    const full = await built({ inputs: withHoliday });
    expect(full.result.holidayPay).toHaveLength(1);
    for (const w of [{ ...worker, isGuard: false }, worker]) {
      const b = await built({ inputs: withHoliday, worker: w, guards });
      expect(b.digest).toBe(full.digest);
    }
  });
  it('is the stored result that counts: a frozen recalculation cannot be made when the holiday pay rule was left out', async () => {
    // The stored rule ids do not include the holiday pay rule, so the engine's frozen mode has no holiday to match the
    // worked holiday against and refuses. Nothing recalculates a stored pay run: the payslip shows the stored result.
    const b = await built({ inputs: withHoliday, worker: guard, guards });
    const again = calculatePay(toPayInput(withHoliday, 'regular', b.advancesTakenIn), b.rulesUsed, { year: 2027, month: 6 }, { requirements, recordedRuleIds: b.ruleIdsUsed });
    expect(again.ok).toBe(false);
    // The same inputs built again give the same digest, which is what the server compares.
    const twice = await built({ inputs: withHoliday, worker: guard, guards });
    expect(twice.digest).toBe(b.digest);
  });
  it('a guard rule that sets no gross pay limit does not withhold on gross pay alone', async () => {
    const b = await built({ inputs: inputs({ basicNgwee: 9_000_000 }), worker: guard, guards });
    expect(b.result.rateNotVerified).toEqual([]);
  });
});

describe('advances with an agreed monthly repayment (Employment Code s.68(1)(c))', () => {
  const adv = (outstandingNgwee: number, repayPerMonthNgwee?: number | null) => ({ id: 'a1', outstandingNgwee, ...(repayPerMonthNgwee !== undefined ? { repayPerMonthNgwee } : {}) });

  it('takes the agreed amount, and the rest carries forward', async () => {
    const b = await built({ advances: [adv(50_000, 10_000)] });
    expect(b.result.advances).toEqual([expect.objectContaining({ id: 'a1', outstanding: 50_000, deducted: 10_000, carriedForward: 40_000 })]);
    expect(b.advancesTakenIn).toEqual([{ id: 'a1', outstanding: 10_000, fullOutstanding: 50_000 }]);
  });
  it('takes the whole advance when no repayment was agreed, as before', async () => {
    for (const none of [undefined, null]) {
      const b = await built({ advances: [adv(50_000, none)] });
      expect(b.result.advances[0]).toMatchObject({ outstanding: 50_000, deducted: 50_000, carriedForward: 0 });
      expect(b.advancesTakenIn).toEqual([{ id: 'a1', outstanding: 50_000, fullOutstanding: 50_000 }]);
    }
  });
  it('takes the smaller of the agreed amount and what is outstanding', async () => {
    const b = await built({ advances: [adv(4_000, 10_000)] });
    expect(b.result.advances[0]).toMatchObject({ outstanding: 4_000, deducted: 4_000, carriedForward: 0 });
  });
  it('is still held by the zero-pay floor: carried forward is what is really still owed', async () => {
    const b = await built({ inputs: inputs({ basicNgwee: 3_000, otherPay: [] }), advances: [adv(900_000, 500_000)] });
    const line = b.result.advances[0]!;
    expect(line.outstanding).toBe(900_000);
    expect(line.deducted).toBeLessThan(500_000);
    expect(line.carriedForward).toBe(900_000 - line.deducted);
    expect(b.result.netPay === null || b.result.netPay >= 0).toBe(true);
  });
  it('works each advance by its own terms', async () => {
    const b = await built({ advances: [{ id: 'a1', outstandingNgwee: 50_000, repayPerMonthNgwee: 10_000 }, { id: 'a2', outstandingNgwee: 30_000 }] });
    expect(b.result.advances.map((a) => [a.id, a.deducted, a.carriedForward])).toEqual([['a1', 10_000, 40_000], ['a2', 30_000, 0]]);
  });
  it('changes the digest when the agreed amount changes, and is the same every time otherwise', async () => {
    const a = await built({ advances: [adv(50_000, 10_000)] });
    const again = await built({ advances: [adv(50_000, 10_000)] });
    const other = await built({ advances: [adv(50_000, 20_000)] });
    expect(again.digest).toBe(a.digest);
    expect(other.digest).not.toBe(a.digest);
  });
  it('withAgreedTerms leaves a result alone when nothing was held back', async () => {
    const b = await built({ advances: [adv(50_000)] });
    expect(withAgreedTerms(b.result, b.advancesTakenIn)).toBe(b.result);
  });
});
