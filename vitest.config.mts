import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = fileURLToPath(new URL('./src', import.meta.url));
const rules = fileURLToPath(new URL('./rules', import.meta.url));

// The app's own tests. The engine package has its own config and its tests run from its workspace
// (`npm test --workspaces`), so this config includes only the app's folders and never runs the
// engine's tests twice.
//
// Two projects: plain `.test.ts` files run in Node (routes, libraries, migrations, rules);
// `.test.tsx` files are component tests and run in jsdom.
export default defineConfig({
  resolve: {
    alias: { '@rules': rules, '@': src },
  },
  test: {
    passWithNoTests: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/**/*.test.ts', 'rules/**/*.test.ts', 'scripts/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: ['src/**/*.test.tsx'],
          setupFiles: ['./src/test/setup.ts'],
          // Typing into forms is slow when the whole suite runs at once on a small machine.
          testTimeout: 30_000,
        },
      },
    ],
  },
});
