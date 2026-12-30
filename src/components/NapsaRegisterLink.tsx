import Link from 'next/link';
import { copy } from '@/lib/copy';

/** Under the NAPSA question: a link to How to register, shown only while the answer is "No" or "Not sure". */
export function NapsaRegisterLink({ answer }: { answer: 'yes' | 'no' | 'unsure' }) {
  if (answer === 'yes') return null;
  return (
    <p className="no-print">
      <Link href="/law/register#napsa">{copy.law.register.workerCardLink}</Link>
    </p>
  );
}
