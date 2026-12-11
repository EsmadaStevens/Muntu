/**
 * The one rounding function in the engine.
 *
 * Rule: round `numerator ÷ denominator` to the nearest whole ngwee. A value exactly
 * halfway rounds up (away from zero). All money in the engine is zero or more, so
 * "up" and "away from zero" are the same thing.
 *
 * Every money figure that comes from a rate, a multiplier or a division is rounded
 * exactly once, with this function. Sums of rounded figures are exact and are not
 * rounded again.
 *
 * Both arguments are exact `bigint` values: no floating-point number is involved.
 * A negative numerator or a denominator of zero or less is a programming error and
 * throws a `RangeError`. It cannot come from user input, because inputs are checked first.
 */
export function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new RangeError('roundHalfUp: the denominator must be above zero.');
  if (numerator < 0n) throw new RangeError('roundHalfUp: the numerator must not be negative.');
  // bigint division floors for non-negative values, so adding half a unit first rounds halves up.
  return (2n * numerator + denominator) / (2n * denominator);
}
