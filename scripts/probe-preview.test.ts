import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const text = readFileSync(join(__dirname, 'probe-preview.mjs'), 'utf8');
const code = text.replace(/\/\/.*$/gm, '');

describe('the temporary probe script', () => {
  it('is marked temporary', () => {
    expect(text).toContain('TEMPORARY');
  });
  it('checks --confirm preview and the production difference before signing anyone up', () => {
    expect(code).toMatch(/assertConfirmed\(args\)/);
    expect(code).toMatch(/assertCanRun\(/);
    expect(code.indexOf('assertCanRun(')).toBeLessThan(code.indexOf('signUp.email'));
    expect(code.indexOf('assertConfirmed(args)')).toBeLessThan(code.indexOf('lookupBackend(\'preview\')'));
  });
  it('mentions the production environment only to prove it differs from preview', () => {
    for (const line of code.split('\n').filter((l) => /production/i.test(l))) {
      expect(line, line).toMatch(/lookupBackend|productionUrl|production\.url/i);
    }
  });
  it('runs the CLI with an argument list, never through a shell string, and builds no SQL', () => {
    expect(code).toMatch(/execFile\(/);
    expect(code).not.toMatch(/(^|[^.\w])exec\(|execSync\(|shell\s*:\s*true/);
    expect(code).not.toMatch(/operatorSql|\bselect\b|\binsert\b|\bupdate\b|\bdelete\b\s+from|db['"],\s*['"]query/i);
  });
  it('deletes its one test user in a finally block, and prints its email', () => {
    expect(code).toMatch(/finally\s*\{/);
    expect(code).toMatch(/backend['"],\s*['"]user['"],\s*['"]delete/);
    expect(code).toMatch(/Test user created and deleted/);
    expect(code).toMatch(/process\.exitCode\s*=/);
  });
  it('never prints a password, a token or the key', () => {
    // Words in a message are fine. A secret value is not: no variable that holds one is ever printed.
    expect(code).not.toMatch(/console\.\w+\(\s*(secret|jwt|minted|preview\.key|production\.key)\b/);
    for (const line of code.split('\n').filter((l) => /console\./.test(l))) {
      expect(line, line).not.toMatch(/\$\{\s*(secret|jwt|minted|preview\.key|production\.key)\b/);
    }
  });
  it('sends the token only to the preview site\'s probe route', () => {
    expect(code).toMatch(/\/api\/internal\/probe/);
    expect([...code.matchAll(/fetch\(/g)]).toHaveLength(1);
  });
});
