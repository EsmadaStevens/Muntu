// Setup for the component tests (the jsdom project in vitest.config.ts).
// Testing Library only cleans up by itself when test globals are on, and we keep them off.
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});

// Waiting for a screen to settle can take longer than one second when many test files run at once.
configure({ asyncUtilTimeout: 8000 });

// Screens are tested at phone width unless a test says otherwise: matchMedia answers "no" to every query.
// A test that needs a wide screen sets window.matchMedia itself.
export const narrowMatchMedia = (query: string): MediaQueryList =>
  ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }) as unknown as MediaQueryList;
Object.defineProperty(window, 'matchMedia', { writable: true, configurable: true, value: narrowMatchMedia });
afterEach(() => {
  window.matchMedia = narrowMatchMedia;
});
