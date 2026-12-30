'use client';

import { copy } from '@/lib/copy';
import type { CheckView } from '@/lib/minimumWageCheck';

const labelFor = (name: string): string =>
  (copy.minimumWageCheck.componentLabels as Record<string, string | undefined>)[name] ?? name;

/** The colour of each state. Green only for a pass, which exists only when a verified rule applies. */
const CLASS_FOR: Record<CheckView['kind'], string> = {
  empty: '',
  notVerified: 'check-caution',
  pass: 'check-pass',
  shortfall: 'check-error',
};

/**
 * Shows what the engine said about the pay, in one place, announced politely. It reads the view and
 * adds nothing: a pass or a shortfall appears only when the view says so.
 */
export function MinimumWageCheck({ view }: { view: CheckView }) {
  return (
    <div className={`check ${CLASS_FOR[view.kind]}`.trim()} role="status" aria-live="polite">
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
      return (
        <div>
          <p>{copy.minimumWageCheck.pass(view.rulesDated)}</p>
          {view.separate?.includes('transport') ? <p className="check-note">{copy.minimumWageCheck.transportSeparateNote}</p> : null}
          {view.transportUnsure ? <p className="check-note">{copy.minimumWageCheck.transportUnsureNote}</p> : null}
        </div>
      );
    case 'shortfall':
      return (
        <div>
          <p>
            {view.total.shortfall > 0
              ? copy.minimumWageCheck.shortfall(view.rulesDated, view.total.shortfall)
              : copy.minimumWageCheck.shortfallParts(view.rulesDated)}
          </p>
          {view.transportDue ? (
            <p>{copy.minimumWageCheck.transportDueShort(view.total.shortfall, view.transportDue.allowance, view.total.minimum)}</p>
          ) : (
          <ul>
            {view.components.map((c) => (
              <li key={c.name}>{copy.minimumWageCheck.shortComponent(labelFor(c.name), c.shortfall)}</li>
            ))}
            {view.total.shortfall > 0 ? <li>{copy.minimumWageCheck.total(view.total.shortfall)}</li> : null}
          </ul>
          )}
          {view.transportUnsure ? <p className="check-note">{copy.minimumWageCheck.transportUnsureNote}</p> : null}
        </div>
      );
  }
}
