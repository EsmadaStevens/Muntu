'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { copy } from '@/lib/copy';
import { AddWorkerForm } from './AddWorkerForm';

/** The add-a-worker page body: the form, and a way back. After saving it goes to the worker list. */
export function AddWorkerScreen() {
  const router = useRouter();
  return (
    <div>
      <AddWorkerForm onSaved={() => router.push('/workers')} />
      <p>
        <Link href="/workers">{copy.addWorker.cancel}</Link>
      </p>
    </div>
  );
}
