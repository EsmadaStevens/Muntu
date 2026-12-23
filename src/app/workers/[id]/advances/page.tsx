import { AdvancesScreen } from '@/components/AdvancesScreen';
import { AuthGate } from '@/components/AuthGate';

export default async function AdvancesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <AuthGate>
      <AdvancesScreen workerId={id} />
    </AuthGate>
  );
}