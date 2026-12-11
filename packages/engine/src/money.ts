import { engineError, fail, ok, type EngineError, type Result } from './errors';
import type { Money } from './types';

// Money is a whole number of ngwee held as a safe-integer `number` so results stay plain JSON.
// All arithmetic on money is done with `bigint` and converted back here, so nothing is
// ever added, multiplied or divided as a floating-point number.

/** True for a whole number of ngwee: a safe integer that is zero or more. */
export function isMoney(value: unknown): value is Money {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/**
 * Make a `Money` from a number you already know is valid, for example in tests and fixtures.
 * Throws a `RangeError` for anything else: that is a programming mistake, not bad user data.
 * Check user data with `moneyError` instead.
 */
export function ngwee(value: number): Money {
  if (!isMoney(value)) {
    throw new RangeError(`ngwee: ${String(value)} is not a whole number of ngwee (zero or more).`);
  }
  return value;
}

/**
 * Check one money value from outside the engine. Returns `null` when it is fine, or an error
 * that names the field (`label`) and the value, in plain English.
 */
export function moneyError(value: unknown, path: string, label: string): EngineError | null {
  if (typeof value !== 'number' || Number.isNaN(value) || !Number.isFinite(value)) {
    return engineError(
      'notWholeNumber',
      path,
      `${label} is ${describe(value)}. It must be a whole number of ngwee.`,
    );
  }
  if (!Number.isInteger(value)) {
    return engineError(
      'notWholeNumber',
      path,
      `${label} is ${value}. It must be a whole number of ngwee, with no fraction.`,
    );
  }
  if (!Number.isSafeInteger(value)) {
    return engineError('unsafeInteger', path, `${label} is ${value}. That is too large to use safely.`);
  }
  if (value < 0) {
    return engineError('negativeMoney', path, `${label} is ${value}. It cannot be negative.`);
  }
  return null;
}

/** Widen a `Money` to `bigint` for exact arithmetic. */
export function big(value: Money): bigint {
  return BigInt(value);
}

/**
 * Turn an exact `bigint` result back into `Money`. Fails with `moneyOverflow` when it is too
 * large to hold exactly, and with `negativeMoney` for a negative value, which the engine's own
 * arithmetic must never produce.
 */
export function toMoney(value: bigint, path: string): Result<Money> {
  if (value < 0n) {
    return fail([engineError('negativeMoney', path, `The result at ${path} came to ${value}. Money cannot be negative.`)]);
  }
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    return fail([engineError('moneyOverflow', path, `The result at ${path} is too large to hold exactly.`)]);
  }
  return ok(Number(value) as Money);
}

/** Add money values exactly. Fails with `moneyOverflow` if the total is too large. */
export function sumMoney(values: readonly Money[], path: string): Result<Money> {
  let total = 0n;
  for (const v of values) total += BigInt(v);
  return toMoney(total, path);
}

function describe(value: unknown): string {
  if (typeof value === 'number') return String(value);
  if (value === null) return 'missing';
  if (value === undefined) return 'missing';
  return `a ${typeof value}`;
}
