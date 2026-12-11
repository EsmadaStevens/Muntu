import { describe, expect, it } from 'vitest';
import { roundHalfUp } from './rounding';

describe('roundHalfUp', () => {
  it('returns whole numbers unchanged', () => {
    expect(roundHalfUp(10n, 1n)).toBe(10n);
    expect(roundHalfUp(0n, 7n)).toBe(0n);
    expect(roundHalfUp(500000n, 100n)).toBe(5000n);
  });

  it('rounds halves up', () => {
    expect(roundHalfUp(1n, 2n)).toBe(1n); // 0.5 -> 1
    expect(roundHalfUp(3n, 2n)).toBe(2n); // 1.5 -> 2
    expect(roundHalfUp(5n, 2n)).toBe(3n); // 2.5 -> 3 (not 2: this is half up, not half even)
    expect(roundHalfUp(25n, 10n)).toBe(3n); // 2.5 -> 3
    expect(roundHalfUp(150n, 100n)).toBe(2n); // 1.50 -> 2
  });

  it('rounds below half down and above half up', () => {
    expect(roundHalfUp(1n, 3n)).toBe(0n); // 0.333
    expect(roundHalfUp(2n, 3n)).toBe(1n); // 0.667
    expect(roundHalfUp(499n, 1000n)).toBe(0n); // 0.499
    expect(roundHalfUp(501n, 1000n)).toBe(1n); // 0.501
    expect(roundHalfUp(149n, 100n)).toBe(1n); // 1.49
    expect(roundHalfUp(151n, 100n)).toBe(2n); // 1.51
  });

  it('works for values beyond 2^53 without losing a digit', () => {
    const big = 2n ** 80n;
    expect(roundHalfUp(big, 1n)).toBe(big);
    expect(roundHalfUp(2n * big + 1n, 2n)).toBe(big + 1n); // exactly half, rounds up
    expect(roundHalfUp(2n * big - 1n, 2n)).toBe(big); // just below half
  });

  it('throws a clear error for a programming mistake', () => {
    expect(() => roundHalfUp(1n, 0n)).toThrow(RangeError);
    expect(() => roundHalfUp(1n, -1n)).toThrow(/denominator/);
    expect(() => roundHalfUp(-1n, 2n)).toThrow(/numerator/);
  });
});
