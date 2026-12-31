import type { StatutoryRule } from '@muntu/engine';
import { zmRateGuards, zmRequirements, zmRules } from '@rules/zm';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { estimateForWorker, paidKey, type ArrearsArgs } from '@/lib/arrearsEstimate';
import { copy } from '@/lib/copy';
import { arrearsProblems } from '@/test/wording';
import { renderStatic } from '@/server/staticHtml';
import { ArrearsReport } from './ArrearsReport';

const args = (patch: Partial<ArrearsArgs> = {}): ArrearsArgs => ({
  workerType: 'regular', from: '2025-03-01', to: '2025-05-01', periods: [{ from: '2025-01-01', basicNgwee: 150000, otherNgwee: 20000 }],
  paid: new Set(), rules: zmRules, requirements: zmRequirements, guards: zmRateGuards, ...patch,
});
const unverified = (name: string) => zmRules.map((r) => (r.name === name ? ({ ...r, verified: false, verifiedAt: undefined, verifiedBy: undefined } as StatutoryRule) : r));
const render = (patch: Partial<ArrearsArgs> = {}, name = 'Mary Banda') => {
  const a = args(patch);
  return renderToStaticMarkup(<ArrearsReport workerName={name} from={a.from} to={a.to} view={estimateForWorker(a)} />);
};
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

describe('the summary comes first', () => {
  const html = render();
  const t = text(html);
  it('shows the headline, the split by scheme and by share, the months included, and the penalty sentence', () => {
    expect(t).toContain('Past contributions: Mary Banda');
    expect(t).toContain('March 2025 to May 2025');
    expect(t).toContain('Estimated exposure: K630.00');
    expect(t).toContain('3 months included');
    for (const part of [
      'NAPSA: Employee share K255.00', 'NAPSA: Employer share K255.00', 'NHIMA: Employee share K45.00', 'NHIMA: Employer share K45.00',
      "Workers' Compensation: Employer share K30.00", 'Employee shares in total K300.00', 'Employer shares in total K330.00',
    ]) expect(t, part).toContain(part);
    expect(t).not.toContain("Workers' Compensation: Employee share");
    expect(t).toContain('NAPSA charges a late penalty on unpaid contributions. Muntu does not calculate penalties. NAPSA makes the final assessment.');
  });
  it('puts the summary before every month, and the months before the closing sentences', () => {
    expect(html.indexOf('Estimated exposure')).toBeLessThan(html.indexOf('<h3>March 2025</h3>'));
    expect(html.indexOf('<h3>May 2025</h3>')).toBeLessThan(html.indexOf('Rates used'));
    // The rules sit behind a closed toggle on screen, and print in full.
    expect(html).toContain('<details class="rules-details no-print"><summary>Show the rules used</summary>');
    expect(html).not.toMatch(/<details class="rules-details[^"]*" open/);
    expect(html).toContain('<section class="print-only"><h3>Rates used</h3>');
    expect(html.indexOf('Rates used')).toBeLessThan(html.indexOf('This is an estimate from the figures you entered'));
  });
  it('ends with the exact closing sentence', () => {
    expect(copy.arrears.closing).toBe('This is an estimate from the figures you entered. It does not show what has been paid.');
    expect(html).toContain(copy.arrears.closing);
  });
});

describe('one block for each month', () => {
  it('shows each scheme with its shares on separate lines, and Workers\' Compensation with an employer share only', () => {
    const t = text(render({ from: '2025-03-01', to: '2025-03-01' }));
    expect(t).toContain('March 2025 Pay used: K1,700.00 NAPSA Employee share K85.00 Employer share K85.00 NHIMA Employee share K15.00 Employer share K15.00');
    expect(t).toContain("Workers' Compensation Employer share K10.00");
  });
  it('has a block per month in order', () => {
    const html = render({ from: '2025-11-01', to: '2026-02-01' });
    const order = ['November 2025', 'December 2025', 'January 2026', 'February 2026'].map((m) => html.indexOf(`<h3>${m}</h3>`));
    expect(order.every((i) => i > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});

describe('rate not verified', () => {
  const html = render({ rules: unverified('NHIMA contribution') });
  const t = text(html);
  it('shows "Rate not verified" in the caution style for that scheme in every month, and leaves it out of the total', () => {
    // once in the month-by-month detail and once in the print table
    expect(html.match(/class="caution">Rate not verified</g)).toHaveLength(6);
    expect(t).toContain('Estimated exposure: K540.00');
    expect(t).toContain('3 months included');
  });
  it('lists the months and schemes left out, with the sentence that they are not in the total', () => {
    expect(t).toContain('Left out: rate not verified');
    expect(t).toContain('NHIMA: March 2025 to May 2025 (3 months)');
    expect(t).toContain('These are not in this total.');
  });
  it('never shows a figure for the scheme left out, and never colours it green', () => {
    expect(t).toContain('NHIMA: Employee share K0.00');
    expect(html).not.toMatch(/check-pass/);
  });
});

describe('what was ticked as paid', () => {
  it('shows "Marked as paid by the employer" for that scheme and counts it', () => {
    const html = render({ paid: new Set([paidKey('2025-04-01', 'napsa')]) });
    const t = text(html);
    expect(t).toContain('Marked as paid by the employer');
    expect(t).toContain('1 scheme marked as paid. They are left out of the total.');
    expect(t).toContain('Estimated exposure: K460.00');
  });
  it('when everything is ticked, says there is nothing to estimate, with no figures, no table and no detail', () => {
    const paid = new Set(['2025-03-01', '2025-04-01', '2025-05-01'].flatMap((m) => (['napsa', 'nhima', 'wcfcb'] as const).map((k) => paidKey(m, k))));
    const html = render({ paid });
    const t = text(html);
    expect(t).toContain("You marked every month as paid, so there is nothing to estimate. Untick any month that wasn't paid.");
    expect(t).not.toContain('Estimated exposure');
    expect(t).not.toContain('K0.00');
    expect(html).not.toContain('<table');
    expect(html).not.toContain('<details class="no-print estimate-details"');
    expect(t).not.toContain('No month could be counted');
    expect(html).toContain('<p class="print-only">Months March 2025 to May 2025. 3 months marked as fully paid.</p>');
  });
});

describe('the short version', () => {
  it('hides the month by month detail behind a closed details element', () => {
    const html = render();
    expect(html).toContain('<details class="no-print estimate-details"><summary>Show month by month</summary>');
    expect(html).not.toMatch(/<details[^>]* open/);
  });
  it('merges consecutive fully paid months into one line', () => {
    const paid = new Set(['2025-03-01', '2025-04-01', '2025-05-01'].flatMap((m) => (['napsa', 'nhima', 'wcfcb'] as const).map((k) => paidKey(m, k))));
    const t = text(render({ paid, to: '2025-07-01' }));
    expect(t).toContain('March\u2013May 2025: all marked as paid');
    expect(t).toContain('3 months marked as fully paid');
  });
  it('adds the schemes in other months to the wording', () => {
    const paid = new Set([
      ...['2025-03-01', '2025-04-01'].flatMap((m) => (['napsa', 'nhima', 'wcfcb'] as const).map((k) => paidKey(m, k))),
      paidKey('2025-06-01', 'napsa'),
      paidKey('2025-07-01', 'nhima'),
    ]);
    const t = text(render({ paid, to: '2025-07-01' }));
    expect(t).toContain('2 months marked as fully paid and 2 schemes in other months');
  });
  it('has a print table with one row per month, the scheme columns, and a total row', () => {
    const html = render();
    const table = html.slice(html.indexOf('<table class="print-only estimate-table">'), html.indexOf('</table>'));
    expect(table.match(/<tbody>.*<\/tbody>/)?.[0].match(/<tr>/g)).toHaveLength(3);
    for (const h of ['Month', 'NAPSA', 'NHIMA', "Workers&#x27; Compensation", 'Month total']) expect(table).toContain(h);
    expect(table).toContain('<tfoot>');
    expect(text(table)).toContain('March 2025 K170.00 K30.00 K10.00 K210.00');
    expect(text(table)).toContain('Total K510.00 K90.00 K30.00 K630.00');
  });
});

describe('nothing to count', () => {
  it('says so, rather than showing K0.00 alone, and lists what could not be worked out', () => {
    const t = text(render({ periods: [{ from: '2025-01-01', basicNgwee: 1.5, otherNgwee: 0 }], from: '2025-03-01', to: '2025-03-01' }));
    expect(t).toContain('No month could be counted, so there is no figure to show.');
    expect(t).toContain('Could not be worked out');
    expect(t).toContain('We could not work out this month. Please check the pay entered.');
  });
});

describe('the rates used', () => {
  it('lists the rule dates for each scheme', () => {
    const t = text(render({ from: '2025-06-01', to: '2026-02-01' }));
    expect(t).toContain('NAPSA: calculated using the rules dated 1 January 2025');
    expect(t).toContain('NAPSA: calculated using the rules dated 1 January 2026');
    expect(t).toContain('NHIMA: calculated using the rules dated 1 October 2019');
    expect(t).toContain("Workers' Compensation: calculated using the rules dated 1 April 2021");
  });
});

describe('the words', () => {
  const states: [string, Partial<ArrearsArgs>][] = [
    ['plain', {}],
    ['a gap', { rules: unverified('NHIMA contribution') }],
    ['a Workers\' Compensation gap', { rules: unverified("Workers' Compensation assessment") }],
    ['a ticked scheme', { paid: new Set([paidKey('2025-04-01', 'nhima')]) }],
    ['everything ticked', { paid: new Set(['2025-03-01', '2025-04-01', '2025-05-01'].flatMap((m) => (['napsa', 'nhima', 'wcfcb'] as const).map((k) => paidKey(m, k)))) }],
    ['nothing countable', { rules: zmRules.filter((r) => r.kind === 'publicHoliday') }],
    ['an error', { periods: [{ from: '2025-01-01', basicNgwee: -5, otherNgwee: 0 }] }],
    ['a guard month', { from: '2024-06-01', to: '2024-06-01', periods: [{ from: '2024-01-01', basicNgwee: 3_000_000, otherNgwee: 0 }] }],
  ];
  it.each(states)('uses no banned word: %s', (_name, patch) => {
    expect(arrearsProblems(text(render(patch)))).toEqual([]);
  });
  it('never says "owe", "official", "proof" or "verified" (outside "rate not verified"), and never shows a penalty figure', () => {
    for (const [, patch] of states) {
      const t = text(render(patch));
      expect(t).not.toMatch(/\bowe|official|proof/i);
      expect(t.replace(/rate not verified/gi, '')).not.toMatch(/verified/i);
      expect(t).not.toMatch(/penalty (of|is|will be)|interest/i);
    }
  });
});

describe('escaping and the build of the report', () => {
  it('escapes a hostile worker name, and renders the same with the static renderer as with react-dom/server', () => {
    const name = '<script>alert(1)</script> " onmouseover="x';
    const a = args();
    const el = <ArrearsReport workerName={name} from={a.from} to={a.to} view={estimateForWorker(a)} />;
    const html = renderStatic(el);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toBe(renderToStaticMarkup(el));
  });
  it('uses no hook, context, router or client marker', () => {
    const code = readFileSync(join(__dirname, 'ArrearsReport.tsx'), 'utf8').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/'use client'|\buse[A-Z]\w*\(|next\/|useContext/);
  });
  it('carries the payslip class, so the payslip print rules apply, and a print-only range line', () => {
    const html = render();
    expect(html).toContain('<article class="payslip estimate">');
    expect(html).toContain('class="print-only"');
  });
});