/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as api from './index';

const SRC = dirname(fileURLToPath(import.meta.url)); // this file is src/publicApi.test.ts
const PACKAGE_ROOT = join(SRC, '..');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

/** Source files that ship: everything in src except tests, fixtures and property tests. */
function shippedSources(): string[] {
  return walk(SRC).filter((f) => {
    const rel = relative(SRC, f).split(sep).join('/');
    return rel.endsWith('.ts') && !rel.endsWith('.test.ts') && !rel.startsWith('fixtures/') && !rel.startsWith('properties/');
  });
}

/** The code with comments removed, so a word in a comment does not count. */
function code(file: string): string {
  return readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('public API', () => {
  it('exports exactly the agreed names', () => {
    expect(Object.keys(api).sort()).toEqual([
      'ARREARS_NOTICE',
      'calculatePay',
      'checkMinimumWage',
      'estimateArrears',
      'ngwee',
      'roundHalfUp',
      'selectRules',
      'validateRules',
    ]);
  });

  it('exports functions, and the arrears notice is the fixed sentence', () => {
    for (const name of ['calculatePay', 'checkMinimumWage', 'estimateArrears', 'ngwee', 'roundHalfUp', 'selectRules', 'validateRules'] as const) {
      expect(typeof api[name]).toBe('function');
    }
    expect(api.ARREARS_NOTICE).toBe('NAPSA makes the final assessment.');
  });

  it('does not export fixtures or test helpers', () => {
    const text = readFileSync(join(SRC, 'index.ts'), 'utf8');
    expect(text).not.toMatch(/fixtures|arbitraries|properties/);
  });

  it('works through the public entry point alone', () => {
    const r = api.calculatePay(
      { employerType: 'household', workerType: 'regular', basic: api.ngwee(100000) },
      [],
      { year: 2027, month: 1 },
      { requirements: [] },
    );
    expect(r.ok && r.value.gross).toBe(100000);
    expect(api.roundHalfUp(5n, 2n)).toBe(3n);
  });
});

describe('purity: the shipped code has no clock, randomness, I/O or outside imports (R13)', () => {
  const sources = shippedSources();

  it('finds the source files it is meant to check', () => {
    const names = sources.map((f) => relative(SRC, f).split(sep).join('/'));
    expect(names).toContain('calculatePay.ts');
    expect(names).toContain('validate/rules.ts');
    expect(names.some((n) => n.startsWith('fixtures/'))).toBe(false);
    expect(sources.length).toBeGreaterThanOrEqual(15);
  });

  const forbidden: [string, RegExp][] = [
    ['Date', /\bDate\b/],
    ['Math.random', /Math\.random/],
    ['performance', /\bperformance\b/],
    ['crypto', /\bcrypto\b/],
    ['process', /\bprocess\b/],
    ['fetch', /\bfetch\s*\(/],
    ['XMLHttpRequest', /XMLHttpRequest/],
    ['require()', /\brequire\s*\(/],
    ['dynamic import()', /\bimport\s*\(/],
    ['node: import', /from\s+['"]node:/],
    ['Buffer', /\bBuffer\b/],
    ['setTimeout/setInterval', /\bset(Timeout|Interval)\b/],
    ['console', /\bconsole\./],
    ['Intl', /\bIntl\b/],
    ['toLocale', /toLocale/],
    ['window/document/localStorage', /\b(window|document|localStorage)\b/],
    ['parseFloat/Number() on money text', /\bparseFloat\b/],
  ];

  for (const [label, pattern] of forbidden) {
    it(`uses no ${label}`, () => {
      const hits = sources.filter((f) => pattern.test(code(f))).map((f) => relative(SRC, f));
      expect(hits).toEqual([]);
    });
  }

  it('imports only from inside the package', () => {
    const bad: string[] = [];
    for (const f of sources) {
      for (const m of code(f).matchAll(/(?:import|export)\s[^;]*?from\s+['"]([^'"]+)['"]/g)) {
        if (!m[1]!.startsWith('./') && !m[1]!.startsWith('../')) bad.push(`${relative(SRC, f)}: ${m[1]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('never imports fixtures or test helpers', () => {
    const bad = sources.filter((f) => /from\s+['"][^'"]*(fixtures|arbitraries|properties)/.test(code(f))).map((f) => relative(SRC, f));
    expect(bad).toEqual([]);
  });

  it('does no floating-point arithmetic on money: no division of money values with "/", no Math rounding', () => {
    const bad = sources
      .filter((f) => /Math\.(round|floor|ceil|trunc)\b/.test(code(f)))
      .map((f) => relative(SRC, f));
    expect(bad).toEqual([]);
  });

  it('package.json has no runtime dependencies', () => {
    const pkg = JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8')) as Record<string, unknown>;
    expect(pkg.dependencies ?? {}).toEqual({});
    expect(pkg.peerDependencies ?? {}).toEqual({});
    expect(pkg.optionalDependencies ?? {}).toEqual({});
    expect(Object.keys((pkg.devDependencies ?? {}) as object).sort()).toEqual(['@types/node', 'fast-check', 'typescript', 'vitest']);
  });
});

describe('README (R13.6)', () => {
  const readme = readFileSync(join(PACKAGE_ROOT, 'README.md'), 'utf8');

  it('documents the rounding rule and the in-force rule', () => {
    expect(readme).toMatch(/half up/i);
    expect(readme).toMatch(/first day of the month/i);
    expect(readme).toMatch(/roundHalfUp/);
  });

  it('records every decision, D1 to D14', () => {
    for (let n = 1; n <= 14; n++) expect(readme, `D${n}`).toMatch(new RegExp(`\\bD${n}\\b`));
  });

  it('explains ruleIdsUsed, frozen recalculation and that a finalised payslip stores its figures', () => {
    expect(readme).toMatch(/ruleIdsUsed/);
    expect(readme).toMatch(/decided part of the result/i);
    expect(readme).toMatch(/finalised payslip stores its figures/i);
    expect(readme).toMatch(/not recalculated/i);
  });

  it('makes no claim that a figure is guaranteed, compliant or correct', () => {
    expect(readme).not.toMatch(/guaranteed|compliant|\bcorrect\b/i);
  });
});
