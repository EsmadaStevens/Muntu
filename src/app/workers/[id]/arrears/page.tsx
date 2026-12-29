import { ArrearsScreen } from '@/components/ArrearsScreen';
import { AuthGate } from '@/components/AuthGate';

export default async function ArrearsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <AuthGate>
      <ArrearsScreen workerId={id} />
    </AuthGate>
  );
}