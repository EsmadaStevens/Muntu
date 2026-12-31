import { AuthGate } from '@/components/AuthGate';
import { PayOverview } from '@/components/PayOverview';

export default function PayPage() {
  return (
    <AuthGate>
      <PayOverview />
    </AuthGate>
  );
}
