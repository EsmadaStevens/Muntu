import { describe, expect, it } from 'vitest';
import { validateCalcOptions, validateMonth, validatePayBreakdown, validatePayChanges, validatePayInput, validateScope } from './input';

const good = {
  employerType: 'household',
  workerType: 'regular',
  basic: 100000,
  otherPay: [{ name: 'transport', amount: 30000 }],
  holidaysWorked: [{ ruleId: 'fx-holiday-a-2027', hoursWorked: '8' }],
  otherDeductions: [{ label: 'Agreed loan repayment', amount: 5000 }],
  advances: [{ id: 'adv-1', outstanding: 20000 }],
};

function errorsOf(r: { ok: boolean; errors?: { code: string; path: string; message: string }[] }) {
  return r.ok ? [] : r.errors!;
}

describe('validatePayInput: accepts good input', () => {
  it('accepts a full input, and the same object comes back', () => {
    const r = validatePayInput(good);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe(good);
  });

  it('accepts a minimal input and zero amounts', () => {
    expect(validatePayInput({ employerType: 'business', workerType: 'shortTerm', basic: 0 }).ok).toBe(true);
    expect(validatePayInput({ ...good, advances: [{ id: 'a', outstanding: 0 }], otherDeductions: [{ label: 'x', amount: 0 }] }).ok).toBe(true);
  });

  it('does not change the input', () => {
    const copy = JSON.parse(JSON.stringify(good));
    validatePayInput(good);
    expect(good).toEqual(copy);
  });
});

describe('validatePayInput: money', () => {
  it('rejects negative basic pay and names the value', () => {
    const e = errorsOf(validatePayInput({ ...good, basic: -5000 }));
    expect(e).toEqual([
      { code: 'negativeMoney', path: 'input.basic', message: 'Basic pay is -5000. It cannot be negative.' },
    ]);
  });

  it('rejects negative other pay', () => {
    const e = errorsOf(validatePayInput({ ...good, otherPay: [{ name: 'transport', amount: -1 }] }));
    expect(e.map((x) => x.code)).toEqual(['negativeMoney']);
    expect(e[0]?.path).toBe('input.otherPay[0].amount');
  });

  it('rejects a negative advance balance', () => {
    const e = errorsOf(validatePayInput({ ...good, advances: [{ id: 'adv-1', outstanding: -100 }] }));
    expect(e.map((x) => x.code)).toEqual(['negativeMoney']);
    expect(e[0]?.message).toContain('adv-1');
  });

  it('rejects a negative other deduction', () => {
    const e = errorsOf(validatePayInput({ ...good, otherDeductions: [{ label: 'Loan', amount: -1 }] }));
    expect(e.map((x) => x.code)).toEqual(['negativeMoney']);
    expect(e[0]?.message).toContain('Loan');
  });

  it.each([
    ['a fraction of a ngwee', 100.5, 'notWholeNumber'],
    ['NaN', Number.NaN, 'notWholeNumber'],
    ['Infinity', Number.POSITIVE_INFINITY, 'notWholeNumber'],
    ['a string', '1000', 'notWholeNumber'],
    ['too large', Number.MAX_SAFE_INTEGER + 1, 'unsafeInteger'],
    ['missing', undefined, 'notWholeNumber'],
  ])('rejects basic pay that is %s', (_label, basic, code) => {
    expect(errorsOf(validatePayInput({ ...good, basic })).map((e) => e.code)).toEqual([code]);
  });
});

describe('validatePayInput: choices, lists and names', () => {
  it('rejects an unknown employer type or worker category', () => {
    expect(errorsOf(validatePayInput({ ...good, employerType: 'charity' })).map((e) => e.code)).toEqual(['invalidChoice']);
    expect(errorsOf(validatePayInput({ ...good, workerType: 'casual' })).map((e) => e.path)).toEqual(['input.workerType']);
  });

  it('rejects input that is not a record', () => {
    expect(validatePayInput(null).ok).toBe(false);
    expect(validatePayInput('pay').ok).toBe(false);
    expect(validatePayInput([]).ok).toBe(false);
  });

  it('rejects lists that are not lists', () => {
    for (const field of ['otherPay', 'holidaysWorked', 'otherDeductions', 'advances']) {
      expect(validatePayInput({ ...good, [field]: 'nope' }).ok, field).toBe(false);
    }
  });

  it('rejects empty ids, labels and names', () => {
    expect(errorsOf(validatePayInput({ ...good, advances: [{ id: '', outstanding: 1 }] })).map((e) => e.code)).toEqual(['emptyValue']);
    expect(errorsOf(validatePayInput({ ...good, otherDeductions: [{ label: ' ', amount: 1 }] })).map((e) => e.code)).toEqual(['emptyValue']);
    expect(errorsOf(validatePayInput({ ...good, otherPay: [{ name: '', amount: 1 }] })).map((e) => e.code)).toEqual(['emptyValue']);
    expect(errorsOf(validatePayInput({ ...good, holidaysWorked: [{ ruleId: '' }] })).map((e) => e.code)).toEqual(['emptyValue']);
  });

  it('rejects a duplicate advance id, a duplicate holiday and a duplicate pay name', () => {
    const dupAdvance = errorsOf(validatePayInput({ ...good, advances: [{ id: 'a', outstanding: 1 }, { id: 'a', outstanding: 2 }] }));
    expect(dupAdvance.map((e) => e.code)).toEqual(['duplicateValue']);
    expect(dupAdvance[0]?.path).toBe('input.advances[1].id');

    const dupHoliday = errorsOf(validatePayInput({ ...good, holidaysWorked: [{ ruleId: 'h' }, { ruleId: 'h' }] }));
    expect(dupHoliday.map((e) => e.code)).toEqual(['duplicateValue']);

    const dupPay = errorsOf(validatePayInput({ ...good, otherPay: [{ name: 't', amount: 1 }, { name: 't', amount: 2 }] }));
    expect(dupPay.map((e) => e.code)).toEqual(['duplicateValue']);
  });

  it('allows two other deductions with the same label', () => {
    const two = [{ label: 'Loan', amount: 1 }, { label: 'Loan', amount: 2 }];
    expect(validatePayInput({ ...good, otherDeductions: two }).ok).toBe(true);
  });
});

describe('validatePayInput: hours worked on a holiday', () => {
  it.each(['8', '7.5', '0.25', '24', '12.00'])('accepts %s', (hoursWorked) => {
    expect(validatePayInput({ ...good, holidaysWorked: [{ ruleId: 'h', hoursWorked }] }).ok).toBe(true);
  });

  it('accepts a holiday with no hours, so the rule default is used', () => {
    expect(validatePayInput({ ...good, holidaysWorked: [{ ruleId: 'h' }] }).ok).toBe(true);
  });

  it.each([
    ['more than 2 places', '7.123', 'invalidDecimal'],
    ['a number, not text', 8, 'invalidDecimal'],
    ['negative', '-1', 'invalidDecimal'],
    ['words', 'eight', 'invalidDecimal'],
    ['zero', '0', 'valueOutOfRange'],
    ['over a day', '24.5', 'valueOutOfRange'],
    ['far over a day', '100', 'valueOutOfRange'],
  ])('rejects hours that are %s', (_label, hoursWorked, code) => {
    const e = errorsOf(validatePayInput({ ...good, holidaysWorked: [{ ruleId: 'h', hoursWorked }] }));
    expect(e.map((x) => x.code)).toEqual([code]);
    expect(e[0]?.path).toBe('input.holidaysWorked[0].hoursWorked');
  });
});

describe('validatePayInput: reporting', () => {
  it('reports every problem in one call and returns no value', () => {
    const r = validatePayInput({
      employerType: 'x',
      workerType: 'regular',
      basic: -1,
      advances: [{ id: 'a', outstanding: -2 }],
      otherDeductions: [{ label: 'L', amount: 1.5 }],
    });
    expect(r.ok).toBe(false);
    expect('value' in r).toBe(false);
    expect(errorsOf(r).map((e) => e.code).sort()).toEqual(['invalidChoice', 'negativeMoney', 'negativeMoney', 'notWholeNumber']);
  });

  it('writes short plain-English sentences', () => {
    for (const e of errorsOf(validatePayInput({ ...good, basic: -5, advances: [{ id: 'a', outstanding: -2 }] }))) {
      expect(e.message.endsWith('.')).toBe(true);
      expect(e.message.length).toBeLessThan(120);
    }
  });
});

describe('validateMonth', () => {
  it('accepts real months', () => {
    expect(validateMonth({ year: 2027, month: 1 }).ok).toBe(true);
    expect(validateMonth({ year: 2027, month: 12 }).ok).toBe(true);
  });

  it.each([
    [{ year: 2027, month: 0 }],
    [{ year: 2027, month: 13 }],
    [{ year: 2027, month: 1.5 }],
    [{ year: 0, month: 1 }],
    [{ year: '2027', month: 1 }],
    [null],
    [undefined],
  ])('rejects %j', (m) => {
    const e = errorsOf(validateMonth(m));
    expect(e.map((x) => x.code)).toEqual(['invalidMonth']);
    expect(e[0]?.message).toContain('1 to 12');
  });

  it('uses the path it is given', () => {
    expect(errorsOf(validateMonth({ year: 2027, month: 13 }, 'fromMonth'))[0]?.path).toBe('fromMonth');
  });
});

describe('validateScope', () => {
  it('accepts a good scope and rejects a bad one', () => {
    expect(validateScope({ employerType: 'household', workerType: 'shortTerm' }).ok).toBe(true);
    expect(validateScope({ employerType: 'x', workerType: 'y' }).ok).toBe(false);
    expect(errorsOf(validateScope({ employerType: 'x', workerType: 'y' })).map((e) => e.code)).toEqual(['invalidChoice', 'invalidChoice']);
    expect(validateScope(undefined).ok).toBe(false);
  });
});

describe('validatePayBreakdown', () => {
  it('accepts named components, including an empty set and zero', () => {
    expect(validatePayBreakdown({ components: { basic: 150000, transport: 0 } }).ok).toBe(true);
    expect(validatePayBreakdown({ components: {} }).ok).toBe(true);
  });

  it('rejects negative, fractional and non-numeric components, naming them', () => {
    const e = errorsOf(validatePayBreakdown({ components: { basic: -1, transport: 2.5, housing: 'x' } }));
    expect(e.map((x) => x.code).sort()).toEqual(['negativeMoney', 'notWholeNumber', 'notWholeNumber']);
    expect(e.some((x) => x.message.includes('"basic"'))).toBe(true);
  });

  it('rejects something that is not a breakdown', () => {
    expect(validatePayBreakdown(null).ok).toBe(false);
    expect(validatePayBreakdown({ basic: 1 }).ok).toBe(false);
    expect(validatePayBreakdown({ components: [1] }).ok).toBe(false);
  });
});

describe('validatePayChanges', () => {
  const history = [
    { from: { year: 2023, month: 3 }, basic: 100000 },
    { from: { year: 2025, month: 1 }, basic: 120000, otherPay: [{ name: 'transport', amount: 10000 }] },
  ];

  it('accepts a good history, in any order', () => {
    expect(validatePayChanges(history).ok).toBe(true);
    expect(validatePayChanges([...history].reverse()).ok).toBe(true);
  });

  it('rejects an empty or missing history', () => {
    expect(errorsOf(validatePayChanges([])).map((e) => e.code)).toEqual(['historyInvalid']);
    expect(errorsOf(validatePayChanges(undefined)).map((e) => e.code)).toEqual(['historyInvalid']);
  });

  it('rejects two entries that start in the same month', () => {
    const e = errorsOf(validatePayChanges([history[0], { ...history[0], basic: 5 }]));
    expect(e.map((x) => x.code)).toEqual(['historyInvalid']);
    expect(e[0]?.message).toContain('2023-3');
  });

  it('rejects a bad month, negative pay and a fraction', () => {
    const e = errorsOf(
      validatePayChanges([
        { from: { year: 2023, month: 13 }, basic: 100 },
        { from: { year: 2024, month: 1 }, basic: -5 },
        { from: { year: 2025, month: 1 }, basic: 5.5 },
      ]),
    );
    expect(e.map((x) => x.code).sort()).toEqual(['invalidMonth', 'negativeMoney', 'notWholeNumber']);
  });

  it('rejects an entry that is not a record', () => {
    expect(errorsOf(validatePayChanges([5])).map((e) => e.code)).toEqual(['historyInvalid']);
  });
});

describe('validateCalcOptions', () => {
  const req = { kind: 'contribution', name: 'Fixture pension', party: 'employee', appliesTo: { employerTypes: ['household'], workerTypes: ['regular'] } };

  it('accepts a list of requirements, an empty list, and recorded rule ids', () => {
    expect(validateCalcOptions({ requirements: [req] }).ok).toBe(true);
    expect(validateCalcOptions({ requirements: [] }).ok).toBe(true);
    expect(validateCalcOptions({ requirements: [], recordedRuleIds: ['a', 'b'] }).ok).toBe(true);
  });

  it('rejects missing options or a missing requirements list', () => {
    expect(validateCalcOptions(undefined).ok).toBe(false);
    expect(validateCalcOptions({}).ok).toBe(false);
    expect(validateCalcOptions({ requirements: 'x' }).ok).toBe(false);
  });

  it('rejects a bad requirement, naming what is wrong', () => {
    const e = errorsOf(validateCalcOptions({ requirements: [{ ...req, kind: 'bonus', name: '', party: 'both', appliesTo: { employerTypes: [], workerTypes: ['regular'] } }] }));
    expect(e.map((x) => x.code).sort()).toEqual(['emptyValue', 'invalidChoice', 'invalidChoice', 'ruleFieldMissing']);
  });

  it('rejects recorded rule ids that are not a list of non-empty ids', () => {
    expect(validateCalcOptions({ requirements: [], recordedRuleIds: 'a' }).ok).toBe(false);
    expect(validateCalcOptions({ requirements: [], recordedRuleIds: ['a', ''] }).ok).toBe(false);
  });
});