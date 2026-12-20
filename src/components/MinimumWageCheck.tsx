'use client';

import { copy } from '@/lib/copy';
import type { CheckView } from '@/lib/minimumWageCheck';

const labelFor = (name: string): string =>
  (copy.minimumWageCheck.componentLabels as Record<string, string | undefined>)[name] ?? name;

/**
 * Shows what the engine said about the pay, in one place, announced politely. It reads the view and
 * adds nothing: a pass or a shortfall appears only when the view says so.
 */
export function MinimumWageCheck({ view }: { view: CheckView }) {
  return (
    <div className="check" role="status" aria-live="polite">
      <Body view={view} />
    </div>
  );
}

function Body({ view }: { view: CheckView }) {
  switch (view.kind) {
    case 'empty':
      return <p>{copy.minimumWageCheck.empty}</p>;
    case 'notVerified':
      return <p>{view.reason === 'unverified' ? copy.minimumWageCheck.unverified(view.ruleName) : copy.minimumWageCheck.missing}</p>;
    case 'pass':
      return <p>{copy.minimumWageCheck.pass(view.rulesDated)}</p>;
    case 'shortfall':
      return (
        <div>
          <p>
            {view.total.shortfall > 0
              ? copy.minimumWageCheck.shortfall(view.rulesDated, view.total.shortfall)
              : copy.minimumWageCheck.shortfallParts(view.rulesDated)}
          </p>
          <ul>
            {view.components.map((c) => (
              <li key={c.name}>{copy.minimumWageCheck.shortComponent(labelFor(c.name), c.shortfall)}</li>
            ))}
            {view.total.shortfall > 0 ? <li>{copy.minimumWageCheck.total(view.total.shortfall)}</li> : null}
          </ul>
        </div>
      );
  }
}
