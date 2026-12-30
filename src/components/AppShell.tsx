'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { copy } from '@/lib/copy';

export interface AppShellProps {
  email: string;
  isDemo: boolean;
  onSignOut: () => void;
  children: ReactNode;
}

/** The header, navigation and sign-out button around every signed-in page. */
export function AppShell({ email, isDemo, onSignOut, children }: AppShellProps) {
  return (
    <div className="page">
      <header className="shell-header">
        <strong>{copy.appName}</strong>
        {isDemo ? <span className="badge">{copy.shell.sampleHousehold}</span> : null}
        <button type="button" className="secondary" onClick={onSignOut}>
          {copy.shell.signOut}
        </button>
      </header>
      <p className="muted no-print">{copy.shell.signedInAs(email)}</p>
      <nav aria-label="Main">
        <ul className="nav">
          <li>
            <Link className="nav-link" href="/">
              {copy.shell.navHome}
            </Link>
          </li>
          <li>
            <Link className="nav-link" href="/workers">
              {copy.shell.navWorkers}
            </Link>
          </li>
          <li>
            <Link className="nav-link" href="/workers/new">
              {copy.shell.navAddWorker}
            </Link>
          </li>
          <li>
            <Link className="nav-link" href="/law">
              {copy.shell.navLaw}
            </Link>
          </li>
        </ul>
      </nav>
      <main>{children}</main>
    </div>
  );
}
