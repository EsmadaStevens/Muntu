import { AddWorkerScreen } from '@/components/AddWorkerScreen';
import { AuthGate } from '@/components/AuthGate';

export default function NewWorkerPage() {
  return (
    <AuthGate>
      <AddWorkerScreen />
    </AuthGate>
  );
}
