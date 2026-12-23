import type { BuiltPayRun } from '@/lib/payRun';
import { copy } from '@/lib/copy';
import { ResultLines } from './ResultLines';

export type PreviewState =
  | { kind: 'missing'; problems: string[] }
  | { kind: 'working' }
  | { kind: 'errors'; messages: string[] }
  | { kind: 'ready'; built: BuiltPayRun };

/** The engine's figures as the form is filled. Display only: it never blocks saving or finalising. */
export function PayRunPreview({ state }: { state: PreviewState }) {
  return (
    <section aria-live="polite">
      <h2>{copy.payRunPage.previewHeading}</h2>
      {state.kind === 'missing' ? (
        <div>
          <p>{copy.payRunPage.previewMissing}</p>
          <ul>
            {state.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {state.kind === 'working' ? <p>{copy.payRunPage.previewWorking}</p> : null}
      {state.kind === 'errors' ? (
        <ul role="alert">
          {state.messages.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      ) : null}
      {state.kind === 'ready' ? <ResultLines result={state.built.result} rulesUsed={state.built.rulesUsed} /> : null}
    </section>
  );
}