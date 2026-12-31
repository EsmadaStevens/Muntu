import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { copy } from '@/lib/copy';
import { renderWithProviders } from '@/test/render';
import { AppShell } from './AppShell';

let path = '/';
vi.mock('next/navigation', () => ({ usePathname: () => path }));

const current = () =>
  within(screen.getByRole('navigation'))
    .getAllByRole('link')
    .filter((a) => a.getAttribute('aria-current') === 'page')
    .map((a) => a.textContent);

describe('the tabs', () => {
  it.each([
    ['/', copy.shell.navHome],
    ['/workers', copy.shell.navWorkers],
    ['/workers/w1/edit', copy.shell.navWorkers],
    ['/pay', copy.shell.navPay],
    ['/pay-runs/p1', copy.shell.navPay],
    ['/pay-runs/new', copy.shell.navPay],
    ['/law/act-2019-s75', copy.shell.navLaw],
  ])('on %s, marks %s as the page you are on, and only that one', (p, tab) => {
    path = p;
    renderWithProviders(
      <AppShell email="mary@example.org" isDemo={false} onSignOut={() => {}}>
        x
      </AppShell>,
    );
    expect(current()).toEqual([tab]);
  });
});
