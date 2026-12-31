'use client';

import { useRef, useState, type FormEvent } from 'react';
import { copy } from '@/lib/copy';
import { DemoButton } from './DemoButton';
import { Field } from './Field';
import { useApi } from './Providers';

type Mode = 'sign-in' | 'sign-up';

/** Sign in, or create an account and sign in. Messages are plain sentences from `copy.ts`. */
export function SignInForm({ onSignedIn, offerDemo = false }: { onSignedIn: (email: string) => void; offerDemo?: boolean }) {
  const api = useApi();
  const [mode, setMode] = useState<Mode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setBusy(true);
    try {
      const trimmed = email.trim();
      const result = mode === 'sign-up' ? await api.auth.signUp(trimmed, password) : await api.auth.signIn(trimmed, password);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      onSignedIn(result.data.email);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const signingUp = mode === 'sign-up';
  return (
    <div>
    <form onSubmit={onSubmit}>
      <h2>{signingUp ? copy.signIn.signUpHeading : copy.signIn.signInHeading}</h2>
      <Field id="email" label={copy.signIn.email}>
        {(aria) => (
          <input {...aria} name="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        )}
      </Field>
      <Field id="password" label={copy.signIn.password}>
        {(aria) => (
          <input
            {...aria}
            name="password"
            type="password"
            autoComplete={signingUp ? 'new-password' : 'current-password'}
            minLength={8}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
      </Field>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="row">
        <button type="submit" disabled={busy}>
          {busy ? copy.signIn.working : signingUp ? copy.signIn.signUpButton : copy.signIn.signInButton}
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setError(null);
            setMode(signingUp ? 'sign-in' : 'sign-up');
          }}
        >
          {signingUp ? copy.signIn.switchToSignIn : copy.signIn.switchToSignUp}
        </button>
      </div>
    </form>
      {offerDemo ? <DemoButton onSignedIn={onSignedIn} /> : null}
    </div>
  );
}
