import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The app's own tests. The engine package has its own config and its tests run from its workspace,
// so this config includes only the app's folders and never runs the engine's tests twice.
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}', 'rules/**/*.test.ts'],
    passWithNoTests: true,
  },
});
