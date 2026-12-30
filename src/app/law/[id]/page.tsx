import { notFound } from 'next/navigation';
import { LawEntryView } from '@/components/LawEntryView';
import { LawShell } from '@/components/LawShell';
import { LAW_ENTRIES } from '@/law/entries';
import { entryById } from '@/lib/law';

// Rendered on request, not prerendered: prerendering every section made one hosting route rule longer than the edge serves.
// The page still reads nothing from the server: the text is in the bundle.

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
