'use client';

import type { ReactNode } from 'react';
import { copy } from '@/lib/copy';
import { TopBar } from './TopBar';

export interface AppShellProps {
  email: string;
  isDemo: boolean;
  /** When a sample household is deleted. */
  expiresAt?: string | null;
  onSignOut: () => void;
  children: ReactNode;
}

/** The top bar and the page around every signed-in screen. */
export function AppShell({ email, isDemo, expiresAt = null, onSignOut, children }: AppShellProps) {
  return (
    <div className="page">
      <TopBar user={{ isDemo, onSignOut }} />
      {isDemo && expiresAt ? (
        <p className="demo-banner no-print" role="note">
          {copy.shell.demoBanner(expiresAt)}
        </p>
      ) : (
        <p className="muted no-print signed-in">{copy.shell.signedInAs(email)}</p>
      )}
      <main>{children}</main>
    </div>
  );
}
