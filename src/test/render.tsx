import { render } from '@testing-library/react';
import type { StatutoryRule } from '@muntu/engine';
import type { ReactElement } from 'react';
import { Providers } from '@/components/Providers';
import type { AppApi } from '@/lib/api';
import { fixedClock, type Clock } from '@/lib/clock';
import { fakeApi } from './fakes';

export const TEST_TODAY = '2026-12-16';

export interface RenderOptions {
  api?: AppApi;
  rules?: readonly StatutoryRule[];
  clock?: Clock;
}

/** Renders a component inside the same providers the app uses, with a fixed day and a fake API. */
export function renderWithProviders(ui: ReactElement, options: RenderOptions = {}) {
  const api = options.api ?? fakeApi();
  const clock = options.clock ?? fixedClock(TEST_TODAY);
  const rules = options.rules ?? [];
  const result = render(
    <Providers api={api} rules={rules} clock={clock}>
      {ui}
    </Providers>,
  );
  return { ...result, api };
}
