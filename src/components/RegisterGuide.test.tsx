import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { REGISTER_GUIDE, type RegisterGuideEntry } from '@/law/register';
import { copy } from '@/lib/copy';
import { wordProblems } from '@/test/wording';
import { RegisterGuide } from './RegisterGuide';

const R = copy.law.register;
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
const approve = <T extends object>(block: T): T & { status: 'approved'; approvedBy: 'Esmada Zimba'; approvedAt: string } => ({
  ...block, status: 'approved', approvedBy: 'Esmada Zimba', approvedAt: '2026-12-11',
});

describe('How to register', () => {
  it('has NAPSA and NHIMA, every part a draft for now', () => {
    expect(REGISTER_GUIDE.map((g) => g.scheme)).toEqual(['napsa', 'nhima']);
    for (const g of REGISTER_GUIDE) for (const part of [g.employerSteps, g.workerSteps, g.typicalTime]) {
      expect(part.status).toBe('draft');
      expect(part.approvedBy).toBeUndefined();
    }
    expect(REGISTER_GUIDE[0]!.typicalTime.text).toBe('Usually up to 7 days.');
  });

  it('shows "Not yet available." for every draft part and no placeholder step, and always shows the portal links', () => {
    const html = renderToStaticMarkup(<RegisterGuide />);
    const t = text(html);
    expect(t.match(/Not yet available\./g)).toHaveLength(6);
    expect(t).not.toContain('Placeholder');
    expect(t).not.toContain('Usually up to 7 days');
    expect(html).toContain('href="https://www.napsa.co.zm"');
    expect(html).toContain('href="https://www.nhima.co.zm"');
    expect(html).toContain('id="napsa"');
    expect(html).toContain('id="nhima"');
    expect(t).toContain(copy.law.notLegalAdvice);
  });

  it('shows an approved part, and only that part', () => {
    const [napsa, nhima] = REGISTER_GUIDE as [RegisterGuideEntry, RegisterGuideEntry];
    const guide: RegisterGuideEntry[] = [
      { ...napsa, employerSteps: approve(napsa.employerSteps), typicalTime: approve(napsa.typicalTime) },
      nhima,
    ];
    const t = text(renderToStaticMarkup(<RegisterGuide guide={guide} />));
    expect(t).toContain('Placeholder: the employer\'s first step.');
    expect(t).toContain('Usually up to 7 days.');
    expect(t).not.toContain('Placeholder: the worker\'s first step.');
    expect(t.match(/Not yet available\./g)).toHaveLength(4);
  });

  it('does not show a part approved without both fields', () => {
    const [napsa] = REGISTER_GUIDE as [RegisterGuideEntry];
    const half: RegisterGuideEntry = { ...napsa, typicalTime: { ...napsa.typicalTime, status: 'approved' } };
    expect(text(renderToStaticMarkup(<RegisterGuide guide={[half]} />))).not.toContain('Usually up to 7 days');
  });

  it('passes the wording scan', () => {
    const plain: string[] = [R.heading, R.intro, R.employerHeading, R.workerHeading, R.portalHeading, R.timeHeading, R.notYet, R.workerCardLink, R.indexLink];
    const strings = [...plain, ...Object.values(R.schemes), R.portalLink('NAPSA'), R.workerCardLinkFor('Mary Banda'), ...REGISTER_GUIDE.flatMap((g) => g.portals.map((p) => p.label))];
    for (const s of strings) expect(wordProblems(s), s).toEqual([]);
  });
});
