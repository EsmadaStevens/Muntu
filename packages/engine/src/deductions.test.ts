import { describe, expect, it } from 'vitest';
import { allocateDeductions, netAfterStatutory, type CapStatus, type DeductionsInput } from './deductions';
import { fixtureRules } from './fixtures/fixtureRules';
import { ngwee } from './money';
import type { StatutoryRule } from './types';

// The fixture cap is 40% of gross.
const capRule = fixtureRules.find((r) => r.id === 'fx-cap-2027')!;
const applied = (over: Partial<StatutoryRule> = {}): CapStatus => ({
  kind: 'applied',
  rule: { ...capRule, ...over } as StatutoryRule,
});

function input(over: {
  basic?: number;
  gross?: number;
  net?: number | null;
  cap?: CapStatus;
  others?: [string, number][];
  advances?: [string, number][];
}): DeductionsInput {
  const gross = over.gross ?? 100000;
  return {
    basic: ngwee(over.basic ?? gross),
    gross: ngwee(gross),
    netAfterStatutory: over.net === null ? null : ngwee(over.net ?? 90000),
    cap: over.cap ?? applied(),
    otherDeductions: (over.others ?? []).map(([label, amount]) => ({ label, amount: ngwee(amount) })),
    advances: (over.advances ?? []).map(([id, outstanding]) => ({ id, outstanding: ngwee(outstanding) })),
  };
}

function run(over: Parameters<typeof input>[0]) {
  const r = allocateDeductions(input(over));
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

/** deducted + excess = requested, and deducted + carried forward = outstanding, for every item. */
function expectConserved(v: ReturnType<typeof run>) {
  for (const o of v.otherDeductions) expect(o.deducted + o.excess).toBe(o.requested);
  for (const a of v.advances) expect(a.deducted + a.carriedForward).toBe(a.outstanding);
}

describe('order and the cap (gross K1,000.00, net after statutory K900.00, cap 40% = 40000)', () => {
  // Other deduction first: Loan 15000 -> cap left 25000.
  // Advance A 20000 -> deducted in full, cap left 5000.
  // Advance B 20000 -> only 5000 fits, 15000 carried forward.
  const v = run({ others: [['Loan', 15000]], advances: [['A', 20000], ['B', 20000]] });

  it('takes other deductions before advances, and advances in the order given', () => {
    expect(v.otherDeductions).toEqual([{ label: 'Loan', requested: 15000, deducted: 15000, excess: 0 }]);
    expect(v.advances).toEqual([
      { id: 'A', outstanding: 20000, deducted: 20000, carriedForward: 0 },
      { id: 'B', outstanding: 20000, deducted: 5000, carriedForward: 15000 },
    ]);
  });

  it('records the cap and the rule that gave it', () => {
    expect(v.deductionCap).toEqual({ ruleId: 'fx-cap-2027', amount: 40000 });
  });

  it('sets no flag: the cap limited advance B, but the other deductions were within it', () => {
    expect(v.flags).toEqual({ deductionCapExceeded: false, netPayFloorReached: false, deductionLimitNotVerified: false });
  });

  it('conserves every amount', () => expectConserved(v));
});

describe('how the cap is worked out', () => {
  it('rate x gross: 40% of 100000 = 40000', () => {
    expect(run({}).deductionCap?.amount).toBe(40000);
  });

  it('rate x basic when the rule says basic: 40% of 80000 = 32000', () => {
    expect(run({ gross: 100000, basic: 80000, cap: applied({ calculationBasis: 'basic' }) }).deductionCap?.amount).toBe(32000);
  });

  it('is limited by the fixed amount when both are given: min(40000, 30000) = 30000', () => {
    expect(run({ cap: applied({ fixedAmount: ngwee(30000) }) }).deductionCap?.amount).toBe(30000);
  });

  it('keeps the rate figure when it is below the fixed amount: min(40000, 90000) = 40000', () => {
    expect(run({ cap: applied({ fixedAmount: ngwee(90000) }) }).deductionCap?.amount).toBe(40000);
  });

  it('uses the fixed amount alone when there is no rate: 12000', () => {
    const cap = applied({ rate: undefined, calculationBasis: undefined, fixedAmount: ngwee(12000) });
    expect(run({ cap }).deductionCap?.amount).toBe(12000);
  });

  it('rounds the rate figure once, half up: 50% of 3 = 1.5 -> 2', () => {
    expect(run({ gross: 3, net: 3, cap: applied({ rate: '0.50' }) }).deductionCap?.amount).toBe(2);
  });

  it('rounds down below half: 40% of 100001 = 40000.4 -> 40000', () => {
    expect(run({ gross: 100001, net: 90000 }).deductionCap?.amount).toBe(40000);
  });

  it('a cap of zero lets nothing through', () => {
    const v = run({ cap: applied({ rate: '0' }), advances: [['A', 5000]] });
    expect(v.advances[0]).toMatchObject({ deducted: 0, carriedForward: 5000 });
  });
});

describe('other deductions that alone exceed the cap (D8)', () => {
  // Cap 40000. X 30000 fits. Y 20000: only 10000 fits, 10000 comes back as excess. The advance gets nothing.
  const v = run({ others: [['X', 30000], ['Y', 20000]], advances: [['A', 7000]] });

  it('deducts up to the cap, returns the excess, and does not reject', () => {
    expect(v.otherDeductions).toEqual([
      { label: 'X', requested: 30000, deducted: 30000, excess: 0 },
      { label: 'Y', requested: 20000, deducted: 10000, excess: 10000 },
    ]);
  });

  it('sets deductionCapExceeded and deducts no advance', () => {
    expect(v.flags.deductionCapExceeded).toBe(true);
    expect(v.flags.netPayFloorReached).toBe(false);
    expect(v.advances).toEqual([{ id: 'A', outstanding: 7000, deducted: 0, carriedForward: 7000 }]);
  });

  it('conserves every amount', () => expectConserved(v));

  it('does not set the flag when other deductions exactly equal the cap', () => {
    const exact = run({ others: [['X', 40000]] });
    expect(exact.flags.deductionCapExceeded).toBe(false);
    expect(exact.otherDeductions[0]).toMatchObject({ deducted: 40000, excess: 0 });
  });

  it('sets the flag when other deductions are one ngwee over the cap', () => {
    const over = run({ others: [['X', 40001]] });
    expect(over.flags.deductionCapExceeded).toBe(true);
    expect(over.otherDeductions[0]).toMatchObject({ deducted: 40000, excess: 1 });
  });
});

describe('an advance larger than the room', () => {
  it('deducts what the cap allows and carries the rest forward', () => {
    const v = run({ advances: [['A', 100000]] });
    expect(v.advances).toEqual([{ id: 'A', outstanding: 100000, deducted: 40000, carriedForward: 60000 }]);
    expect(v.flags.netPayFloorReached).toBe(false);
  });

  it('takes the whole advance when the room is larger than it', () => {
    const v = run({ advances: [['A', 1000]] });
    expect(v.advances[0]).toEqual({ id: 'A', outstanding: 1000, deducted: 1000, carriedForward: 0 });
  });
});

describe('the net-pay floor', () => {
  // Net after statutory is only 10000 and the cap is 40000. An advance of 25000 can only have 10000.
  it('limits deductions to net pay and sets netPayFloorReached', () => {
    const v = run({ net: 10000, advances: [['A', 25000]] });
    expect(v.advances[0]).toEqual({ id: 'A', outstanding: 25000, deducted: 10000, carriedForward: 15000 });
    expect(v.flags).toEqual({ deductionCapExceeded: false, netPayFloorReached: true, deductionLimitNotVerified: false });
    expectConserved(v);
  });

  it('applies to other deductions too, and then nothing is left for advances', () => {
    const v = run({ net: 5000, others: [['Loan', 8000]], advances: [['A', 1000]] });
    expect(v.otherDeductions[0]).toEqual({ label: 'Loan', requested: 8000, deducted: 5000, excess: 3000 });
    expect(v.advances[0]).toMatchObject({ deducted: 0, carriedForward: 1000 });
    expect(v.flags.netPayFloorReached).toBe(true);
    expect(v.flags.deductionCapExceeded).toBe(false);
  });

  it('with no room at all (net pay of zero), deducts nothing and carries everything', () => {
    const v = run({ net: 0, others: [['Loan', 100]], advances: [['A', 100]] });
    expect(v.otherDeductions[0]).toMatchObject({ deducted: 0, excess: 100 });
    expect(v.advances[0]).toMatchObject({ deducted: 0, carriedForward: 100 });
    expect(v.flags.netPayFloorReached).toBe(true);
  });

  it('counts a tie between the cap and the floor as the cap', () => {
    const v = run({ net: 40000, advances: [['A', 50000]] });
    expect(v.advances[0]).toMatchObject({ deducted: 40000, carriedForward: 10000 });
    expect(v.flags.netPayFloorReached).toBe(false);
  });

  it('never takes net pay below zero, however much is asked', () => {
    const v = run({ net: 777, others: [['L', 500]], advances: [['A', 10_000_000]] });
    const taken = v.otherDeductions.reduce((s, o) => s + o.deducted, 0) + v.advances.reduce((s, a) => s + a.deducted, 0);
    expect(taken).toBeLessThanOrEqual(777);
    expect(taken).toBe(777);
  });
});

describe('no verified cap, and none required (the v1 default)', () => {
  const none: CapStatus = { kind: 'none' };

  it('limits advances only by the net-pay floor, and says the limit is not verified', () => {
    const v = run({ cap: none, advances: [['A', 100000]] });
    expect(v.deductionCap).toBeNull();
    expect(v.advances[0]).toEqual({ id: 'A', outstanding: 100000, deducted: 90000, carriedForward: 10000 });
    expect(v.flags).toEqual({ deductionCapExceeded: false, netPayFloorReached: true, deductionLimitNotVerified: true });
  });

  it('deducts an advance in full when the floor allows it', () => {
    const v = run({ cap: none, advances: [['A', 50000]] });
    expect(v.advances[0]).toMatchObject({ deducted: 50000, carriedForward: 0 });
    expect(v.flags).toEqual({ deductionCapExceeded: false, netPayFloorReached: false, deductionLimitNotVerified: true });
  });

  it('has no deductionCapExceeded even for large other deductions', () => {
    const v = run({ cap: none, others: [['X', 80000]] });
    expect(v.otherDeductions[0]).toMatchObject({ deducted: 80000, excess: 0 });
    expect(v.flags.deductionCapExceeded).toBe(false);
  });
});

describe('a required cap that is missing or unverified (R9.11)', () => {
  const v = run({ cap: { kind: 'unknown' }, others: [['Loan', 5000]], advances: [['A', 7000], ['B', 3000]] });

  it('deducts nothing, returns other deductions in full and carries every advance forward in full', () => {
    expect(v.otherDeductions).toEqual([{ label: 'Loan', requested: 5000, deducted: 0, excess: 5000 }]);
    expect(v.advances).toEqual([
      { id: 'A', outstanding: 7000, deducted: 0, carriedForward: 7000 },
      { id: 'B', outstanding: 3000, deducted: 0, carriedForward: 3000 },
    ]);
  });

  it('says the limit is not verified and has no cap figure', () => {
    expect(v.deductionCap).toBeNull();
    expect(v.flags).toEqual({ deductionCapExceeded: false, netPayFloorReached: false, deductionLimitNotVerified: true });
  });
});

describe('net pay after statutory items is unknown', () => {
  it('deducts nothing and carries everything forward', () => {
    const v = run({ net: null, others: [['Loan', 5000]], advances: [['A', 7000]] });
    expect(v.otherDeductions[0]).toMatchObject({ deducted: 0, excess: 5000 });
    expect(v.advances[0]).toMatchObject({ deducted: 0, carriedForward: 7000 });
    expect(v.flags.netPayFloorReached).toBe(false);
    expectConserved(v);
  });
});

describe('zero amounts and empty lists', () => {
  it('handles no deductions and no advances', () => {
    const v = run({});
    expect(v.otherDeductions).toEqual([]);
    expect(v.advances).toEqual([]);
    expect(v.flags).toEqual({ deductionCapExceeded: false, netPayFloorReached: false, deductionLimitNotVerified: false });
  });

  it('handles an advance and a deduction of zero', () => {
    const v = run({ others: [['L', 0]], advances: [['A', 0]] });
    expect(v.otherDeductions[0]).toMatchObject({ deducted: 0, excess: 0 });
    expect(v.advances[0]).toMatchObject({ deducted: 0, carriedForward: 0 });
    expect(v.flags.netPayFloorReached).toBe(false);
  });

  it('keeps the order of the input', () => {
    const v = run({ advances: [['z', 1], ['a', 2], ['m', 3]] });
    expect(v.advances.map((a) => a.id)).toEqual(['z', 'a', 'm']);
  });
});

describe('netAfterStatutory (R9.13)', () => {
  it('is gross minus the employee statutory items', () => {
    expect(netAfterStatutory(ngwee(100000), ngwee(7000))).toEqual({ ok: true, value: 93000 });
  });

  it('is null when the statutory total is unknown', () => {
    expect(netAfterStatutory(ngwee(100000), null)).toEqual({ ok: true, value: null });
  });

  it('is zero when the statutory items equal gross pay', () => {
    expect(netAfterStatutory(ngwee(5000), ngwee(5000))).toEqual({ ok: true, value: 0 });
  });

  it('is an error when the statutory items exceed gross pay, and names the amounts', () => {
    const r = netAfterStatutory(ngwee(1000), ngwee(1001));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors[0]?.code).toBe('statutoryExceedsGross');
      expect(r.errors[0]?.message).toContain('1001');
      expect(r.errors[0]?.message).toContain('1000');
    }
  });
});

describe('results are plain data', () => {
  it('survive a JSON round trip', () => {
    const v = run({ others: [['X', 30000]], advances: [['A', 20000]] });
    expect(JSON.parse(JSON.stringify(v))).toEqual(v);
  });
});
