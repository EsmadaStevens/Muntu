import Link from 'next/link';
import { copy } from '@/lib/copy';

/** Where each link in the app goes in the law guide. The section pages are `/law/<entry id>`; the NAPSA note is on How to register. */
export const LAW_LINKS = {
  holidayPay: '/law/act-2019-s75',
  advances: '/law/act-2019-s68',
  napsa: '/law/register#napsa',
} as const;

/** A plain link from a screen to the law guide. It hides on paper. */
export function LawLink({ to }: { to: keyof typeof LAW_LINKS }) {
  return (
    <p className="no-print">
      <Link href={LAW_LINKS[to]}>{copy.law.links[to]}</Link>
    </p>
  );
}
