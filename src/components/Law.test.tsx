import userEvent from '@testing-library/user-event';
import { render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LAW_ENTRIES, LAW_QUESTIONS } from '@/law/entries';
import { copy } from '@/lib/copy';
import type { LawEntry } from '@/lib/law';
import { LawEntryView } from './LawEntryView';
import { LawIndex } from './LawIndex';
import { LawShell } from './LawShell';
import { fakeApi, ok } from '@/test/fakes';
import { renderWithProviders } from '@/test/render';

const L = copy.law;
const s75 = LAW_ENTRIES.find((e) => e.id === 'act-2019-s75')!;
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

describe('the law front page', () => {
  it('lists the common questions with their sections, and every section', () => {
    render(<LawIndex entries={LAW_ENTRIES} questions={LAW_QUESTIONS} />);
    expect(screen.getByText(L.notLegalAdvice)).toBeTruthy();
    const q = screen.getByRole('link', { name: 'Do I pay more on a public holiday?' });
    expect(q.getAttribute('href')).toBe('/law/act-2019-s75');
    expect(screen.getByText('Section 75(3)')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'How much leave?' }).getAttribute('href')).toBe('/law/act-2019-s36');
    expect(screen.getByRole('link', { name: 'Can I deduct for a broken plate?' }).getAttribute('href')).toBe('/law/act-2019-s68');
    expect(screen.getByRole('link', { name: 'How much notice?' }).getAttribute('href')).toBe('/law/act-2019-s53');
    expect(screen.getByRole('link', { name: 'Section 76: Weekly rest' }).getAttribute('href')).toBe('/law/act-2019-s76');
    expect(screen.getAllByRole('link').filter((a) => a.getAttribute('href')?.startsWith('/law/'))).toHaveLength(LAW_QUESTIONS.length + LAW_ENTRIES.length + 1);
    expect(screen.getByRole('link', { name: 'How to register with NAPSA and NHIMA' }).getAttribute('href')).toBe('/law/register');
  });

  it('searches in the browser without any request, and replaces the lists with the results', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup();
    render(<LawIndex entries={LAW_ENTRIES} questions={LAW_QUESTIONS} />);
    await user.type(screen.getByLabelText(L.searchLabel), 'plate');
    expect(screen.getByText(L.resultCount(1))).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Section 68: Authorised deductions' })).toBeTruthy();
    expect(screen.queryByText(L.questionsHeading)).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('says so when nothing is found, and brings the lists back when the box is cleared', async () => {
    const user = userEvent.setup();
    render(<LawIndex entries={LAW_ENTRIES} questions={LAW_QUESTIONS} />);
    const box = screen.getByLabelText(L.searchLabel);
    await user.type(box, 'zzzz');
    expect(screen.getByText(L.noResults)).toBeTruthy();
    await user.clear(box);
    expect(screen.getByText(L.questionsHeading)).toBeTruthy();
    expect(screen.queryByText(L.noResults)).toBeNull();
  });
});

describe('one section', () => {
  it('shows the exact text, the source link with its third-party note, and the not-legal-advice sentence, and no summary while it is a draft', () => {
    const html = renderToStaticMarkup(<LawEntryView entry={s75} />);
    const t = text(html);
    expect(t).toContain('Employment Code Act, 2019, section 75: Over time');
    expect(t).toContain(L.notLegalAdvice);
    expect(t).toContain('(3) An employer shall pay an employee who works on a public holiday or on a weekly rest day');
    expect(html).toContain(`href="${s75.sourceUrl}"`);
    expect(t).toContain(L.thirdPartyCopy);
    expect(html).not.toContain('law-summary');
    expect(html).not.toContain(`<h2>${L.summaryHeading.replace("'", '&#x27;')}</h2>`);
    expect(t).not.toContain(s75.summary.text.slice(0, 40));
  });

  it('shows the summary once it is approved with both fields, and not when a field is missing', () => {
    const approved: LawEntry = { ...s75, summary: { ...s75.summary, status: 'approved', approvedBy: 'Esmada Zimba', approvedAt: '2026-12-11' } };
    expect(text(renderToStaticMarkup(<LawEntryView entry={approved} />))).toContain(`${L.summaryHeading} ${s75.summary.text}`);
    const half: LawEntry = { ...s75, summary: { ...s75.summary, status: 'approved', approvedBy: 'Esmada Zimba' } };
    expect(renderToStaticMarkup(<LawEntryView entry={half} />)).not.toContain('law-summary');
  });

  it('escapes the text, and keeps each paragraph apart', () => {
    const hostile: LawEntry = { ...s75, text: '(1) <script>alert(1)</script>\n(2) second' };
    const html = renderToStaticMarkup(<LawEntryView entry={hostile} />);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('<p>(2) second</p>');
  });

  it('says a Statutory Instrument paragraph without the word "section"', () => {
    const si: LawEntry = { ...s75, act: 'si-49-2023', section: 'para 4', heading: 'Wages' };
    expect(text(renderToStaticMarkup(<LawEntryView entry={si} />))).toContain('Statutory Instrument No. 49 of 2023, paragraph 4: Wages');
  });
});

describe('the build of the law pages', () => {
  it('uses no sign-in, no household, no API and no client marker in the server-rendered parts', () => {
    for (const f of ['LawEntryView.tsx']) {
      const code = readFileSync(join(__dirname, f), 'utf8').replace(/\/\/.*$/gm, '');
      expect(code, f).not.toMatch(/'use client'|\buse[A-Z]\w*\(|AuthGate|useApi|supabase/);
    }
  });
  it('has no sign-in or API on any law page or in the search', () => {
    for (const f of ['LawIndex.tsx', join('..', 'app', 'law', 'page.tsx'), join('..', 'app', 'law', '[id]', 'page.tsx')]) {
      const code = readFileSync(join(__dirname, f), 'utf8');
      expect(code, f).not.toMatch(/AuthGate|useApi|fetch\(|supabase/);
    }
  });
  it('signed out, the frame shows Muntu, The law and a Sign in button, and reads nothing but the session', async () => {
    const api = fakeApi({ auth: { getSession: async () => ok(null) } });
    renderWithProviders(<LawShell>x</LawShell>, { api });
    const signIn = await screen.findByRole('link', { name: copy.shell.signIn });
    expect(signIn.getAttribute('href')).toBe('/');
    expect(signIn.className).toContain('button');
    const nav = screen.getByRole('navigation');
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual([copy.shell.navLaw]);
    expect(api.household.get).not.toHaveBeenCalled();
    expect(api.workers.list).not.toHaveBeenCalled();
  });
  it('signed in, the frame is the same top bar as the rest of the app, with Sign out', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    renderWithProviders(<LawShell>x</LawShell>, { api });
    const out = await screen.findByRole('button', { name: copy.shell.signOut });
    const nav = screen.getByRole('navigation');
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual([copy.shell.navHome, copy.shell.navWorkers, copy.shell.navPay, copy.shell.navLaw]);
    await user.click(out);
    expect(api.auth.signOut).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('link', { name: copy.shell.signIn })).toBeTruthy();
  });
});

describe('where the links in the app go', () => {
  it('each one lands on a real section or on How to register', async () => {
    const { LAW_LINKS } = await import('./LawLink');
    const ids = LAW_ENTRIES.map((e) => `/law/${e.id}`);
    expect(ids).toContain(LAW_LINKS.holidayPay);
    expect(ids).toContain(LAW_LINKS.advances);
    expect(LAW_LINKS.napsa).toBe('/law/register#napsa');
  });
});

describe('the section list names an SI 49 paragraph as a paragraph', () => {
  it('groups the sections by law, with "Paragraph 6", not "Section para 6", and puts the questions beside them', () => {
    render(<LawIndex entries={LAW_ENTRIES} questions={LAW_QUESTIONS} />);
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Employment Code Act, 2019', 'Domestic Workers Order (SI 49 of 2023)']);
    const si = screen.getByRole('heading', { name: 'Domestic Workers Order (SI 49 of 2023)' }).parentElement as HTMLElement;
    expect(within(si).getAllByRole('link').map((a) => a.textContent)).toEqual(['Paragraph 4: Wages', 'Paragraph 5: Separation package', 'Paragraph 6: Transport allowance']);
    expect(screen.getByRole('link', { name: 'Paragraph 6: Transport allowance' }).getAttribute('href')).toBe('/law/si-49-2023-p6');
    expect(document.querySelector('.law-side')!.textContent).toContain(copy.law.questionsHeading);
    expect(document.querySelector('.law-main')!.textContent).toContain(copy.law.sectionsHeading);
    expect(screen.queryByText(/Section para/)).toBeNull();
  });
});
