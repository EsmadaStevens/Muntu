import Link from 'next/link';
import { REGISTER_GUIDE, type RegisterGuideEntry } from '@/law/register';
import { copy } from '@/lib/copy';
import { isApproved } from '@/lib/law';

const R = copy.law.register;

function Steps({ title, block }: { title: string; block: RegisterGuideEntry['employerSteps'] }) {
  return (
    <div>
      <h3>{title}</h3>
      {isApproved(block) ? (
        <ol>
          {block.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      ) : (
        <p>{R.notYet}</p>
      )}
    </div>
  );
}

/** NAPSA and NHIMA: who does what, where, and how long it takes. A part that is still a draft says "Not yet available." The portal links always show. */
export function RegisterGuide({ guide = REGISTER_GUIDE }: { guide?: readonly RegisterGuideEntry[] }) {
  return (
    <div>
      <h1>{R.heading}</h1>
      <p>{R.intro}</p>
      <p className="muted">{copy.law.notLegalAdvice}</p>
      {guide.map((g) => (
        <section key={g.scheme} id={g.scheme}>
          <h2>{R.schemes[g.scheme]}</h2>
          <Steps title={R.employerHeading} block={g.employerSteps} />
          <Steps title={R.workerHeading} block={g.workerSteps} />
          <h3>{R.timeHeading}</h3>
          <p>{isApproved(g.typicalTime) ? g.typicalTime.text : R.notYet}</p>
          <h3>{R.portalHeading}</h3>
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
      ))}
      <p>
        <Link href="/law">{copy.law.backToLaw}</Link>
      </p>
    </div>
  );
}
