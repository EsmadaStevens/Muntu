// Pure checks for a rules file and its source checklist. The tests run them on the real
// `zm.ts` and on deliberately broken samples, so a check that cannot fail is caught.
import { validateRules } from '@muntu/engine';
import type { RuleRequirement, StatutoryRule } from '@muntu/engine';

export const ALLOWED_COMPONENTS = ['basic', 'transport', 'housing', 'meals', 'other'];

export const REQUIRED_HEADINGS = [
  '## Not found',
  '## Starts mid-month: needs a decision',
  '## Ends mid-month: needs a decision',
];

function isHttps(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Returns a list of problems. An empty list means the rules file and checklist pass. */
export function checkRules(
  rules: readonly StatutoryRule[],
  requirements: readonly RuleRequirement[],
  sourcesMd: string,
): string[] {
  const problems: string[] = [];

  const validated = validateRules(rules);
  if (!validated.ok) {
    for (const e of validated.errors) problems.push(`validateRules: ${e.path}: ${e.message}`);
  }

  const seen = new Set<string>();
  for (const rule of rules) {
    if (seen.has(rule.id)) problems.push(`duplicate id ${rule.id}`);
    seen.add(rule.id);

    if (!isHttps(rule.sourceUrl)) problems.push(`${rule.id}: sourceUrl is not an https link`);

    if (rule.verified) {
      if (!rule.verifiedBy || rule.verifiedBy.trim() === '') problems.push(`${rule.id}: verified without verifiedBy`);
      if (!rule.verifiedAt) problems.push(`${rule.id}: verified without verifiedAt`);
    } else {
      if (rule.verifiedBy !== undefined) problems.push(`${rule.id}: not verified but has verifiedBy`);
      if (rule.verifiedAt !== undefined) problems.push(`${rule.id}: not verified but has verifiedAt`);
    }

    for (const c of rule.components ?? []) {
      if (!ALLOWED_COMPONENTS.includes(c.name)) problems.push(`${rule.id}: component name "${c.name}" is not allowed`);
    }

    if (/example\.invalid/i.test(rule.sourceUrl) || /fixture/i.test(`${rule.id} ${rule.name}`)) {
      problems.push(`${rule.id}: looks like a test fixture`);
    }

    if (!sourcesMd.includes(rule.id)) problems.push(`${rule.id}: not mentioned in zm.sources.md`);
  }

  for (const req of requirements) {
    if (req.kind === 'maxDeduction') problems.push(`requirement ${req.name}: maxDeduction must not be required`);
    const found = rules.some(
      (r) => r.kind === req.kind && r.name === req.name && (req.party === undefined || r.party === req.party),
    );
    if (!found) problems.push(`requirement ${req.kind} "${req.name}" names no rule that exists`);
  }

  for (const heading of REQUIRED_HEADINGS) {
    if (!sourcesMd.includes(heading)) problems.push(`zm.sources.md has no "${heading}" section`);
  }

  return problems;
}
