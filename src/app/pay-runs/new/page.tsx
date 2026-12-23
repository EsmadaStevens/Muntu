import { AuthGate } from '@/components/AuthGate';
import { PayRunScreen } from '@/components/PayRunScreen';

/** The pay-run form. `?worker=<id>&month=<YYYY-MM>` are optional. */
export default async function NewPayRunPage({ searchParams }: { searchParams: Promise<{ worker?: string | string[]; month?: string | string[] }> }) {
  const query = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : null);
  const worker = one(query.worker);
  const month = one(query.month);
  return (
    <AuthGate>
      <PayRunScreen workerId={worker && /^[0-9a-f-]{36}$/i.test(worker) ? worker : null} month={month && /^\d{4}-\d{2}(-01)?$/.test(month) ? month : null} />
    </AuthGate>
  );
}