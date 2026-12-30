import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { copy } from '@/lib/copy';
import { entryById, isApproved, normaliseLaw, searchLaw, shownSummary, type LawEntry } from '@/lib/law';
import { wordProblems } from '@/test/wording';
import { LAW_ENTRIES, LAW_QUESTIONS } from './entries';

const root = join(__dirname, '..', '..');
const SOURCES: Record<string, string> = {
  'employment-code-2019': normaliseLaw(readFileSync(join(root, 'law', 'sources', 'employment-code-2019.txt'), 'utf8')),
  'si-49-2023': normaliseLaw(readFileSync(join(root, 'law', 'sources', 'si-49-2023.txt'), 'utf8')),
};
const entry = (id: string): LawEntry => entryById(LAW_ENTRIES, id)!;

describe('the text of the law is word for word from the source', () => {
  it.each(LAW_ENTRIES.map((e) => [e.id, e] as const))('%s', (_id, e) => {
    const source = SOURCES[e.act]!;
    const text = normaliseLaw(e.text);
    expect(text.length).toBeGreaterThan(100);
    expect(source, `${e.id}: the text is not in the source`).toContain(text);
  });
  it('is in the source under the section number and the heading the entry names', () => {
    for (const e of LAW_ENTRIES.filter((x) => x.act === 'employment-code-2019')) {
      const source = SOURCES[e.act]!;
      expect(source, `${e.id} heading`).toContain(`${e.section}. ${e.heading}`);
      expect(source, `${e.id} section number`).toContain(`${e.section}. ${normaliseLaw(e.text).slice(0, 60)}`);
    }
  });
  it('is in SI 49 under the paragraph number and the margin heading the entry names', () => {
    const source = SOURCES['si-49-2023']!;
    for (const e of LAW_ENTRIES.filter((x) => x.act === 'si-49-2023')) {
      const n = e.section.replace('para ', '');
      expect(source, `${e.id} number`).toContain(`${n}. ${normaliseLaw(e.text).slice(0, 40)}`);
      expect(source, `${e.id} heading`).toContain(`${n} ${e.heading}`);
    }
  });
  it('says the SI 49 file was checked against the scan by the owner', () => {
    expect(readFileSync(join(root, 'law', 'sources', 'si-49-2023.txt'), 'utf8').split('\n')[0]).toContain('checked against the scan by Esmada Zimba');
  });
  it('fails for text that is not in the source (the check does bite)', () => {
    expect(SOURCES['employment-code-2019']).not.toContain(normaliseLaw('An employer may deduct anything at all from wages.'));
  });
  it('ignores line breaks and hyphens at the end of a line, and nothing else', () => {
    expect(normaliseLaw('not less than twenty-\nfive percent')).toBe('not less than twenty-five percent');
    expect(normaliseLaw('one\n  two   three')).toBe('one two three');
  });
});

describe('the entries', () => {
  it('has the sections the owner named, with the section numbers found in the Act', () => {
    expect(LAW_ENTRIES.map((e) => e.section)).toEqual(['35', '36', '38', '41', '53', '66', '68', '69', '71', '73', '74', '75', '76', 'para 4', 'para 5', 'para 6']);
  });
  it('has unique ids, an https source link, and a flag on the third-party copy of the Act', () => {
    expect(new Set(LAW_ENTRIES.map((e) => e.id)).size).toBe(LAW_ENTRIES.length);
    for (const e of LAW_ENTRIES) {
      expect(e.sourceUrl).toMatch(/^https:\/\//);
      expect(e.sourceKind).toBe('third-party copy');
      expect(e.keywords.length).toBeGreaterThan(0);
    }
  });
  it('calls section 75 "Over time", and its summary points to subsection (3) for holiday pay', () => {
    expect(entry('act-2019-s75').heading).toBe('Over time');
    expect(entry('act-2019-s75').summary.text).toContain('subsection (3)');
    expect(normaliseLaw(entry('act-2019-s75').text)).toContain('(3) An employer shall pay an employee who works on a public holiday');
  });
  it('has the minimum wage in paragraph 4, separation benefits in 5 and the transport allowance in 6', () => {
    expect(normaliseLaw(entry('si-49-2023-p4').text)).toContain('(K1,100.00) per month');
    expect(normaliseLaw(entry('si-49-2023-p4').text)).toContain('(K5.29) per hour');
    expect(normaliseLaw(entry('si-49-2023-p5').text)).toContain('shall not be entitled to both separation benefits and gratuity');
    expect(normaliseLaw(entry('si-49-2023-p6').text)).toContain('(K200.00) for transport expenses unless the employer provides transport');
  });
  it('keeps advances in section 68 and the ban on job fees in section 69', () => {
    expect(normaliseLaw(entry('act-2019-s68').text)).toContain('any salary advance made to the employee');
    expect(entry('act-2019-s69').heading).toBe('Unauthorised deductions');
  });
});

describe('the questions', () => {
  it('are the four from the owner, each pointing to a real section', () => {
    expect(LAW_QUESTIONS.map((q) => q.text)).toEqual(['How much leave?', 'Can I deduct for a broken plate?', 'How much notice?', 'Do I pay more on a public holiday?']);
    expect(LAW_QUESTIONS.map((q) => q.entryId)).toEqual(['act-2019-s36', 'act-2019-s68', 'act-2019-s53', 'act-2019-s75']);
    for (const q of LAW_QUESTIONS) {
      const e = entryById(LAW_ENTRIES, q.entryId);
      expect(e, q.text).toBeDefined();
      if (q.focus) expect(normaliseLaw(e!.text), q.text).toContain(`${q.focus} `);
    }
  });
});

describe('the draft and approved rule', () => {
  const base: LawEntry = { ...entry('act-2019-s36') };
  const withSummary = (summary: LawEntry['summary']): LawEntry => ({ ...base, summary });
  it('has every summary as a draft, so the app shows none yet', () => {
    for (const e of LAW_ENTRIES) {
      expect(e.summary.status, e.id).toBe('draft');
      expect(e.summary.approvedBy, e.id).toBeUndefined();
      expect(e.summary.approvedAt, e.id).toBeUndefined();
      expect(shownSummary(e), e.id).toBeNull();
    }
  });
  it('shows a summary only when it is approved with both fields', () => {
    expect(shownSummary(withSummary({ text: 'x', status: 'approved', approvedBy: 'Esmada Zimba', approvedAt: '2026-12-11' }))).toBe('x');
    expect(shownSummary(withSummary({ text: 'x', status: 'approved' }))).toBeNull();
    expect(shownSummary(withSummary({ text: 'x', status: 'approved', approvedBy: 'Esmada Zimba' }))).toBeNull();
    expect(shownSummary(withSummary({ text: 'x', status: 'approved', approvedAt: '2026-12-11' }))).toBeNull();
    expect(shownSummary(withSummary({ text: 'x', status: 'approved', approvedBy: 'Esmada Zimba', approvedAt: 'yesterday' }))).toBeNull();
  });
  it('treats a draft with approval fields as not approved', () => {
    expect(isApproved({ status: 'draft', approvedBy: 'Esmada Zimba', approvedAt: '2026-12-11' })).toBe(false);
  });
  it('fails the data check for an entry that is approved without both fields, or a draft with an approver', () => {
    for (const e of LAW_ENTRIES) {
      const s = e.summary;
      if (s.status === 'approved') expect(isApproved(s), e.id).toBe(true);
      else expect(s.approvedBy ?? s.approvedAt, e.id).toBeUndefined();
    }
  });
});

describe('the search', () => {
  it('finds the deductions section for "broken plate"', () => {
    expect(searchLaw(LAW_ENTRIES, 'broken plate').map((e) => e.id)).toEqual(['act-2019-s68']);
  });
  it('finds sections by heading, section number and text, best match first', () => {
    expect(searchLaw(LAW_ENTRIES, 'leave')[0]!.id).toBe('act-2019-s36');
    expect(searchLaw(LAW_ENTRIES, '75').map((e) => e.id)).toContain('act-2019-s75');
    expect(searchLaw(LAW_ENTRIES, 'gratuity')[0]!.id).toBe('act-2019-s73');
    expect(searchLaw(LAW_ENTRIES, 'NOTICE')[0]!.id).toBe('act-2019-s53');
  });
  it('needs every word, and returns nothing for an empty or unmatched query', () => {
    expect(searchLaw(LAW_ENTRIES, '')).toEqual([]);
    expect(searchLaw(LAW_ENTRIES, '   ')).toEqual([]);
    expect(searchLaw(LAW_ENTRIES, 'zzzz')).toEqual([]);
    expect(searchLaw(LAW_ENTRIES, 'notice zzzz')).toEqual([]);
  });
  it('does not search a draft summary', () => {
    const only: LawEntry = { ...entry('act-2019-s36'), text: 'Leave text only.', keywords: ['k'], heading: 'H', summary: { text: 'xylophone', status: 'draft' } };
    expect(searchLaw([only], 'xylophone')).toEqual([]);
  });
});

describe('the words', () => {
  it('passes the wording scan for every summary, question and string of the guide (the quoted law is not scanned)', () => {
    const strings: string[] = [
      ...LAW_ENTRIES.flatMap((e) => [e.summary.text, e.heading]),
      ...LAW_QUESTIONS.map((q) => q.text),
      ...Object.values(copy.law).flatMap((v) => (typeof v === 'string' ? [v] : typeof v === 'object' ? Object.values(v) : [])),
      copy.law.resultCount(0),
      copy.law.resultCount(1),
      copy.law.resultCount(3),
      copy.law.entryTitle('Employment Code Act, 2019', '75', 'Over time'),
      copy.law.questionTarget('75', '(3)'),
    ];
    for (const s of strings) expect(wordProblems(s), s).toEqual([]);
  });
  it('has the not-legal-advice sentence exactly', () => {
    expect(copy.law.notLegalAdvice).toBe("This is the text of the law. Muntu's summary is not legal advice.");
  });
});
