import { describe, expect, it } from 'vitest';
import { engineError, fail, ok, type Result } from './errors';

describe('Result helpers', () => {
  it('ok wraps a value', () => {
    const r: Result<number> = ok(5);
    expect(r).toEqual({ ok: true, value: 5 });
  });

  it('fail wraps a list of errors and keeps every one', () => {
    const errors = [
      engineError('negativeMoney', 'input.basic', 'Basic pay is -5000. Pay cannot be negative.'),
      engineError('invalidMonth', 'month', 'Month 13 is not a month. Use 1 to 12.'),
    ];
    const r = fail(errors);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors).toHaveLength(2);
      expect(r.errors[0]).toEqual({
        code: 'negativeMoney',
        path: 'input.basic',
        message: 'Basic pay is -5000. Pay cannot be negative.',
      });
    }
  });

  it('a failed result has no value', () => {
    const r = fail([engineError('invalidDate', 'x', 'bad')]);
    expect('value' in r).toBe(false);
  });

  it('results are plain JSON', () => {
    const r = fail([engineError('invalidDate', 'x', 'bad')]);
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });
});
