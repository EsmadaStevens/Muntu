import { describe, expect, it } from 'vitest';
import { parseDecimal } from './decimal';

describe('parseDecimal', () => {
  it.each([
    ['0', 0n, 1n],
    ['2', 2n, 1n],
    ['0.05', 5n, 100n],
    ['0.5', 5n, 10n],
    ['1', 1n, 1n],
    ['1.5', 15n, 10n],
    ['0.000001', 1n, 1_000_000n],
    ['0.123456', 123456n, 1_000_000n],
    ['12.50', 1250n, 100n],
    ['007', 7n, 1n],
  ])('reads %s exactly', (text, units, scale) => {
    expect(parseDecimal(text)).toEqual({ units, scale });
  });

  it.each([
    ['empty', ''],
    ['spaces', ' 1 '],
    ['exponent', '1e-3'],
    ['plus sign', '+1'],
    ['minus sign', '-1'],
    ['no integer part', '.5'],
    ['no fraction digits', '1.'],
    ['seven places', '0.1234567'],
    ['comma', '0,05'],
    ['two dots', '1.2.3'],
    ['letters', 'abc'],
    ['infinity', 'Infinity'],
    ['nan', 'NaN'],
  ])('rejects %s', (_label, text) => {
    expect(parseDecimal(text)).toBeNull();
  });

  it('rejects a value that is not a string', () => {
    expect(parseDecimal(0.05 as unknown as string)).toBeNull();
    expect(parseDecimal(undefined as unknown as string)).toBeNull();
  });

  it('keeps the value exact where a binary float would not', () => {
    // 0.1 + 0.2 is 0.30000000000000004 as a float. As exact decimals it is exactly 0.3.
    const a = parseDecimal('0.1')!;
    const b = parseDecimal('0.2')!;
    expect(a.units * b.scale + b.units * a.scale).toBe(3n * a.scale * b.scale / 10n);
  });
});
