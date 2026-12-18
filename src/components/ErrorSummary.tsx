'use client';

import { copy } from '@/lib/copy';

export interface SummaryError {
  /** The id of the field the error belongs to. */
  id: string;
  message: string;
}

/** Lists every problem after a failed submit. It announces itself, and each item moves focus to its field. */
export function ErrorSummary({ errors }: { errors: readonly SummaryError[] }) {
  if (errors.length === 0) return null;
  return (
    <div className="summary" role="alert">
      <p>
        <strong>{copy.addWorker.errorSummary}</strong>
      </p>
      <ul>
        {errors.map((e) => (
          <li key={e.id}>
            <a
              href={`#${e.id}`}
              onClick={(event) => {
                const target = document.getElementById(e.id);
                if (target) {
                  event.preventDefault();
                  target.focus();
                }
              }}
            >
              {e.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
