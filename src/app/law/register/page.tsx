import { LawShell } from '@/components/LawShell';
import { RegisterGuide } from '@/components/RegisterGuide';

export const metadata = { title: 'How to register | Muntu' };

export default function RegisterPage() {
  return (
    <LawShell>
      <RegisterGuide />
    </LawShell>
  );
}
