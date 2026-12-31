'use client';

import { useRef, useState } from 'react';
import { copy } from '@/lib/copy';
import { useApi } from './Providers';

/**
 * "Try a sample household". The server makes the household and answers once with sign-in details. They are used at once
 * to sign in and then dropped: they live in this function's local variables only, never in state, storage or the page.
 */
export function DemoButton({ onSignedIn }: { onSignedIn: (email: string) => void }) {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const inFlight = useRef(false);
  async function start() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const made = await api.demo.create();
      if (!made.ok) {
        setMessage(made.message);
        return;
      }
      const signedIn = await api.auth.signIn(made.data.email, made.data.password);
      if (!signedIn.ok) {
        setMessage(copy.demo.failed);
        return;
      }
      onSignedIn(signedIn.data.email);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="demo-offer">
      <p>{copy.demo.hint}</p>
      <button type="button" className="secondary" disabled={busy} onClick={() => void start()}>
        {busy ? copy.demo.working : copy.demo.button}
      </button>
      {message ? (
        <p className="error" role="alert">
          {message}
        </p>
      ) : null}
    </section>
  );
}
