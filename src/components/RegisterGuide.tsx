import Link from 'next/link';
import { REGISTER_GUIDE, type RegisterGuideEntry } from '@/law/register';
import { copy } from '@/lib/copy';
import { isApproved } from '@/lib/law';

const R = copy.law.register;

/** NAPSA and NHIMA. Only approved parts are shown; a scheme with none shows its short note instead. The website links always show. */
export function RegisterGuide({ guide = REGISTER_GUIDE }: { guide?: readonly RegisterGuideEntry[] }) {
  return (
    <div>
      <h1>{R.heading}</h1>
      <p>{R.intro}</p>
      <p className="muted">{copy.law.notLegalAdvice}</p>
      {guide.map((g) => {
        const shown = g.parts.filter(isApproved);
        return (
          <section key={g.scheme} id={g.scheme} className="card">
            <h2>{R.schemes[g.scheme]}</h2>
            {shown.length > 0 ? (
              <dl className="register-parts">
                {shown.map((p) => (
                  <div key={p.heading}>
                    <dt>{p.heading}</dt>
                    <dd>{p.text}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p>{g.whileDraft ?? R.notYet}</p>
            )}
            {shown.length > 0 && g.source ? (
              <p className="muted">
                {R.sourceLabel}{' '}
                <a href={g.source.url} rel="noopener noreferrer">
                  {g.source.label}
                </a>
              </p>
            ) : null}
            <ul className="law-list">
              {g.portals.map((p) => (
                <li key={p.url}>
                  <a href={p.url} rel="noopener noreferrer">
                    {p.label}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <p>
        <Link href="/law">{copy.law.backToLaw}</Link>
      </p>
    </div>
  );
}
