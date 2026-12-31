'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { copy } from '@/lib/copy';

export interface AppShellProps {
  email: string;
  isDemo: boolean;
  /** When a sample household is deleted. */
  expiresAt?: string | null;
  onSignOut: () => void;
  children: ReactNode;
}

const TABS = [
  { href: '/', label: copy.shell.navHome, match: (p: string) => p === '/' },
  { href: '/workers', label: copy.shell.navWorkers, match: (p: string) => p.startsWith('/workers') || p.startsWith('/pay-runs') },
  { href: '/law', label: copy.shell.navLaw, match: (p: string) => p.startsWith('/law') },
] as const;

/** The top bar (name, tabs, sign out) and the page around every signed-in screen. */
export function AppShell({ email, isDemo, expiresAt = null, onSignOut, children }: AppShellProps) {
  const path = usePathname() ?? '';
  return (
    <div className="page">
      <header className="shell-header">
        <div className="shell-brand">
          <strong>{copy.appName}</strong>
          {isDemo ? <span className="badge">{copy.shell.sampleHousehold}</span> : null}
        </div>
        <nav aria-label="Main" className="shell-nav">
          <ul className="nav">
            {TABS.map((t) => (
              <li key={t.href}>
                <Link className="nav-link" href={t.href} aria-current={t.match(path) ? 'page' : undefined}>
                  {t.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <button type="button" className="secondary small" onClick={onSignOut}>
          {copy.shell.signOut}
        </button>
      </header>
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
