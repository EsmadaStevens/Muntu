'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { TopBar, type TopBarUser } from './TopBar';
import { useApi } from './Providers';

/**
 * The frame of the law pages. The pages themselves are public and read nothing; the frame only asks whether someone is
 * signed in, so it can show the same top bar as the rest of the app (or Sign in when nobody is).
 */
export function LawShell({ children }: { children: ReactNode }) {
  const api = useApi();
  const [user, setUser] = useState<TopBarUser | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const signOut = async () => {
      await api.auth.signOut();
      if (alive) setUser(null);
    };
    void (async () => {
      const session = await api.auth.getSession();
      if (!alive) return;
      if (!session.ok || session.data === null) {
        setUser(null);
        return;
      }
      const household = await api.household.get();
      if (!alive) return;
      const isDemo = household.ok && household.data !== null && household.data.isDemo;
      setUser({ isDemo, email: isDemo ? undefined : session.data.email, onSignOut: () => void signOut() });
    })();
    return () => {
      alive = false;
    };
  }, [api]);
  return (
    <>
      <TopBar user={user} />
      <div className="page">
        <main>{children}</main>
      </div>
    </>
  );
}
