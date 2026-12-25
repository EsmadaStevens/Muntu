// The "rules used" lines of a result: one line per rule, named by its source. Pure.
import type { PayResult, StatutoryRule } from '@muntu/engine';
import { zmHolidayLabel, zmSourceLabels } from '@rules/zm';

export interface RuleLine {
  /** The rule's source name, for example "Domestic worker minimum wage, SI 49 of 2023". */
  label: string;
  /** `YYYY-MM-DD`: when the rule in force started. */
  dateIso: string;
}

/**
 * One line for each rule the payslip was worked out with. An employee and an employer rule of the same name show once.
 * A public holiday shows only when it was worked; the others stay in `rule_ids_used` and are not listed. A rule with no known source
 * name shows under its own name.
 */
export function ruleLines(rulesUsed: readonly StatutoryRule[], result: Pick<PayResult, 'holidayPay'>): RuleLine[] {
  const worked = new Set(result.holidayPay.map((h) => h.ruleId));
  const seen = new Set<string>();
  const out: RuleLine[] = [];
  for (const rule of rulesUsed) {
    if (rule.kind === 'publicHoliday' && !worked.has(rule.id)) continue;
    const label = rule.kind === 'publicHoliday' ? zmHolidayLabel(rule.name) : (zmSourceLabels[rule.name] ?? rule.name);
    const key = `${label}|${rule.effectiveFrom}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label, dateIso: rule.effectiveFrom });
  }
  return out;
}
