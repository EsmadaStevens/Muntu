import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The libraries the browser and the server both use must stay free of React, of Node modules, of the
// server folder and of the clock, so they behave the same in both places.
const FILES = ['canonical.ts', 'payRun.ts', 'advances.ts', 'shareToken.ts', 'whatsapp.ts', 'payRunInput.ts'];

describe('shared libraries', () => {
  for (const name of FILES) {
    const text = readFileSync(join(__dirname, name), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    it(`${name} imports no React, no Node module and no server code`, () => {
      const imports = [...text.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]!);
      for (const i of imports) {
        expect(i, `${name} imports ${i}`).not.toMatch(/^(react|react-dom|next|node:|fs|path|crypto|child_process)(\/|$)/);
        expect(i, `${name} imports ${i}`).not.toMatch(/server/);
      }
    });
    it(`${name} does not read the date or the network`, () => {
      expect(text).not.toMatch(/new Date\(|Date\.now\(|\bfetch\(|process\.env/);
    });
  }
});
