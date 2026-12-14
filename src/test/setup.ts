// Setup for the component tests (the jsdom project in vitest.config.ts).
// Testing Library only cleans up by itself when test globals are on, and we keep them off.
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});
