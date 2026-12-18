'use client';

import type { ReactNode } from 'react';
import { copy } from '@/lib/copy';

export interface LoadStateProps {
  state: 'loading' | 'error' | 'ready';
  /** A plain sentence for the error state. */
  message?: string;
  onRetry: () => void;
  children: ReactNode;
}

/** Loading, then either the content or a plain error with "Try again". Never shows a code. */
export function LoadState({ state, message, onRetry, children }: LoadStateProps) {
  if (state === 'loading') return <p role="status">{copy.common.loading}</p>;
  if (state === 'error') {
    return (
      <div>
        <p role="alert">{message}</p>
        <button type="button" onClick={onRetry}>
          {copy.common.tryAgain}
        </button>
      </div>
    );
  }
  return <>{children}</>;
}
