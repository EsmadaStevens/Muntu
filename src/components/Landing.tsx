'use client';

import { copy } from '@/lib/copy';
import { DemoButton } from './DemoButton';
import { Icon, type IconName } from './Icon';
import { SignInForm } from './SignInForm';
import { TopBar } from './TopBar';

const L = copy.landing;
const FEATURE_ICONS: readonly IconName[] = ['payslip', 'chart', 'book', 'lock'];

/**
 * What a signed-out visitor sees first: what Muntu is, a sample household to try without an account, and the sign-in
 * form beside it. Nothing here reads a record.
 */
export function Landing({ onSignedIn, offerDemo }: { onSignedIn: (email: string) => void; offerDemo: boolean }) {
  return (
    <>
      <TopBar user={null} />
      <div className="page landing">
        <main>
          <section className="hero">
            <div className="hero-text">
              <p className="eyebrow">{L.eyebrow}</p>
              <h1>{L.heading}</h1>
              <p className="lead">{L.lead}</p>
              {offerDemo ? <DemoButton onSignedIn={onSignedIn} variant="hero" /> : null}
            </div>
            <div className="card hero-card" id="sign-in">
              <SignInForm onSignedIn={onSignedIn} />
            </div>
          </section>

          <section aria-labelledby="features-heading">
            <h2 id="features-heading">{L.featuresHeading}</h2>
            <ul className="feature-grid">
              {L.features.map((f, i) => (
                <li key={f.title} className="card feature">
                  <span className="tile-icon tile-icon-calm">
                    <Icon name={FEATURE_ICONS[i] ?? 'payslip'} />
                  </span>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="steps-heading">
            <h2 id="steps-heading">{L.stepsHeading}</h2>
            <ol className="steps">
              {L.steps.map((step, i) => (
                <li key={step} className="step">
                  <span className="step-number" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </section>

          <p className="muted landing-footer">{L.footer}</p>
        </main>
      </div>
    </>
  );
}
