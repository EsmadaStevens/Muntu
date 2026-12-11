import type { Decimal } from './types';

/** An exact decimal as `units ÷ scale`. For example "0.05" is `{ units: 5n, scale: 100n }`. */
export interface ExactDecimal {
  units: bigint;
  scale: bigint;
}

/** Most decimal places a rate, multiplier or hours value may have. */
export const MAX_DECIMAL_PLACES = 6;

const DECIMAL_PATTERN = /^\d+(\.\d{1,6})?$/;

/**
 * Read a decimal string such as "0.05" or "2" exactly, with no floating-point step.
 * Returns `null` for anything else: exponents, signs, a missing integer part,
 * more than 6 decimal places, spaces or an empty string.
 */
export function parseDecimal(text: Decimal): ExactDecimal | null {
  if (typeof text !== 'string' || !DECIMAL_PATTERN.test(text)) return null;
  const dot = text.indexOf('.');
  if (dot === -1) return { units: BigInt(text), scale: 1n };
  const places = text.length - dot - 1;
  return { units: BigInt(text.slice(0, dot) + text.slice(dot + 1)), scale: 10n ** BigInt(places) };
}
