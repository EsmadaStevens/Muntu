import { describe, expect, it } from 'vitest';
import { LAW_ENTRIES } from '@/law/entries';
import { generateStaticParams } from './[id]/page';

describe('the law pages', () => {
  it('has a page for every entry and no other', () => {
    expect(generateStaticParams().map((p) => p.id)).toEqual(LAW_ENTRIES.map((e) => e.id));
  });
});
