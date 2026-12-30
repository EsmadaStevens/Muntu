import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LAW_ENTRIES } from '@/law/entries';
import { entryById } from '@/lib/law';

describe('the law pages', () => {
  it('finds every entry by the id in its address, and nothing for an unknown one', () => {
    for (const e of LAW_ENTRIES) expect(entryById(LAW_ENTRIES, e.id)).toBe(e);
    expect(entryById(LAW_ENTRIES, 'act-2019-s999')).toBeUndefined();
  });
  it('renders a section on request instead of prerendering every one (a long prerender list breaks the hosting route rules)', () => {
    const code = readFileSync(join(__dirname, '[id]', 'page.tsx'), 'utf8');
    expect(code).not.toMatch(/generateStaticParams/);
    expect(code).toContain('notFound()');
  });
});
