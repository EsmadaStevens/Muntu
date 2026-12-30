import Link from 'next/link';
import { copy } from '@/lib/copy';
import { shownSummary, type LawEntry } from '@/lib/law';

const L = copy.law;

/** One section of the law: its exact text first, Muntu's summary only when it has been approved, then the source. Nothing here needs a hook. */
export function LawEntryView({ entry }: { entry: LawEntry }) {
  const summary = shownSummary(entry);
  return (
    <article className="law-entry">
      <h1>{L.entryTitle(L.actNames[entry.act], entry.section, entry.heading)}</h1>
      <p className="muted">{L.notLegalAdvice}</p>
      <h2>{L.textHeading}</h2>
      <blockquote className="law-text">
        {entry.text.split('\n').map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </blockquote>
      {summary !== null ? (
        <section className="law-summary">
          <h2>{L.summaryHeading}</h2>
          <p>{summary}</p>
        </section>
      ) : null}
      <p>
        <a href={entry.sourceUrl} rel="noopener noreferrer">
          {L.sourceLink}
        </a>
        {entry.sourceKind === 'third-party copy' ? <span className="muted"> {L.thirdPartyCopy}</span> : null}
      </p>
      <p>
        <Link href="/law">{L.backToLaw}</Link>
      </p>
    </article>
  );
}
