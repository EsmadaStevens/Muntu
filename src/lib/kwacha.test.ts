import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatKwacha, parseKwacha } from './kwacha';

const ok = (text: string) => {
  const r = parseKwacha(text);
  if (!r.ok) throw new Error(`"${text}" was rejected: ${r.reason}`);
  return r.ngwee;
};
const reason = (text: string) => {
  const r = parseKwacha(text);
  if (r.ok) throw new Error(`"${text}" was accepted as ${r.ngwee}`);
  return r.reason;
};

describe('parseKwacha accepts', () => {
  it.each([
    ['1300', 130000],
    ['1,300', 130000],
    ['1300.50', 130050],
    ['K1,300', 130000],
    [' 1300 ', 130000],
    ['0', 0],
    ['0.05', 5],
    ['1300.5', 130050],
    ['1300.05', 130005],
    ['1,234,567.89', 123456789],
    ['007', 700],
    ['K0', 0],
  ])('%s', (text, expected) => {
    expect(ok(text)).toBe(expected);
  });

  it('accepts the largest safe amount', () => {
    expect(ok('90,071,992,547,409.91')).toBe(Number.MAX_SAFE_INTEGER);
  });
});

describe('parseKwacha rejects, with a reason', () => {
  it.each([
    ['1300.555', 'tooManyDecimals'],
    ['1.2.3', 'tooManyDecimals'],
    ['1300.', 'tooManyDecimals'],
    ['.5', 'tooManyDecimals'],
    ['-5', 'negative'],
    ['K-5', 'negative'],
    ['5-', 'negative'],
    ['abc', 'letters'],
    ['12a', 'letters'],
    ['1 300', 'letters'],
    ['KK5', 'letters'],
    ['1,30,0', 'badCommas'],
    ['1,3000', 'badCommas'],
    [',100', 'badCommas'],
    ['1,300,', 'badCommas'],
    ['1300.5,0', 'badCommas'],
    ['', 'empty'],
    ['   ', 'empty'],
    ['K', 'empty'],
    ['90,071,992,547,409.92', 'tooLarge'],
    ['99999999999999999999999999999999999999', 'tooLarge'],
  ])('%s -> %s', (text, expected) => {
    expect(reason(text)).toBe(expected);
  });

  it('never throws, whatever the text', () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        expect(() => parseKwacha(text)).not.toThrow();
      }),
    );
  });
});

describe('formatKwacha', () => {
  it.each([
    [130000, 'K1,300.00'],
    [5, 'K0.05'],
    [0, 'K0.00'],
    [99, 'K0.99'],
    [100, 'K1.00'],
    [130050, 'K1,300.50'],
    [123456789, 'K1,234,567.89'],
    [Number.MAX_SAFE_INTEGER, 'K90,071,992,547,409.91'],
  ])('%d -> %s', (n, text) => {
    expect(formatKwacha(n)).toBe(text);
  });

  it('refuses a value that is not whole ngwee', () => {
    expect(() => formatKwacha(1.5)).toThrow(RangeError);
    expect(() => formatKwacha(-1)).toThrow(RangeError);
    expect(() => formatKwacha(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
    expect(() => formatKwacha(Number.NaN)).toThrow(RangeError);
  });
});

describe('round trip', () => {
  it('parseKwacha(formatKwacha(n)) returns n for every safe whole ngwee', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }), (n) => {
        expect(ok(formatKwacha(n))).toBe(n);
      }),
      { numRuns: 2000 },
    );
  });
});

describe('the source', () => {
  const source = readFileSync(join(__dirname, 'kwacha.ts'), 'utf8').replace(/\/\/.*$/gm, '');

  it('uses no parseFloat, parseInt, Intl or toLocale', () => {
    expect(source).not.toMatch(/parseFloat|parseInt|Intl|toLocale/);
  });
  it('uses Number() only on a bigint', () => {
    const calls = source.match(/Number\([^)]*\)/g) ?? [];
    for (const call of calls) expect(call).toBe('Number(ngweeBig)');
  });
  it('does no arithmetic division by 100', () => {
    expect(source).not.toMatch(/\/\s*100\b/);
  });
});

describe('the checks can fail', () => {
  it('rejects the bad forms above (a parser that accepted everything would fail these)', () => {
    expect(parseKwacha('abc').ok).toBe(false);
    expect(parseKwacha('1300').ok).toBe(true);
  });
});
