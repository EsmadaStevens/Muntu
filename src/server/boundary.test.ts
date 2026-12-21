import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// The server-only boundary (pay-runs R9, design 4.3): the two special clients are built in one file, and
// nothing a browser loads can import server code.
const SRC = join(__dirname, '..');
const files: string[] = [];
const walk = (dir: string) => {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) files.push(full);
  }
};
walk(SRC);
const rel = (f: string) => relative(SRC, f).replace(/\\/g, '/');
const code = (f: string) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('the server-only boundary', () => {
  it('scans the source', () => {
    expect(files.length).toBeGreaterThan(30);
  });

  it('only src/server/clients.ts builds a service or token client', () => {
    for (const f of files) {
      if (rel(f) === 'server/clients.ts') continue;
      expect(code(f), rel(f)).not.toMatch(/awsCredentialsProvider|fromNodeProviderChain|webTokenProvider|credential-providers|createServerAdmin/);
    }
    const clients = code(files.find((f) => rel(f) === 'server/clients.ts')!);
    expect(clients).toMatch(/awsCredentialsProvider/);
    expect(clients).toMatch(/webTokenProvider/);
  });

  it('nothing in components, lib or the browser pages imports server code', () => {
    for (const f of files) {
      const r = rel(f);
      const isServerSide = r.startsWith('server/') || /^app\/api\//.test(r) || /(^|\/)route\.ts$/.test(r) || /(^|\/)actions\.ts$/.test(r);
      if (isServerSide) continue;
      const imports = [...code(f).matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]!);
      for (const i of imports) expect(i, `${r} imports ${i}`).not.toMatch(/(^|\/)server(\/|$)/);
    }
  });

  it('no NEXT_PUBLIC variable carries a secret or the server-only role', () => {
    for (const f of files) expect(code(f), rel(f)).not.toMatch(/NEXT_PUBLIC_[A-Z_]*(SECRET|TOKEN|KEY|CREDENTIAL|SERVICE)/);
  });

  it('server files do not use browser-only APIs', () => {
    for (const f of files.filter((x) => rel(x).startsWith('server/'))) {
      expect(code(f), rel(f)).not.toMatch(/\b(window|document|localStorage|sessionStorage)\b/);
    }
  });
});
