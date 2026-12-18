import { AuthGate } from '@/components/AuthGate';
import { copy } from '@/lib/copy';

export default function Home() {
  return (
    <AuthGate>
      <h1>{copy.dashboard.heading}</h1>
    </AuthGate>
  );
}
