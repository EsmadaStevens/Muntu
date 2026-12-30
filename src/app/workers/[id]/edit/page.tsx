import { AuthGate } from '@/components/AuthGate';
import { EditWorkerScreen } from '@/components/EditWorkerScreen';

export default async function EditWorkerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <AuthGate>
      <EditWorkerScreen workerId={id} />
    </AuthGate>
  );
}
