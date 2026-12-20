import { AuthGate } from '@/components/AuthGate';
import { WorkerList } from '@/components/WorkerList';

export default function WorkersPage() {
  return (
    <AuthGate>
      <WorkerList />
    </AuthGate>
  );
}
