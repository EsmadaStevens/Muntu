// Which pay change is in force in a month. Dates are compared as `YYYY-MM` text, so the day of the
// month never matters.

export type PayInForce<T> =
  | { kind: 'inForce'; change: T }
  | { kind: 'startsLater'; startsOn: string }
  | { kind: 'none' };

const monthKey = (date: string) => date.slice(0, 7);

/**
 * The latest pay change that starts on or before `month`. When every change starts later, says
 * when the earliest one starts. The list is not changed.
 */
export function payInForce<T extends { effectiveMonth: string }>(changes: readonly T[], month: string): PayInForce<T> {
  if (changes.length === 0) return { kind: 'none' };
  const target = monthKey(month);
  let best: T | null = null;
  let earliest: T = changes[0]!;
  for (const c of changes) {
    if (c.effectiveMonth < earliest.effectiveMonth) earliest = c;
    if (monthKey(c.effectiveMonth) <= target && (best === null || c.effectiveMonth > best.effectiveMonth)) best = c;
  }
  if (best !== null) return { kind: 'inForce', change: best };
  return { kind: 'startsLater', startsOn: earliest.effectiveMonth };
}
