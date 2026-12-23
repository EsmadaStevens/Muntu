'use client';

import type { RuleRequirement, StatutoryRule } from '@muntu/engine';
import { zmRateGuards, zmRequirements, zmRules, zmSeparateAllowances } from '@rules/zm';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createAppApi, type AppApi, type BackendLike } from '@/lib/api';
import { backend } from '@/lib/backend';
import { systemClock, type Clock } from '@/lib/clock';
import type { PayComponent } from '@/lib/minimumWageCheck';
import type { RateGuard } from '@/lib/payRun';

const ApiContext = createContext<AppApi | null>(null);
const RulesContext = createContext<readonly StatutoryRule[] | null>(null);
const ClockContext = createContext<Clock | null>(null);
const RequirementsContext = createContext<readonly RuleRequirement[] | null>(null);
const GuardsContext = createContext<readonly RateGuard[] | null>(null);
const AllowancesContext = createContext<readonly SeparateAllowance[] | null>(null);

export interface SeparateAllowance {
  component: PayComponent;
  ngwee: number;
}

export interface ProvidersProps {
  /** For tests. The app builds the real API over the browser client. */
  api?: AppApi;
  /** For tests. The app uses the bundled `rules/zm.ts`. */
  rules?: readonly StatutoryRule[];
  /** For tests. The app uses the system clock. */
  clock?: Clock;
  /** For tests. The app uses the requirements in rules/zm.ts. */
  requirements?: readonly RuleRequirement[];
  /** For tests. The app uses the guards in rules/zm.ts. */
  guards?: readonly RateGuard[];
  /** For tests. The app uses the allowances in rules/zm.ts. */
  separateAllowances?: readonly SeparateAllowance[];
  children: ReactNode;
}

/**
 * The API, the bundled rules and the clock, for every page. The real API asks for the browser
 * client only when a request is made, so rendering on the server never touches it.
 */
export function Providers({ api, rules, clock, requirements, guards, separateAllowances, children }: ProvidersProps) {
  const realApi = useMemo(() => createAppApi(() => backend() as unknown as BackendLike, { finalise: (request) => import('@/app/pay-runs/actions').then((m) => m.finalisePayRun(request)) }), []);
  return (
    <ApiContext.Provider value={api ?? realApi}>
      <RulesContext.Provider value={rules ?? zmRules}>
        <ClockContext.Provider value={clock ?? systemClock}>
          <RequirementsContext.Provider value={requirements ?? zmRequirements}>
            <GuardsContext.Provider value={guards ?? zmRateGuards}>
              <AllowancesContext.Provider value={separateAllowances ?? zmSeparateAllowances}>{children}</AllowancesContext.Provider>
            </GuardsContext.Provider>
          </RequirementsContext.Provider>
        </ClockContext.Provider>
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
export const useRequirements = (): readonly RuleRequirement[] => need(useContext(RequirementsContext), 'useRequirements');
export const useGuards = (): readonly RateGuard[] => need(useContext(GuardsContext), 'useGuards');
export const useSeparateAllowances = (): readonly SeparateAllowance[] => need(useContext(AllowancesContext), 'useSeparateAllowances');
