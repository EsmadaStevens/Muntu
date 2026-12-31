import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { copy } from '@/lib/copy';
import { wordProblems } from '@/test/wording';
import { StatusBadge, type BadgeKind } from './StatusBadge';

describe('status badges', () => {
  it.each([
    ['registered', 'Registered', 'positive'],
    ['actionNeeded', 'Action needed', 'caution'],
    ['rateNotVerified', 'Rate not verified', 'caution'],
    ['payslipReady', 'Payslip ready', 'positive'],
    ['notRunYet', 'Not run yet', 'neutral'],
  ] as [BadgeKind, string, string][])('%s says "%s" in the %s style', (kind, words, tone) => {
    expect(renderToStaticMarkup(<StatusBadge kind={kind} />)).toBe(`<span class="status-badge status-${tone}">${words}</span>`);
  });
  it('passes the wording scan', () => {
    for (const w of Object.values(copy.badges)) expect(wordProblems(w), w).toEqual([]);
  });
});
