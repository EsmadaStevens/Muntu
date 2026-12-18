'use client';

import type { StatutoryRule } from '@muntu/engine';
import { zmRules } from '@rules/zm';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createAppApi, type AppApi, type BackendLike } from '@/lib/api';
import { backend } from '@/lib/backend';
import { systemClock, type Clock } from '@/lib/clock';

const ApiContext = createContext<AppApi | null>(null);
const RulesContext = createContext<readonly StatutoryRule[] | null>(null);
const ClockContext = createContext<Clock | null>(null);

export interface ProvidersProps {
  /** For tests. The app builds the real API over the browser client. */
  api?: AppApi;
  /** For tests. The app uses the bundled `rules/zm.ts`. */
  rules?: readonly StatutoryRule[];
  /** For tests. The app uses the system clock. */
  clock?: Clock;
  children: ReactNode;
}

/**
 * The API, the bundled rules and the clock, for every page. The real API asks for the browser
 * client only when a request is made, so rendering on the server never touches it.
 */
export function Providers({ api, rules, clock, children }: ProvidersProps) {
  const realApi = useMemo(() => createAppApi(() => backend() as unknown as BackendLike), []);
  return (
    <ApiContext.Provider value={api ?? realApi}>
      <RulesContext.Provider value={rules ?? zmRules}>
        <ClockContext.Provider value={clock ?? systemClock}>{children}</ClockContext.Provider>
      </RulesContext.Provider>
    </ApiContext.Provider>
  );
}

function need<T>(value: T | null, name: string): T {
  if (value === null) throw new Error(`${name} is used outside <Providers>.`);
  return value;
}

export const useApi = (): AppApi => need(useContext(ApiContext), 'useApi');
export const useRules = (): readonly StatutoryRule[] => need(useContext(RulesContext), 'useRules');
export const useClock = (): Clock => need(useContext(ClockContext), 'useClock');
