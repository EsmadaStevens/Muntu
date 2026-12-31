import { AuthGate } from '@/components/AuthGate';
import { Dashboard } from '@/components/Dashboard';

// Read at request time: the sample-household button is offered only when the server has its setting.
export const dynamic = 'force-dynamic';

export default function Home() {
  return (
    <AuthGate offerDemo={(process.env.DEMO_IP_SALT ?? '').length >= 16}>
      <Dashboard />
    </AuthGate>
  );
}
