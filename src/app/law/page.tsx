import { LawIndex } from '@/components/LawIndex';
import { LawShell } from '@/components/LawShell';
import { LAW_ENTRIES, LAW_QUESTIONS } from '@/law/entries';

export const metadata = { title: 'The law | Muntu' };

export default function LawPage() {
  return (
    <LawShell>
      <LawIndex entries={LAW_ENTRIES} questions={LAW_QUESTIONS} />
    </LawShell>
  );
}
