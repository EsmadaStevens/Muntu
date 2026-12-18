'use client';

import type { StatutoryRule } from '@muntu/engine';
import { copy } from '@/lib/copy';
import { useClock, useRules } from './Providers';

/**
 * True when some rule in force in `month` (the first day of a month) is not verified, or when no
 * rule is in force at all (including an empty list), because then nothing is verified.
 */
export function hasUnverifiedRates(rules: readonly StatutoryRule[], month: string): boolean {
  const inForce = rules.filter((r) => r.effectiveFrom <= month && (r.effectiveTo === undefined || r.effectiveTo >= month));
  // With nothing in force this month, nothing is verified either.
  return inForce.length === 0 || inForce.some((r) => !r.verified);
}

export function UnverifiedRatesNotice() {
  const rules = useRules();
  const month = useClock().thisMonth();
  if (!hasUnverifiedRates(rules, month)) return null;
  return (
    <p className="notice" role="note">
      {copy.unverifiedRatesNotice}
    </p>
  );
}
