import { describe, expect, it } from 'vitest';
import { big, isMoney, moneyError, ngwee, sumMoney, toMoney } from './money';

describe('isMoney', () => {
  it.each([0, 1, 130000, Number.MAX_SAFE_INTEGER])('accepts %s', (n) => {
    expect(isMoney(n)).toBe(true);
  });

  it.each([
    ['negative', -1],
    ['fraction', 1.5],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['above the safe range', Number.MAX_SAFE_INTEGER + 1],
    ['a string', '100'],
    ['null', null],
    ['undefined', undefined],
    ['a bigint', 100n],
  ])('rejects %s', (_label, value) => {
    expect(isMoney(value)).toBe(false);
  });
});

describe('ngwee', () => {
  it('returns a valid amount unchanged', () => {
    expect(ngwee(130000)).toBe(130000);
    expect(ngwee(0)).toBe(0);
  });

  it('throws for a programming mistake', () => {
    expect(() => ngwee(-1)).toThrow(RangeError);
    expect(() => ngwee(1300.5)).toThrow(/whole number of ngwee/);
    expect(() => ngwee(Number.NaN)).toThrow(RangeError);
  });
});

describe('moneyError', () => {
  it('returns null for a valid amount, including zero', () => {
    expect(moneyError(0, 'input.basic', 'Basic pay')).toBeNull();
    expect(moneyError(100000, 'input.basic', 'Basic pay')).toBeNull();
  });

  it('rejects a negative amount and names it', () => {
    const e = moneyError(-5000, 'input.basic', 'Basic pay');
    expect(e).toEqual({
      code: 'negativeMoney',
      path: 'input.basic',
      message: 'Basic pay is -5000. It cannot be negative.',
    });
  });

  it('rejects a fraction of a ngwee', () => {
    const e = moneyError(100.5, 'input.basic', 'Basic pay');
    expect(e?.code).toBe('notWholeNumber');
    expect(e?.message).toContain('100.5');
  });

  it('rejects NaN, Infinity and non-numbers', () => {
    expect(moneyError(Number.NaN, 'p', 'Pay')?.code).toBe('notWholeNumber');
    expect(moneyError(Number.POSITIVE_INFINITY, 'p', 'Pay')?.code).toBe('notWholeNumber');
    expect(moneyError('100', 'p', 'Pay')?.code).toBe('notWholeNumber');
    expect(moneyError(undefined, 'p', 'Pay')?.message).toContain('missing');
  });

  it('rejects a value beyond the safe integer range', () => {
    const e = moneyError(Number.MAX_SAFE_INTEGER + 1, 'p', 'Pay');
    expect(e?.code).toBe('unsafeInteger');
  });
});

describe('toMoney and sumMoney', () => {
  it('converts an exact bigint', () => {
    const r = toMoney(130000n, 'x');
    expect(r).toEqual({ ok: true, value: 130000 });
  });

  it('reports overflow and never returns a wrong number', () => {
    const r = toMoney(BigInt(Number.MAX_SAFE_INTEGER) + 1n, 'gross');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]?.code).toBe('moneyOverflow');
  });

  it('reports a negative result as an error', () => {
    const r = toMoney(-1n, 'net');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]?.code).toBe('negativeMoney');
  });

  it('accepts the largest safe value', () => {
    const r = toMoney(BigInt(Number.MAX_SAFE_INTEGER), 'x');
    expect(r.ok).toBe(true);
  });

  it('adds exactly', () => {
    // 0.1 + 0.2 style trouble cannot happen with whole ngwee
    expect(sumMoney([ngwee(10), ngwee(20)], 'x')).toEqual({ ok: true, value: 30 });
    expect(sumMoney([], 'x')).toEqual({ ok: true, value: 0 });
  });

  it('adds without losing a digit near the limit', () => {
    const half = ngwee(Math.floor(Number.MAX_SAFE_INTEGER / 2));
    const r = sumMoney([half, half, ngwee(1)], 'x');
    expect(r.ok).toBe(true);
    if (r.ok) expect(BigInt(r.value)).toBe(BigInt(half) * 2n + 1n);
  });

  it('fails when the sum is too large', () => {
    const r = sumMoney([ngwee(Number.MAX_SAFE_INTEGER), ngwee(1)], 'total');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]?.code).toBe('moneyOverflow');
  });

  it('big widens exactly', () => {
    expect(big(ngwee(123))).toBe(123n);
  });
});
