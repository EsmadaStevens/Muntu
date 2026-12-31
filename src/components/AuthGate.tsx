'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Household } from '@/lib/api';
import { copy } from '@/lib/copy';
import { AppShell } from './AppShell';
import { LoadState } from './LoadState';
import { useApi } from './Providers';
import { SetupHousehold } from './SetupHousehold';
import { SignInForm } from './SignInForm';

type GateState =
  | { kind: 'checking' }
  | { kind: 'signedOut' }
  | { kind: 'loadingHousehold'; email: string }
  | { kind: 'noHousehold'; email: string }
  | { kind: 'ready'; email: string; household: Household }
  | { kind: 'error'; message: string };

interface HouseholdContextValue {
  email: string;
  household: Household;
  /** Replaces the household held in memory after it was changed (for example its display name). */
  updateHousehold: (household: Household) => void;
}

const HouseholdContext = createContext<HouseholdContextValue | null>(null);

/** The signed-in user and their household. Only available below `AuthGate`, once the gate is ready. */
export function useHousehold(): HouseholdContextValue {
  const value = useContext(HouseholdContext);
  if (value === null) throw new Error('useHousehold is used outside a ready <AuthGate>.');
  return value;
}

/** The same, or null when there is no ready gate above (a screen shown on its own, as in a test). */
export function useHouseholdMaybe(): HouseholdContextValue | null {
  return useContext(HouseholdContext);
}

/**
 * Decides what a visitor sees: the sign-in form, the one-time household step, or the page.
 * No record is read until the visitor is signed in. On sign-out the page below is unmounted, so
 * everything it held in memory is dropped.
 */
export function AuthGate({ children, offerDemo = false }: { children: ReactNode; offerDemo?: boolean }) {
  const api = useApi();
  const [state, setState] = useState<GateState>({ kind: 'checking' });
  const alive = useRef(true);

  const loadHousehold = useCallback(
    async (email: string) => {
      setState({ kind: 'loadingHousehold', email });
      const result = await api.household.get();
      if (!alive.current) return;
      if (!result.ok) setState({ kind: 'error', message: result.message });
      else if (result.data === null) setState({ kind: 'noHousehold', email });
      else setState({ kind: 'ready', email, household: result.data });
    },
    [api],
  );

  const start = useCallback(async () => {
    setState({ kind: 'checking' });
    const session = await api.auth.getSession();
    if (!alive.current) return;
    if (!session.ok) setState({ kind: 'error', message: session.message });
    else if (session.data === null) setState({ kind: 'signedOut' });
    else await loadHousehold(session.data.email);
  }, [api, loadHousehold]);

  useEffect(() => {
    alive.current = true;
    void start();
    return () => {
      alive.current = false;
    };
  }, [start]);

  async function signOut() {
    await api.auth.signOut();
    if (alive.current) setState({ kind: 'signedOut' });
  }

  switch (state.kind) {
    case 'checking':
      return (
        <main className="page">
          <p role="status">{copy.gate.checking}</p>
        </main>
      );
    case 'signedOut':
      return (
        <main className="page">
          <h1>{copy.appName}</h1>
          <p>{copy.gate.tagline}</p>
          <SignInForm onSignedIn={(email) => void loadHousehold(email)} offerDemo={offerDemo} />
        </main>
      );
    case 'loadingHousehold':
      return (
        <main className="page">
          <p role="status">{copy.common.loading}</p>
        </main>
      );
    case 'error':
      return (
        <main className="page">
          <LoadState state="error" message={state.message} onRetry={() => void start()}>
            {null}
          </LoadState>
        </main>
      );
    case 'noHousehold':
      return (
        <main className="page">
          <SetupHousehold onCreated={(household) => setState({ kind: 'ready', email: state.email, household })} />
        </main>
      );
    case 'ready':
      return (
        <HouseholdContext.Provider
          value={{
            email: state.email,
            household: state.household,
            updateHousehold: (household) => setState({ kind: 'ready', email: state.email, household }),
          }}
        >
          <AppShell email={state.email} isDemo={state.household.isDemo} expiresAt={state.household.expiresAt} onSignOut={() => void signOut()}>
            {children}
          </AppShell>
        </HouseholdContext.Provider>
      );
  }
}
