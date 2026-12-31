'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { copy } from '@/lib/copy';
import { entryById, searchLaw, type LawEntry, type LawQuestion } from '@/lib/law';

const L = copy.law;

/** The law's front page: a search that runs in the browser (no request), the common questions, and every section. */
export function LawIndex({ entries, questions }: { entries: readonly LawEntry[]; questions: readonly LawQuestion[] }) {
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchLaw(entries, query), [entries, query]);
  const searching = query.trim() !== '';
  const line = (e: LawEntry) => (
    <li key={e.id}>
      <Link href={`/law/${e.id}`}>{`${L.questionTarget(e.section)}: ${e.heading}`}</Link>
    </li>
  );
  return (
    <div>
      <h1>{L.heading}</h1>
      <p>{L.intro}</p>
      <p className="muted">{L.notLegalAdvice}</p>
      <div className="field">
        <label htmlFor="law-search">{L.searchLabel}</label>
        <input id="law-search" type="search" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} aria-describedby="law-search-hint" />
        <p className="field-hint" id="law-search-hint">
          {L.searchHint}
        </p>
      </div>
      {searching ? (
        <section aria-live="polite">
          <p role="status">{results.length === 0 ? L.noResults : L.resultCount(results.length)}</p>
          <ul className="law-list">{results.map(line)}</ul>
        </section>
      ) : (
        <div className="law-layout">
          <div className="law-side">
          <section>
            <h2>{L.questionsHeading}</h2>
            <ul className="law-list">
              {questions.map((q) => {
                const target = entryById(entries, q.entryId);
                return target ? (
                  <li key={q.text}>
                    <Link href={`/law/${target.id}`}>{q.text}</Link> <span className="muted">{L.questionTarget(target.section, q.focus)}</span>
                  </li>
                ) : null;
              })}
            </ul>
          </section>
          <p>
            <Link href="/law/register">{L.register.indexLink}</Link>
          </p>
          </div>
          <section className="law-main">
            <h2>{L.sectionsHeading}</h2>
            {(['employment-code-2019', 'si-49-2023'] as const).map((act) => {
              const inAct = entries.filter((e) => e.act === act);
              return inAct.length === 0 ? null : (
                <div key={act}>
                  <h3>{L.groups[act]}</h3>
                  <ul className="law-list">
                    {inAct.map((e) => (
                      <li key={e.id}>
                        <Link href={`/law/${e.id}`}>{L.entryLabel(e.section, e.heading)}</Link>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </section>
        </div>
      )}
    </div>
  );
}
