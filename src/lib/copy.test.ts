import { describe, expect, it } from 'vitest';
import { AGENCY_CLAIMS, ARREARS_WORDS, BANNED, STATUS_CODES, arrearsProblems } from '../test/wording';
import { copy } from './copy';
import type { KwachaError } from './kwacha';

// Sample arguments for every function in `copy`. A function with no entry here fails the
// "every function has a sample" test, so a new sentence cannot slip past the word checks.
const SAMPLES: Record<string, unknown[][]> = {
  'shell.signedInAs': [['mary@example.org']],
  'householdName.show': [['Zimba household']],
  'dashboard.workerCount': [[0], [1], [2], [50]],
  'dashboard.openTile': [['Workers'], ['Actions needed']],
  'dashboard.todoNapsa': [['Mary Banda']],
  'dashboard.todoAdvance': [['Mary Banda', 30000, '2026-12-05']],
  'dashboard.todoPayRun': [['Mary Banda', '2026-11-01']],
  'workerList.startedOn': [['2027-01-01'], ['2024-02-29']],
  'workerList.payInForce': [[130000, '2026-06-01'], [5, '2026-12-01'], [123456789, '2027-01-01']],
  'workerList.payStartsLater': [['2027-03-01']],
  'workerList.payAmount': [[110000], [5]],
  'workerList.payFrom': [['2025-10-01']],
  kwachaError: (['empty', 'letters', 'negative', 'tooManyDecimals', 'badCommas', 'tooLarge'] as KwachaError[]).flatMap(
    (r) => [[r, 'Basic pay'], [r, 'Transport allowance']],
  ),
  'workerList.advancesLinkFor': [['Mary Banda']],
  'workerList.runPayLinkFor': [['Mary Banda']],
  'advances.heading': [['Mary Banda']],
  'advances.newHeading': [['Mary Banda']],
  'advances.given': [['2026-12-05']],
  'advances.amount': [[50000], [5]],
  'advances.noteLine': [['Bus fare']],
  'advances.outstanding': [[50000], [5]],
  'advances.confirmed': [['2026-12-06']],
  'advances.confirmButtonFor': [['Mary Banda', '2026-12-05']],
  'payResult.holiday': [['Independence Day', '2026-10-24', '8'], ['Labour Day', '2027-05-01', '6.5']],
  'payResult.fee': [['Workers Compensation', 'employer'], ['Fee', 'employee']],
  'payResult.deductionAskedFor': [['Loan']],
  'payResult.deductionTaken': [['Loan']],
  'payResult.deductionExcess': [['Loan']],
  'payResult.advanceName': [[1], [12]],
  'payResult.advanceOutstanding': [[1]],
  'payResult.advanceDeducted': [[1]],
  'payResult.advanceCarried': [[1]],
  'payResult.rateNotVerifiedItem': [['NAPSA contribution', 'employee', 'missing'], ['NAPSA contribution', 'employer', 'unverified'], ['Holiday pay', null, 'missing']],
  'payResult.rulesDated': [['NAPSA contribution', '2026-01-01']],
  'payRunPage.holidayChoice': [['Independence Day', '2026-10-24']],
  'payRunPage.removeOtherPay': [[1], [3]],
  'payRunPage.removeDeduction': [[1], [3]],
  'payRunPage.advanceItem': [[50000, '2026-12-05', 30000], [5, '2026-12-05', 5]],
  'payslip.month': [['2026-11-01']],
  'payslip.ratesLine': [['2026-11-01'], ['2027-01-01']],
  'payslip.worker': [['Mary Banda', 'Cook']],
  'share.item': [['2026-12-16', '2027-01-15', 'active'], ['2026-12-16', '2027-01-15', 'expired'], ['2026-12-16', '2027-01-15', 'revoked']],
  'arrears.linkFor': [['Mary Banda']],
  'arrears.heading': [['Mary Banda']],
  'law.resultCount': [[0], [1], [5]],
  'law.entryLabel': [['36', 'Annual leave'], ['para 4', 'Wages']],
  'payRunPage.figures.wageShort': [[10000]],
  'payPage.monthHeading': [['2026-11-01']],
  'payPage.openFor': [['Mary Banda', '2026-11-01']],
  'payPage.runFor': [['Mary Banda', '2026-11-01']],
  'payRunPage.changeFor': [['Mary Banda']],
  'arrears.paid.tickYear': [[2025]],
  'arrears.paid.yearSummary': [[2025, 0, 36], [2026, 3, 33]],
  'workerList.napsa.deadline': [['Mary Banda']],
  'shell.demoBanner': [['2026-12-31T12:05:00Z'], ['2027-01-01T21:59:00.123Z']],
  'workerList.editLinkFor': [['Mary Banda']],
  'editWorker.heading': [['Mary Banda']],
  'law.register.portalLink': [['NAPSA']],
  'law.register.workerCardLinkFor': [['Mary Banda']],
  'law.entryTitle': [['Employment Code Act, 2019', '75', 'Over time'], ['Statutory Instrument No. 49 of 2023', 'para 4', 'Wages']],
  'law.questionTarget': [['75', '(3)'], ['36']],
  'arrears.startsFrom': [['2025-03-01', 'Mary Banda']],
  'arrears.errors.periodFromInvalid': [[1], [3]],
  'arrears.periodHeading': [[1], [2]],
  'arrears.removePeriod': [[1], [2]],
  'arrears.paid.tick': [['2025-03-01', 'NAPSA'], ['2026-01-01', "Workers' Compensation"]],
  'arrears.paid.tickAllFor': [['2025-03-01']],
  'arrears.summary.headline': [[0], [123456], [5]],
  'arrears.summary.byScheme': [['NAPSA']],
  'arrears.summary.monthsIncluded': [[0], [1], [24]],
  'arrears.summary.leftOutItem': [['NHIMA', '2025-03-01', '2025-03-01', 1], ['NHIMA', '2025-03-01', '2026-11-01', 21]],
  'arrears.paidRun': [['2026-04-01', '2026-06-01']],
  'arrears.periodLine': [['K1,500.00', '2026-04-01']],
  'arrears.editPeriod': [[1]],
  'arrears.summary.markedPaid': [[1, 0], [3, 0], [3, 2], [0, 1], [0, 4]],
  'arrears.monthHeading': [['2025-03-01']],
  'arrears.rangeLine': [['2025-03-01', '2026-11-01']],
  'arrears.grossUsed': [[130000], [5]],
  'arrears.rulesDated': [['NAPSA', '2026-01-01']],
  'arrears.printRange': [['2025-01-01', '2025-12-01', 0, 1], ['2025-01-01', '2025-12-01', 3, 0], ['2025-01-01', '2025-12-01', 3, 2]],
  'whatsapp.advance': [['Mary', 50000, '2026-12-05'], ['Joe', 5, '2027-01-01'], ['Mary', 50000, '2026-12-05', 10000], ['Joe', 5, '2027-01-01', 5]],
  'advances.terms': [[null], [10000], [5]],
  'advances.cancelled': [['2026-12-16']],
  'payRunPage.advanceRepay': [[10000], [5]],
  'whatsapp.share': [['Mary', '2026-11-01', 'https://muntu.amplify.app/payslip/abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG', '2027-01-20']],
  'minimumWageCheck.unverified': [['Domestic worker minimum wage']],
  'minimumWageCheck.pass': [['2026-12-01']],
  'minimumWageCheck.shortfall': [['2026-12-01', 5000], ['2026-12-01', 123456]],
  'minimumWageCheck.shortfallParts': [['2026-12-01']],
  'minimumWageCheck.shortComponent': [['Basic pay', 5000], ['Transport allowance', 5]],
  'minimumWageCheck.total': [[5000], [0]],
  'minimumWageCheck.transportDueShort': [[10000, 20000, 130000], [20000, 20000, 130000]],
};

/** Every sentence in `copy`: strings as they are, and each function's output for its samples. */
function collect(node: unknown, path: string, out: { path: string; text: string }[], missing: string[]): void {
  if (typeof node === 'string') {
    out.push({ path, text: node });
  } else if (typeof node === 'function') {
    const samples = SAMPLES[path];
    if (!samples) {
      missing.push(path);
      return;
    }
    samples.forEach((args, i) => out.push({ path: `${path}#${i}`, text: (node as (...a: unknown[]) => string)(...args) }));
  } else if (Array.isArray(node)) {
    node.forEach((item, i) => collect(item, `${path}[${i}]`, out, missing));
  } else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) collect(v, path ? `${path}.${k}` : k, out, missing);
  } else {
    throw new Error(`${path} is not text, a list, an object or a function`);
  }
}

const sentences: { path: string; text: string }[] = [];
const missingSamples: string[] = [];
collect(copy, '', sentences, missingSamples);

describe('copy', () => {
  it('has a sample for every function', () => {
    expect(missingSamples).toEqual([]);
  });

  it('has a lot of sentences (the walk found them)', () => {
    expect(sentences.length).toBeGreaterThan(60);
  });

  it('has only plain text: no markup, no template leftovers, no empty sentence', () => {
    for (const { path, text } of sentences) {
      expect(text.trim(), path).not.toBe('');
      expect(text, path).not.toMatch(/[<>{}]|undefined|NaN|\[object|\$\{/);
      expect(text, path).not.toMatch(/\*\*|__|`/);
      expect(text, path).not.toMatch(/\s{2,}/);
    }
  });

  it('uses no banned word', () => {
    for (const { path, text } of sentences) for (const re of BANNED) expect(text, `${path} ${re}`).not.toMatch(re);
  });

  it('never says Muntu files with, connects to, or is approved by an agency', () => {
    for (const { path, text } of sentences) for (const re of AGENCY_CLAIMS) expect(text, `${path} ${re}`).not.toMatch(re);
  });

  it('has no arrears-style wording outside the arrears block', () => {
    for (const { path, text } of sentences.filter((s) => !s.path.startsWith('arrears.'))) for (const re of ARREARS_WORDS) expect(text, `${path} ${re}`).not.toMatch(re);
  });

  it('keeps the arrears block to its set phrases: no "you owe", "owed", "official", "proof" or "verified", and exposure, penalty and assessment only in the set phrases', () => {
    const block = sentences.filter((s) => s.path.startsWith('arrears.'));
    expect(block.length).toBeGreaterThan(40);
    for (const { path, text } of block) expect(arrearsProblems(text), path).toEqual([]);
  });

  it('has the exact headline and penalty sentence', () => {
    expect(copy.arrears.summary.headline(123456)).toBe('Estimated exposure: K1,234.56');
    expect(copy.arrears.penalty).toBe('NAPSA charges a late penalty on unpaid contributions. Muntu does not calculate penalties. NAPSA makes the final assessment.');
    expect(copy.arrears.closing).toBe('This is an estimate from the figures you entered. It does not show what has been paid.');
    expect(copy.arrears.summary.leftOutHeading).toBe('Left out: rate not verified');
  });

  it('uses the words exposure, penalty and assessment only inside the arrears block', () => {
    const outside = sentences.filter((s) => !s.path.startsWith('arrears.'));
    for (const { path, text } of outside) expect(text, path).not.toMatch(/\b(exposure|penalt(y|ies)|assessment)\b/i);
    const inside = sentences.filter((s) => s.path.startsWith('arrears.')).filter((s) => /\b(exposure|penalt(y|ies)|assessment)\b/i.test(s.text));
    expect(inside.map((s) => s.path).sort()).toEqual(['arrears.penalty', 'arrears.summary.headline#0', 'arrears.summary.headline#1', 'arrears.summary.headline#2']);
  });

  it('shows no status code or database wording', () => {
    for (const { path, text } of sentences) for (const re of STATUS_CODES) expect(text, `${path} ${re}`).not.toMatch(re);
  });

  it('writes every kwacha amount as K1,300.00', () => {
    let seen = 0;
    // A sentence the owner wrote word for word keeps his wording, so it is not held to the K1,300.00 style.
    const EXACT = new Set<string>([copy.minimumWageCheck.transportSeparateNote, copy.minimumWageCheck.transportUnsureNote]);
    for (const { path, text } of sentences) {
      if (EXACT.has(text)) continue;
      const stripped = text.replace(/K\d{1,3}(,\d{3})*\.\d{2}\b/g, () => {
        seen += 1;
        return '';
      });
      expect(stripped, path).not.toMatch(/K\s?\d/);
    }
    expect(seen).toBeGreaterThan(5);
  });

  it('formats the sample amounts exactly', () => {
    expect(copy.workerList.payInForce(130000, '2026-06-01')).toBe('Pay: K1,300.00 a month (applies from June 2026)');
    expect(copy.workerList.payInForce(5, '2026-12-01')).toBe('Pay: K0.05 a month (applies from December 2026)');
    expect(copy.minimumWageCheck.shortfall('2026-12-01', 5000)).toBe(
      'Calculated using the rules dated 1 December 2026, this pay is K50.00 below the minimum.',
    );
  });

  it('names the field in every kwacha message', () => {
    for (const reason of ['empty', 'letters', 'negative', 'tooManyDecimals', 'badCommas', 'tooLarge'] as KwachaError[]) {
      expect(copy.kwachaError(reason, 'Basic pay').toLowerCase()).toContain('basic pay');
    }
  });

  it('keeps the wording the requirements fix', () => {
    expect(copy.minimumWageCheck.empty).toBe('Enter the pay to see the check.');
    expect(copy.minimumWageCheck.unverified('X')).toBe(
      "Rate not verified. We have a minimum wage for this month ('X'), but a person has not checked it yet, so we cannot say whether this pay is enough.",
    );
    expect(copy.minimumWageCheck.missing).toBe(
      'Rate not verified. The rules we hold have no minimum wage for this month or this kind of job, so we cannot say whether this pay is enough.',
    );
    expect(copy.workerList.napsa.yes).toBe('Registered with NAPSA (you told us)');
    expect(`${copy.workerList.napsa.notYet} ${copy.workerList.napsa.deadline('Mary Banda')} ${copy.workerList.napsa.howTo}`).toBe(
      'Not yet registered with NAPSA. The employer must register Mary Banda within one month of starting work. How to register →',
    );
    expect(copy.shell.sampleHousehold).toBe('Sample household');
    expect(copy.addWorker.saving).toBe('Saving...');
    expect(copy.addWorker.shortTermNote).toBe('This may need review.');
    expect(copy.workerList.payStartsLater('2027-03-01')).toBe('Pay starts March 2027');
  });
});

// The word checks must be able to fail. Each sample is a sentence the checks must reject.
describe('the arrears wording scan', () => {
  const caught = (text: string) => arrearsProblems(text).length > 0;
  it.each([
    'You owe K500.00.',
    'Amount owed: K500.00',
    'Your NAPSA assessment is K500.00.',
    'Estimated arrears: K500.00',
    'An official estimate',
    'This is verified.',
    'A late penalty of K50.00 applies.',
    'The exposure is K500.00.',
    'Proof of payment',
    'NAPSA approved this estimate.',
    'Muntu files with NAPSA.',
    'Estimated exposure: K500.00 You owe this.',
    'Muntu works out the final assessment.',
  ])('catches: %s', (text) => {
    expect(caught(text)).toBe(true);
  });
  it.each([
    'Estimated exposure: K500.00',
    'Estimated exposure: K1,234.56',
    'NAPSA charges a late penalty on unpaid contributions. Muntu does not calculate penalties. NAPSA makes the final assessment.',
    'Rate not verified',
    'This is an estimate from the figures you entered. It does not show what has been paid.',
    'March 2025: NAPSA',
  ])('accepts: %s', (text) => {
    expect(arrearsProblems(text)).toEqual([]);
  });
  it('the set phrases do not let the banned words in anywhere else', () => {
    expect(caught('Estimated exposure: K500.00. Your exposure is high.')).toBe(true);
    expect(caught('NAPSA charges a late penalty on unpaid contributions. Muntu does not calculate penalties. NAPSA makes the final assessment. Pay the penalty.')).toBe(true);
  });
});

describe('the word checks catch bad sentences', () => {
  const bad = (re: RegExp[], text: string) => re.some((r) => r.test(text));
  it.each([
    'This pay is guaranteed.',
    'Your payslip is compliant.',
    'This is legal.',
    'Approved pay',
    'The figure is correct.',
  ])('banned: %s', (text) => {
    expect(bad(BANNED, text)).toBe(true);
  });
  it.each([
    'This is an official payslip.',
    'This record is verified.',
    'A verified payslip',
    'This is proof of payment.',
    'The rate is verified by Muntu.',
    'Officially recorded.',
  ])('banned for the pay-runs feature: %s', (text) => {
    expect(bad(BANNED, text)).toBe(true);
  });
  it.each(['Rate not verified.', 'rate not verified', "Figures that depend on them say 'rate not verified'.", 'This rate is not verified yet.', 'Employer-signed record'])(
    'allowed: %s',
    (text) => {
      expect(bad(BANNED, text)).toBe(false);
    },
  );
  it.each([
    'Muntu files with NAPSA.',
    'Muntu connects to NHIMA.',
    'NAPSA approved this.',
    'Approved by the Ministry of Labour.',
    'Your records are officially sent.',
  ])('agency claim: %s', (text) => {
    expect(bad(AGENCY_CLAIMS, text)).toBe(true);
  });
  it.each(['You owe K500.00.', 'Estimated arrears', 'A penalty applies.', 'NAPSA assessment'])('arrears: %s', (text) => {
    expect(bad(ARREARS_WORDS, text)).toBe(true);
  });
  it.each(['Error 409', 'HTTP failure', 'P0001 raised'])('status: %s', (text) => {
    expect(bad(STATUS_CODES, text)).toBe(true);
  });
  it.each(['This payslip is legally compliant.', 'Your records are legally valid.', 'Everything is fully legal.'])('banned claim: %s', (text) => {
    expect(bad(BANNED, text)).toBe(true);
  });
  it('does not ban the bare word, so the tagline passes', () => {
    expect(bad(BANNED, copy.gate.tagline)).toBe(false);
    expect(copy.gate.tagline).toContain('legally');
    expect(bad(BANNED, 'Employ your worker legally and fairly.')).toBe(false);
    expect(bad(BANNED, 'This is general information, not legal advice.')).toBe(false);
  });
  it('accepts a plain sentence', () => {
    const text = 'NAPSA registration (employer says): registered';
    expect(bad(BANNED, text) || bad(AGENCY_CLAIMS, text) || bad(ARREARS_WORDS, text) || bad(STATUS_CODES, text)).toBe(false);
  });
});
