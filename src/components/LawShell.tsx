import Link from 'next/link';
import type { ReactNode } from 'react';
import { copy } from '@/lib/copy';

/** The frame of the public law pages: no sign-in, no household data, nothing read from the server. */
export function LawShell({ children }: { children: ReactNode }) {
  return (
    <div className="page">
      <header className="shell-header">
        <strong>{copy.appName}</strong>
      </header>
      <nav aria-label="Main">
        <ul className="nav">
          <li>
            <Link className="nav-link" href="/">
              {copy.shell.navHome}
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
