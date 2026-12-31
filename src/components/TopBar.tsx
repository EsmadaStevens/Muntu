'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { copy } from '@/lib/copy';

export interface TopBarUser {
  isDemo: boolean;
  onSignOut: () => void;
}

const SIGNED_IN_TABS = [
  { href: '/', label: copy.shell.navHome, match: (p: string) => p === '/' },
  { href: '/workers', label: copy.shell.navWorkers, match: (p: string) => p.startsWith('/workers') },
  { href: '/pay', label: copy.shell.navPay, match: (p: string) => p === '/pay' || p.startsWith('/pay/') || p.startsWith('/pay-runs') },
  { href: '/law', label: copy.shell.navLaw, match: (p: string) => p.startsWith('/law') },
] as const;
const SIGNED_OUT_TABS = [{ href: '/law', label: copy.shell.navLaw, match: (p: string) => p.startsWith('/law') }] as const;

/**
 * The one top bar. Signed in: the name (and the sample badge), the tabs, and Sign out. Signed out: the name, The law, and
 * Sign in. `user` undefined means "not known yet": the bar shows the name and The law only, with no button.
 */
export function TopBar({ user }: { user: TopBarUser | null | undefined }) {
  const path = usePathname() ?? '';
  const tabs = user ? SIGNED_IN_TABS : SIGNED_OUT_TABS;
  return (
    <header className="shell-header">
      <div className="shell-brand">
        <Link href="/" className="brand-link">
          <strong>{copy.appName}</strong>
        </Link>
        {user?.isDemo ? <span className="badge">{copy.shell.sampleHousehold}</span> : null}
      </div>
      <nav aria-label="Main" className="shell-nav">
        <ul className="nav">
          {tabs.map((t) => (
            <li key={t.href}>
              <Link className="nav-link" href={t.href} aria-current={t.match(path) ? 'page' : undefined}>
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {user ? (
        <button type="button" className="secondary small" onClick={user.onSignOut}>
          {copy.shell.signOut}
        </button>
      ) : user === null ? (
        <Link className="button secondary small" href="/">
          {copy.shell.signIn}
        </Link>
      ) : null}
    </header>
  );
}
