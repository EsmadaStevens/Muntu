import { describe, expect, it } from 'vitest';
import { calculatePay, checkMinimumWage, ngwee, roundHalfUp } from '@muntu/engine';

// The app imports the engine only through its public entry point (R6.2). These tests show it loads in
// the app's test environment, and that with no rules the engine says "rate not verified", never a pass.

describe('the engine in the app', () => {
  it('loads from the public entry point', () => {
    expect(typeof calculatePay).toBe('function');
    expect(typeof checkMinimumWage).toBe('function');
    expect(roundHalfUp(5n, 2n)).toBe(3n);
  });

  it('with no minimum-wage rule, the check is "rate not verified" and never a pass', () => {
    const r = checkMinimumWage(
      { components: { basic: ngwee(100_000_000) } },
      [],
      { year: 2027, month: 1 },
      { employerType: 'household', workerType: 'regular' },
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.status).toBe('rateNotVerified');
      expect(r.value).toMatchObject({ reason: 'missing' });
    }
  });

  it('works through the app alias for money: whole ngwee only', () => {
    expect(ngwee(130000)).toBe(130000);
    expect(() => ngwee(1300.5)).toThrow(RangeError);
  });
});
