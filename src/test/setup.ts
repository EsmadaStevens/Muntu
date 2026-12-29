// Setup for the component tests (the jsdom project in vitest.config.ts).
// Testing Library only cleans up by itself when test globals are on, and we keep them off.
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});

// Waiting for a screen to settle can take longer than one second when many test files run at once.
configure({ asyncUtilTimeout: 8000 });
