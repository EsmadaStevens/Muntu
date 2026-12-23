import { AuthGate } from '@/components/AuthGate';
import { PayslipScreen } from '@/components/PayslipScreen';

export default async function PayslipPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <AuthGate>
      <PayslipScreen payRunId={id} />
    </AuthGate>
  );
}