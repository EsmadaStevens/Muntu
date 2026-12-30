import { notFound } from 'next/navigation';
import { LawEntryView } from '@/components/LawEntryView';
import { LawShell } from '@/components/LawShell';
import { LAW_ENTRIES } from '@/law/entries';
import { entryById } from '@/lib/law';

export const dynamicParams = false;

export function generateStaticParams() {
  return LAW_ENTRIES.map((e) => ({ id: e.id }));
}

export default async function LawEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const entry = entryById(LAW_ENTRIES, id);
  if (!entry) notFound();
  return (
    <LawShell>
      <LawEntryView entry={entry} />
    </LawShell>
  );
}
