import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const code = readFileSync(join(__dirname, 'route.ts'), 'utf8');

describe('POST /api/demo', () => {
  it('has a POST handler and nothing else, so any other method is refused', () => {
    expect(code).toMatch(/export async function POST\(/);
    expect(code).not.toMatch(/export (async )?function (GET|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/);
  });
  it('is never cached', async () => {
    const { DEMO_HEADERS } = await import('./route');
    expect(DEMO_HEADERS['Cache-Control']).toBe('no-store');
    expect(code).toContain('headers: DEMO_HEADERS');
    expect(code).toContain("dynamic = 'force-dynamic'");
  });
  it('writes nothing to the log itself, and never reads the request body', () => {
    expect(code).not.toMatch(/console\./);
    expect(code).not.toMatch(/request\.(json|text|formData|body)/);
  });
});
