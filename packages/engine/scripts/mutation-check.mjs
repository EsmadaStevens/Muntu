// A small mutation check. It breaks the engine's source in five deliberate ways, one at a time,
// runs the whole test suite each time, and restores the file. Every break must make at least one
// test fail. If a break is not noticed, the tests are too weak and this script exits with an error.
//
// It uses no extra dependency. Run it from the repo root:  npm run mutation-check -w @muntu/engine
//
// Safety: each file is restored in a `finally` block and on Ctrl+C. If the process is killed hard,
// run `git checkout -- packages/engine/src` to put the source back.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (file) => join(root, 'src', file);
// Run vitest's own entry file with this same Node, so no shell is involved.
const vitestEntry = join(dirname(createRequire(import.meta.url).resolve('vitest/package.json')), 'vitest.mjs');

const mutations = [
  {
    name: '1. rounding: halves round down instead of up',
    file: 'rounding.ts',
    find: 'return (2n * numerator + denominator) / (2n * denominator);',
    replace: 'return (2n * numerator + denominator - 1n) / (2n * denominator);',
  },
  {
    name: '2. ceiling: the contribution ceiling is ignored',
    file: 'contributions.ts',
    find: 'const base = rule.ceiling !== undefined && rule.ceiling < chosen ? rule.ceiling : chosen;',
    replace: 'const base = chosen;',
  },
  {
    name: '3. party split: employee and employer rules are swapped',
    file: 'contributions.ts',
    find: "const rule = contributionRules.find((r) => r.name === name && r.party === party);",
    replace: "const rule = contributionRules.find((r) => r.name === name && r.party !== party);",
  },
  {
    name: '4. deduction cap: the maxDeduction cap is ignored',
    file: 'deductions.ts',
    find: 'let capRemaining = capTotal;',
    replace: 'let capRemaining: bigint | null = null;',
  },
  {
    name: '5. in-force test: effectiveTo is ignored',
    file: 'dates.ts',
    find: 'return rule.effectiveFrom <= day && (rule.effectiveTo === undefined || rule.effectiveTo >= day);',
    replace: 'return rule.effectiveFrom <= day;',
  },
];

function runTests() {
  const dir = mkdtempSync(join(tmpdir(), 'muntu-mutation-'));
  const out = join(dir, 'result.json');
  const r = spawnSync(process.execPath, [vitestEntry, 'run', '--reporter=json', `--outputFile=${out}`], { cwd: root, encoding: 'utf8' });
  let report;
  try {
    report = JSON.parse(readFileSync(out, 'utf8'));
  } catch {
    rmSync(dir, { recursive: true, force: true });
    return { crashed: true, status: r.status, failed: [], total: 0 };
  }
  rmSync(dir, { recursive: true, force: true });
  const failed = [];
  for (const file of report.testResults ?? []) {
    for (const t of file.assertionResults ?? []) {
      if (t.status === 'failed') failed.push(`${file.name.replace(/^.*[\\/]src[\\/]/, 'src/')} > ${t.fullName}`);
    }
    // A file that could not load counts as a failure too.
    if (file.status === 'failed' && (file.assertionResults ?? []).length === 0) failed.push(`${file.name.replace(/^.*[\\/]src[\\/]/, 'src/')} (file failed to run)`);
  }
  return { crashed: false, status: r.status, failed, total: report.numTotalTests ?? 0 };
}

let current = null;
const restoreOnExit = () => {
  if (current) writeFileSync(current.path, current.original);
  current = null;
};
process.on('SIGINT', () => {
  restoreOnExit();
  process.exit(130);
});

// A clean run first, so that a failure under a mutation really comes from the mutation.
console.log('Baseline: running the tests without any change...');
const baseline = runTests();
if (baseline.crashed || baseline.failed.length > 0) {
  console.error(`The tests do not pass without a mutation (${baseline.failed.length} failing). Fix them first.`);
  process.exit(1);
}
console.log(`Baseline passes: ${baseline.total} tests.\n`);

let missed = 0;
const summary = [];
for (const m of mutations) {
  const path = src(m.file);
  const original = readFileSync(path, 'utf8');
  const count = original.split(m.find).length - 1;
  if (count !== 1) {
    console.error(`Cannot apply "${m.name}": the target text appears ${count} times in src/${m.file} (it must appear exactly once).`);
    process.exit(1);
  }
  current = { path, original };
  try {
    writeFileSync(path, original.replace(m.find, () => m.replace));
    console.log(`Applying ${m.name}  (src/${m.file})`);
    const result = runTests();
    const caught = result.crashed || result.failed.length > 0;
    console.log(caught ? `  caught: ${result.failed.length} failing test(s)` : '  NOT CAUGHT: every test still passed');
    for (const name of result.failed.slice(0, 5)) console.log(`    - ${name}`);
    if (result.failed.length > 5) console.log(`    ... and ${result.failed.length - 5} more`);
    summary.push({ name: m.name, caught, failing: result.failed.length, examples: result.failed.slice(0, 3) });
    if (!caught) missed++;
  } finally {
    restoreOnExit();
  }
}

// Make sure the source is back to what it was, then say so.
const after = runTests();
console.log(`\nRestored. Tests after restoring: ${after.failed.length === 0 ? 'all pass' : `${after.failed.length} failing`}.`);
console.log('\nSummary');
for (const s of summary) console.log(`  ${s.caught ? 'caught    ' : 'NOT CAUGHT'}  ${String(s.failing).padStart(3)} failing  ${s.name}`);
if (missed > 0 || after.failed.length > 0) process.exit(1);
