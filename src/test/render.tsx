import { render } from '@testing-library/react';
import type { RuleRequirement, StatutoryRule } from '@muntu/engine';
import type { ReactElement } from 'react';
import { Providers, type SeparateAllowance } from '@/components/Providers';
import type { AppApi } from '@/lib/api';
import { fixedClock, type Clock } from '@/lib/clock';
import type { RateGuard } from '@/lib/payRun';
import { fakeApi } from './fakes';

export const TEST_TODAY = '2026-12-16';

export interface RenderOptions {
  api?: AppApi;
  rules?: readonly StatutoryRule[];
  clock?: Clock;
  /** Default: none. */
  requirements?: readonly RuleRequirement[];
  /** Default: none, so a test sees only what it asks for. */
  guards?: readonly RateGuard[];
  /** Default: none. */
  separateAllowances?: readonly SeparateAllowance[];
}

/** Renders a component inside the same providers the app uses, with a fixed day and a fake API. */
export function renderWithProviders(ui: ReactElement, options: RenderOptions = {}) {
  const api = options.api ?? fakeApi();
  const clock = options.clock ?? fixedClock(TEST_TODAY);
  const rules = options.rules ?? [];
  const result = render(
    <Providers api={api} rules={rules} clock={clock} requirements={options.requirements ?? []} guards={options.guards ?? []} separateAllowances={options.separateAllowances ?? []}>
      {ui}
    </Providers>,
  );
  return { ...result, api };
}
