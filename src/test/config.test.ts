import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');

describe('test configuration (R14.6)', () => {
  const config = read('../../vitest.config.mts');

  it('the app tests include only src, rules and scripts, so the engine tests are never run twice', () => {
    const includes = [...config.matchAll(/include:\s*\[([^\]]*)\]/g)].flatMap((m) => m[1]!.match(/'[^']+'/g) ?? []);
    expect(includes.length).toBeGreaterThan(0);
    for (const pattern of includes) {
      expect(pattern).toMatch(/^'(src|rules|scripts)\//);
      expect(pattern).not.toContain('packages');
    }
  });

  it('the root test script runs the app tests and then the engine workspace tests', () => {
    const pkg = JSON.parse(read('../../package.json')) as { scripts: Record<string, string> };
    expect(pkg.scripts.test).toBe('vitest run && npm test --workspaces --if-present');
    expect(pkg.scripts.typecheck).toBe('tsc --noEmit');
  });

  it('the RLS isolation script is not part of the default test run', () => {
    const pkg = JSON.parse(read('../../package.json')) as { scripts: Record<string, string> };
    expect(pkg.scripts.test).not.toContain('rls');
  });
});
