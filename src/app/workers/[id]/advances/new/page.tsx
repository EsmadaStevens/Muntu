import { AdvanceNewScreen } from '@/components/AdvanceNewScreen';
import { AuthGate } from '@/components/AuthGate';

export default async function NewAdvancePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <AuthGate>
      <AdvanceNewScreen workerId={id} />
    </AuthGate>
  );
}