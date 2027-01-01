'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { copy } from '@/lib/copy';
import { Icon } from './Icon';

export interface TopBarUser {
  isDemo: boolean;
  onSignOut: () => void;
  /** Shown beside Sign out for a real household. A sample household never shows its made-up sign-in address. */
  email?: string;
}

const SIGNED_IN_TABS = [
  { href: '/', label: copy.shell.navHome, match: (p: string) => p === '/' },
  { href: '/workers', label: copy.shell.navWorkers, match: (p: string) => p.startsWith('/workers') },
  { href: '/pay', label: copy.shell.navPay, match: (p: string) => p === '/pay' || p.startsWith('/pay/') || p.startsWith('/pay-runs') },
  { href: '/law', label: copy.shell.navLaw, match: (p: string) => p.startsWith('/law') },
] as const;
const SIGNED_OUT_TABS = [{ href: '/law', label: copy.shell.navLaw, match: (p: string) => p.startsWith('/law') }] as const;

/**
 * The one top bar, across the whole width of the window. Signed in: the name (and the sample tag) on the left, the tabs in
 * the middle, and Sign out on the right. Signed out: the name, The law, and Sign in. `user` undefined means "not known
 * yet": the bar shows the name and The law only, with no button. On a phone the tabs and the button fold into a menu.
 */
export function TopBar({ user }: { user: TopBarUser | null | undefined }) {
  const path = usePathname() ?? '';
  const [open, setOpen] = useState(false);
  const tabs = user ? SIGNED_IN_TABS : SIGNED_OUT_TABS;

  // A new page closes the menu.
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <header className={`shell-header no-print${open ? ' menu-open' : ''}`}>
      <div className="shell-inner">
        <div className="shell-brand">
          <Link href="/" className="brand-link">
            <span className="brand-mark" aria-hidden="true">
              M
            </span>
            <strong>{copy.appName}</strong>
          </Link>
          {user?.isDemo ? <span className="sample-tag">{copy.shell.sampleHousehold}</span> : null}
        </div>
        <button
          type="button"
          className="menu-toggle"
          aria-expanded={open}
          aria-controls="shell-menu"
          onClick={() => setOpen((o) => !o)}
        >
          <Icon name={open ? 'close' : 'menu'} />
          <span className="visually-hidden">{open ? copy.shell.closeMenu : copy.shell.menu}</span>
        </button>
        <div id="shell-menu" className="shell-menu">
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
          <div className="shell-account">
            {user && !user.isDemo && user.email ? <span className="header-email">{copy.shell.signedInAs(user.email)}</span> : null}
            {user ? (
              <button type="button" className="secondary small" onClick={user.onSignOut}>
                {copy.shell.signOut}
              </button>
            ) : user === null ? (
              <Link className="button small" href={path === '/' ? '#sign-in' : '/'}>
                {copy.shell.signIn}
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
}
