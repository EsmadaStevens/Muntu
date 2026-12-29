import { ngwee, type StatutoryRule } from '@muntu/engine';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { PayRunRow } from '@/lib/api';
import { copy } from '@/lib/copy';
import { buildPayRun, type PayRunInputs } from '@/lib/payRun';
import { payslipFromRow } from '@/lib/payslipData';
import { failure, fakeApi, ok } from '@/test/fakes';
import { renderWithProviders } from '@/test/render';
import { wordProblems } from '@/test/wording';
import { Payslip } from './Payslip';
import { takenFromPay } from './ResultLines';
import { PayslipScreen } from './PayslipScreen';

const ANY = { employerTypes: ['household'], workerTypes: ['regular', 'shortTerm'] } as StatutoryRule['appliesTo'];
const VERIFIED = { verified: true, verifiedAt: '2026-12-01', verifiedBy: 'A. Person' } as const;
const src = 'https://www.parliament.gov.zm/test';
const pension = (party: 'employee' | 'employer', verified = true): StatutoryRule => ({
  id: `t-pension-${party}`, name: 'Test pension', kind: 'contribution', party, rate: '0.05', calculationBasis: 'basic',
  appliesTo: ANY, effectiveFrom: '2026-01-01', sourceUrl: src, ...(verified ? VERIFIED : { verified: false }),
});
const fee: StatutoryRule = { id: 't-fee', name: 'Test fee', kind: 'fixedFee', party: 'employer', fixedAmount: ngwee(1000), appliesTo: ANY, effectiveFrom: '2026-01-01', sourceUrl: src, ...VERIFIED };
const holidayPay: StatutoryRule = { id: 't-hp', name: 'Test holiday pay', kind: 'holidayPay', multiplier: '2', hoursPerWeek: 48, standardDayHours: '8', appliesTo: ANY, effectiveFrom: '2026-01-01', sourceUrl: src, ...VERIFIED };
const holiday: StatutoryRule = { id: 't-xmas', name: 'Test Christmas', kind: 'publicHoliday', date: '2026-12-25', appliesTo: ANY, effectiveFrom: '2026-12-01', effectiveTo: '2026-12-31', sourceUrl: src, ...VERIFIED };
const requirements = [
  { kind: 'contribution' as const, name: 'Test pension', party: 'employee' as const, appliesTo: ANY },
  { kind: 'contribution' as const, name: 'Test pension', party: 'employer' as const, appliesTo: ANY },
];
const INPUTS: PayRunInputs = {
  month: '2026-12-01', basicNgwee: 130000, otherPay: [{ name: 'Transport', amountNgwee: 20000 }],
  holidaysWorked: [{ ruleId: 't-xmas', hoursWorked: '8' }], otherDeductions: [{ label: 'Loan', amountNgwee: 3000 }], paymentReference: 'REF-1',
};

async function stored(rules: StatutoryRule[], inputs = INPUTS, extra: Partial<PayRunRow> = {}, guards: Parameters<typeof buildPayRun>[0]['guards'] = [], isGuard = false): Promise<PayRunRow> {
  const r = await buildPayRun({
    inputs, worker: { workerType: 'regular', startDate: '2026-03-01', isGuard },
    advances: [{ id: 'a1', outstandingNgwee: 50000 }], rules, requirements, guards, today: '2026-12-16',
  });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return {
    id: 'p1', workerId: 'w1', month: inputs.month, status: 'final', basicNgwee: inputs.basicNgwee, otherPay: inputs.otherPay,
    holidaysWorked: inputs.holidaysWorked, otherDeductions: inputs.otherDeductions, paymentReference: inputs.paymentReference,
    result: r.value.result, rulesUsed: r.value.rulesUsed, ruleIdsUsed: r.value.ruleIdsUsed,
    employerName: 'Zimba household', workerName: 'Mary Banda', workerRole: 'Cook', finalisedAt: '2026-12-16T10:00:00Z', ...extra,
  };
}
const GOOD = [pension('employee'), pension('employer'), fee, holidayPay, holiday];
const dataOf = async (rules = GOOD, inputs = INPUTS, extra: Partial<PayRunRow> = {}) => payslipFromRow(await stored(rules, inputs, extra))!;
const html = (d: Awaited<ReturnType<typeof dataOf>>) => renderToStaticMarkup(<Payslip data={d} />);
const textOf = (markup: string) => markup.replace(/<[^>]*>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

describe('payslipFromRow', () => {
  it('maps a stored final row: the frozen names, the stored result, the rule copies and the reference', async () => {
    const row = await stored(GOOD);
    const d = payslipFromRow(row)!;
    expect(d).toEqual({
      month: '2026-12-01', employerName: 'Zimba household', workerName: 'Mary Banda', workerRole: 'Cook',
      result: row.result, rulesUsed: row.rulesUsed, paymentReference: 'REF-1',
    });
  });
  it('is null for a draft and for a row that lacks its frozen figures', async () => {
    const row = await stored(GOOD);
    expect(payslipFromRow({ ...row, status: 'draft' })).toBeNull();
    expect(payslipFromRow({ ...row, result: null })).toBeNull();
    expect(payslipFromRow({ ...row, rulesUsed: null })).toBeNull();
    expect(payslipFromRow({ ...row, workerName: null })).toBeNull();
    expect(payslipFromRow({ ...row, workerRole: null })).toBeNull();
  });
  it('reads nothing but the row it is given', () => {
    const text = readFileSync(join(__dirname, '..', 'lib', 'payslipData.ts'), 'utf8').replace(/\/\/.*$/gm, '');
    expect(text).not.toMatch(/useApi|fetch\(|\.from\(|workers|employers/);
  });
});

describe('Payslip', () => {
  it('shows the title, month, frozen names, the signed-record label and every line of the stored result', async () => {
    const text = textOf(html(await dataOf()));
    for (const part of [
      'Payslip', 'December 2026', 'Zimba household', 'Mary Banda, Cook', 'Employer-signed record',
      'Basic pay K1,300.00', 'Transport K200.00', 'Test Christmas (25 December 2026, 8 hours) K100.00', 'Gross pay K1,600.00',
      'Employee share (taken from pay) K65.00', 'Employer share Paid by the employer, not taken from your pay K65.00',
      'Test fee (employer) K10.00',
      'Loan: asked for K30.00', 'Loan: taken K30.00',
      'Advance 1: outstanding before this month K500.00', "Advance 1: taken from this month's pay K500.00", 'Advance 1: still outstanding after this month K0.00',
      'Net pay', 'Employer total cost', 'Calculated with the rates in force for December 2026.',
      'Payment reference (entered by the employer): REF-1',
    ]) expect(text, part).toContain(part);
  });

  it('shows one line about the rates instead of the list of rules, though the data still holds every rule', async () => {
    const d = await dataOf();
    expect(d.rulesUsed.length).toBeGreaterThan(0);
    const markup = html(d);
    const text = textOf(markup);
    expect(text).toContain('Calculated with the rates in force for December 2026.');
    expect(text).not.toContain('Rules used');
    expect(text).not.toContain('Calculated using the rules dated');
    expect(text).not.toContain('Test holiday pay');
    expect(markup.match(/Calculated with the rates in force/g)).toHaveLength(1);
    expect(markup).not.toContain('<h3>Rules used</h3>');
  });

  it('puts "Paid by the employer, not taken from your pay" beside the employer share line and nowhere else', async () => {
    const markup = html(await dataOf());
    const note = 'Paid by the employer, not taken from your pay';
    expect(markup.split(note)).toHaveLength(2);
    const line = /<div class="line"><dt>Employer share<small class="line-note"> Paid by the employer, not taken from your pay<\/small><\/dt>/;
    expect(markup).toMatch(line);
    expect(markup).not.toMatch(/Employee share[^]{0,40}Paid by the employer/);
    expect(textOf(markup)).not.toMatch(/Test fee \(employer\)[^]{0,10}Paid by/);
  });

  it('ends with two signature lines that show only on paper, after the closing statement', async () => {
    const markup = html(await dataOf());
    const text = textOf(markup);
    expect(text).toContain('Employer signature Date Received by worker Date');
    expect(markup).toMatch(/<div class="print-only payslip-signatures"><p>Employer signature <span class="sign-line"><\/span> Date <span class="sign-line sign-date"><\/span><\/p><p>Received by worker <span class="sign-line"><\/span> Date <span class="sign-line sign-date"><\/span><\/p><\/div><\/article>$/);
    expect(markup.indexOf('payslip-closing')).toBeLessThan(markup.indexOf('payslip-signatures'));
    expect(markup.match(/Employer signature/g)).toHaveLength(1);
  });

  it('ends with the exact closing statement', async () => {
    const markup = html(await dataOf());
    expect(textOf(markup)).toContain(
      'This is a record signed by the employer. It does not show that any payment was made or that the worker is registered with NAPSA or any other body. Contributions shown are amounts calculated, not amounts paid.',
    );
    expect(copy.payslip.closing.startsWith('This is a record signed by the employer.')).toBe(true);
  });

  it('shows no employer line when there was no household name, and no reference line when there is none', async () => {
    const d = await dataOf(GOOD, { ...INPUTS, paymentReference: null }, { employerName: null });
    const text = textOf(html(d));
    expect(text).toContain('December 2026 Mary Banda, Cook');
    expect(html(d).match(/class="payslip-meta"/g)).toHaveLength(2);
    expect(text).not.toContain('Payment reference');
  });

  it('shows "Rate not verified", the rule, and "Not calculated" in place of a figure that could not be worked out', async () => {
    const d = await dataOf([pension('employee', false), pension('employer'), fee, holidayPay, holiday]);
    const markup = html(d);
    const text = textOf(markup);
    expect(text).toContain('Rates not verified');
    expect(text).toContain(copy.payResult.rateNotVerifiedItem('Test pension', 'employee', 'unverified'));
    expect(text).toContain('Net pay Not calculated');
    expect(text).toMatch(/Employee share \(taken from pay\) Rate not verified/);
    expect(markup).toContain('class="caution"');
    expect(text).not.toMatch(/Net pay K/);
  });

  it('a guard with a holiday worked: holiday pay says rate not verified and shows the 240-hour note', async () => {
    const guards = [{ kind: 'holidayPay' as const, ruleName: 'Test holiday pay', withholdForGuardWithHolidays: true }];
    const d = payslipFromRow(await stored(GOOD, INPUTS, {}, guards, true))!;
    const text = textOf(html(d));
    expect(text).toContain('Holiday pay Rate not verified');
    expect(text).toContain('s.75(4)(b) uses 240 hours; not yet supported.');
  });

  it('says nothing about the limit on deductions, even on a result stored with the old flag', async () => {
    const d = await dataOf();
    const old = { ...d, result: { ...d.result, flags: { ...d.result.flags, deductionLimitNotVerified: true } } };
    expect(textOf(html(old))).not.toMatch(/limit on deductions|not verified, so no limit/);
  });

  it('shows the flag notes in plain words', async () => {
    const d = await dataOf(GOOD, { ...INPUTS, otherDeductions: [{ label: 'Loan', amountNgwee: 9_000_000 }] });
    expect(textOf(html(d))).toContain('Deductions were limited so that pay did not go below zero.');
  });

  it('uses no banned word in any state', async () => {
    const states = [
      await dataOf(),
      await dataOf([pension('employee', false), pension('employer'), fee, holidayPay, holiday]),
      await dataOf([fee], { ...INPUTS, holidaysWorked: [] }),
      await dataOf(GOOD, { ...INPUTS, paymentReference: null }, { employerName: null }),
      await dataOf(GOOD, { ...INPUTS, otherDeductions: [{ label: 'Loan', amountNgwee: 9_000_000 }] }),
    ];
    for (const d of states) expect(wordProblems(textOf(html(d)))).toEqual([]);
  });

  it('is rendered by components that use no hook, context, router or client marker', () => {
    for (const file of ['Payslip.tsx', 'ResultLines.tsx']) {
      const text = readFileSync(join(__dirname, file), 'utf8').replace(/\/\/.*$/gm, '');
      expect(text, file).not.toMatch(/'use client'|\buse[A-Z]\w*\(|next\/|useContext/);
    }
  });
});

describe('the totals', () => {
  const owner = { ...INPUTS, holidaysWorked: [], otherPay: [], otherDeductions: [] };

  it('shows the advances taken, and "Taken from pay in total" with contributions, other deductions and advances in it', async () => {
    // K1,800 basic: employee share K90. Advance K500 outstanding is taken in full. Loan K30 taken. Total taken K620, net K1,180.
    const text = textOf(html(await dataOf(GOOD, { ...owner, basicNgwee: 180000, otherDeductions: [{ label: 'Loan', amountNgwee: 3000 }] })));
    expect(text).toContain("Advances taken from this month's pay K500.00");
    expect(text).toContain('Taken from pay in total K620.00');
    expect(text).toContain('Net pay K1,180.00');
    expect(text).not.toContain('(employee shares)');
  });

  it('with only contributions and an advance of K450, the total is K540', async () => {
    const row = await stored(GOOD, { ...owner, basicNgwee: 180000 }, {}, []);
    const r = row.result!;
    // The helper's advance is K500; build the exact case of K450 with the engine.
    const built = await buildPayRun({
      inputs: { ...owner, basicNgwee: 180000 }, worker: { workerType: 'regular', startDate: '2026-03-01' },
      advances: [{ id: 'a1', outstandingNgwee: 45000 }], rules: GOOD, requirements, today: '2026-12-16',
    });
    if (!built.ok) throw new Error('build failed');
    const text = textOf(html({ ...payslipFromRow(row)!, result: built.value.result }));
    expect(text).toContain("Advances taken from this month's pay K450.00");
    expect(text).toContain('Taken from pay in total K540.00');
    expect(takenFromPay(built.value.result)).toBe(54000);
    expect(r.gross).toBe(180000);
  });

  it('net pay is gross pay minus the total taken, for every case where both can be worked out', async () => {
    const cases: [PayRunInputs, number][] = [
      [owner, 0],
      [{ ...owner, otherDeductions: [{ label: 'Loan', amountNgwee: 3000 }] }, 0],
      [{ ...owner, basicNgwee: 180000 }, 45000],
      [{ ...owner, basicNgwee: 180000, otherPay: [{ name: 'Bonus', amountNgwee: 5000 }], otherDeductions: [{ label: 'Loan', amountNgwee: 7000 }] }, 45000],
      [{ ...owner, basicNgwee: 30000, otherDeductions: [{ label: 'Loan', amountNgwee: 900000 }] }, 900000],
      [{ ...owner, basicNgwee: 130000 }, 5],
    ];
    for (const [inputs, advance] of cases) {
      const built = await buildPayRun({
        inputs, worker: { workerType: 'regular', startDate: '2026-03-01' },
        advances: advance > 0 ? [{ id: 'a1', outstandingNgwee: advance }] : [], rules: GOOD, requirements, today: '2026-12-16',
      });
      if (!built.ok) throw new Error(JSON.stringify(built.errors));
      const r = built.value.result;
      expect(r.netPay, JSON.stringify(inputs)).toBe(r.gross - takenFromPay(r)!);
    }
  });

  it('is "Not calculated" when a share could not be worked out, as is net pay', async () => {
    const text = textOf(html(await dataOf([pension('employee', false), pension('employer'), fee, holidayPay, holiday])));
    expect(text).toContain('Taken from pay in total Not calculated');
    expect(text).toContain('Net pay Not calculated');
  });

  it('shows no advances line when there were no advances', async () => {
    const built = await buildPayRun({ inputs: owner, worker: { workerType: 'regular', startDate: '2026-03-01' }, advances: [], rules: GOOD, requirements, today: '2026-12-16' });
    if (!built.ok) throw new Error('build failed');
    const d = { ...(await dataOf()), result: built.value.result };
    expect(textOf(html(d))).not.toContain('Advances taken from this month');
  });
});

describe('the signed-in payslip page', () => {
  it('reads the pay run by id through the user\'s token, and shows the payslip with a print button', async () => {
    const row = await stored(GOOD);
    const api = fakeApi({ payRuns: { getById: async () => ok<PayRunRow | null>(row) } });
    const user = userEvent.setup();
    renderWithProviders(<PayslipScreen payRunId="p1" />, { api });
    expect(await screen.findByRole('heading', { name: 'Payslip' })).toBeTruthy();
    expect(api.payRuns.getById).toHaveBeenCalledWith('p1');
    const print = vi.fn();
    window.print = print;
    await user.click(screen.getByRole('button', { name: copy.payslip.print }));
    expect(print).toHaveBeenCalledTimes(1);
    expect(wordProblems(document.body.textContent ?? '')).toEqual([]);
  });

  it('sends a draft back to the pay-run form and shows no payslip', async () => {
    const row = await stored(GOOD, INPUTS, { status: 'draft', result: null, rulesUsed: null, ruleIdsUsed: null, workerName: null, workerRole: null, employerName: null, finalisedAt: null });
    const api = fakeApi({ payRuns: { getById: async () => ok<PayRunRow | null>(row) } });
    renderWithProviders(<PayslipScreen payRunId="p1" />, { api });
    expect(await screen.findByText(copy.payslip.isDraft)).toBeTruthy();
    expect(screen.getByRole('link', { name: copy.payslip.backToForm }).getAttribute('href')).toBe('/pay-runs/new?worker=w1&month=2026-12');
    expect(screen.queryByRole('heading', { name: 'Payslip' })).toBeNull();
  });

  it('says so when there is no such pay run, and when loading fails', async () => {
    renderWithProviders(<PayslipScreen payRunId="nope" />, { api: fakeApi() });
    expect(await screen.findByText(copy.payslip.notFound)).toBeTruthy();
    const bad = fakeApi({ payRuns: { getById: async () => failure(copy.errors.network, 'network') } });
    renderWithProviders(<PayslipScreen payRunId="p1" />, { api: bad });
    expect(await screen.findByText(copy.errors.network)).toBeTruthy();
  });

  it('never calculates: it shows the stored figures even when the rules in the app have changed', async () => {
    const row = await stored(GOOD);
    const api = fakeApi({ payRuns: { getById: async () => ok<PayRunRow | null>(row) } });
    renderWithProviders(<PayslipScreen payRunId="p1" />, { api, rules: [] });
    const net = (await screen.findByText(copy.payResult.net)).closest('.line') as HTMLElement;
    expect(within(net).getByText(/^K[\d,]+\.\d{2}$/)).toBeTruthy();
  });
});