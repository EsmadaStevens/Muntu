import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NAPSA_FAQ_URL, REGISTER_GUIDE, type RegisterGuideEntry } from '@/law/register';
import { copy } from '@/lib/copy';
import { isApproved } from '@/lib/law';
import { wordProblems } from '@/test/wording';
import { RegisterGuide } from './RegisterGuide';

const R = copy.law.register;
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
const [napsa, nhima] = REGISTER_GUIDE as [RegisterGuideEntry, RegisterGuideEntry];

describe('How to register', () => {
  it('has the NAPSA parts the owner approved, with both approval fields', () => {
    expect(napsa.parts.map((p) => p.heading)).toEqual(['Who', 'When', 'How', 'Contributions']);
    for (const p of napsa.parts) {
      expect(isApproved(p), p.heading).toBe(true);
      expect(p.approvedBy).toBe('Esmada Zimba');
      expect(p.approvedAt).toBe('2026-12-31');
    }
    expect(napsa.source).toEqual({ label: 'NAPSA Domestic Workers FAQ', url: 'https://www.napsa.co.zm/?p=7223' });
    expect(NAPSA_FAQ_URL).toBe('https://www.napsa.co.zm/?p=7223');
  });

  it('shows the NAPSA content word for word, with its source and the website', () => {
    const t = text(renderToStaticMarkup(<RegisterGuide />));
    for (const s of [
      "Who You, the employer. Registering the worker is the employer's duty.",
      'When Within one month of the worker starting, even if your agreement is only spoken.',
      "How Register as an employer of a domestic worker on the eNAPSA online platform, or with the employer and member registration forms at any NAPSA office. NAPSA gives you an employer account number, and your worker is registered under it. You'll need the worker's NRC. Muntu never asks for or keeps NRC numbers.",
      'Contributions 10% of gross pay, half from you and half from the worker (Muntu works these out on each payslip).',
    ]) expect(t, s).toContain(s);
    const html = renderToStaticMarkup(<RegisterGuide />);
    expect(html).toContain('href="https://www.napsa.co.zm/?p=7223"');
    expect(html).toContain('href="https://www.napsa.co.zm"');
    expect(html).toContain('id="napsa"');
    expect(t).toContain(copy.law.register.notAdvice);
  });

  it('NHIMA shows the approved content: four parts and the source, no "Not yet available"', () => {
    expect(nhima.parts.every((p) => isApproved(p))).toBe(true);
    expect(nhima.parts.map((p) => p.heading)).toEqual(['Who', 'Why', 'How much', 'How to pay']);
    for (const p of nhima.parts) {
      expect(p.approvedBy).toBe('Esmada Zimba');
      expect(p.approvedAt).toBe('2027-01-01');
    }
    const html = renderToStaticMarkup(<RegisterGuide />);
    const section = html.slice(html.indexOf('id="nhima"'));
    expect(text(section)).toContain('You, the employer. We recommend you register');
    expect(text(section)).toContain('Guidance from a NAPSA and NHIMA practitioner');
    expect(section).toContain('href="https://www.nhima.co.zm"');
    expect(text(section)).not.toContain('Not yet available');
  });

  it('does not show a part approved without both fields, and shows the note when nothing is approved', () => {
    const half: RegisterGuideEntry = { ...napsa, parts: napsa.parts.map((p) => ({ ...p, approvedAt: undefined })), whileDraft: 'Draft note.' };
    const t = text(renderToStaticMarkup(<RegisterGuide guide={[half]} />));
    expect(t).not.toContain('You, the employer.');
    expect(t).toContain('Draft note.');
    expect(t).not.toContain('NAPSA Domestic Workers FAQ');
  });

  it('passes the wording scan', () => {
    const strings = [R.heading, R.intro, R.notAdvice, R.notYet, R.sourceLabel, R.workerCardLink, R.indexLink, ...Object.values(R.schemes), R.workerCardLinkFor('Mary Banda')];
    for (const g of REGISTER_GUIDE) strings.push(...g.parts.flatMap((p) => [p.heading, p.text]), ...(g.whileDraft ? [g.whileDraft] : []), ...g.portals.map((p) => p.label), ...(g.source ? [g.source.label] : []));
    // All NHIMA text now passes the scan directly; no exemptions needed.
    for (const s of strings) expect(wordProblems(s), s).toEqual([]);
  });
});
