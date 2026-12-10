'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { backend } from '@/lib/backend';

type Mode = 'sign-in' | 'sign-up';

function messageFor(code: string | undefined, status: number | undefined): string {
  if (status === 0) return 'We cannot reach the server. Check your connection and try again.';
  switch (code) {
    case 'INVALID_EMAIL_OR_PASSWORD':
      return 'The email or password is not right.';
    case 'PASSWORD_TOO_SHORT':
      return 'The password must be at least 8 characters.';
    case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL':
      return 'An account with this email already exists. Try signing in.';
    default:
      return 'Something went wrong. Please try again.';
  }
}

export default function SignIn() {
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('sign-in');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    backend()
      .auth.getSession()
      .then(({ data }) => {
        if (!cancelled) setEmail(data?.session?.user?.email ?? null);
      })
      .catch(() => {
        if (!cancelled) setError('We cannot reach the server. Check your connection and try again.');
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const form = new FormData(e.currentTarget);
    const emailValue = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');
    try {
      if (mode === 'sign-up') {
        const signUp = await backend().auth.signUp.email({
          email: emailValue,
          password,
          name: emailValue,
        });
        if (signUp.error) {
          setError(messageFor(signUp.error.code, signUp.error.status));
          return;
        }
      }
      const signIn = await backend().auth.signIn.email({ email: emailValue, password });
      if (signIn.error) {
        setError(messageFor(signIn.error.code, signIn.error.status));
        return;
      }
      setEmail(signIn.data?.session?.user?.email ?? emailValue);
    } finally {
      setBusy(false);
    }
  }

  async function onSignOut() {
    await backend().auth.signOut();
    setEmail(null);
  }

  if (checking) return <p>Checking sign-in…</p>;

  if (email) {
    return (
      <section>
        <p>You are signed in as {email}.</p>
        <button type="button" onClick={onSignOut}>
          Sign out
        </button>
      </section>
    );
  }

  return (
    <form onSubmit={onSubmit}>
      <h2>{mode === 'sign-in' ? 'Sign in' : 'Create an account'}</h2>
      <label className="field">
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label className="field">
        Password
        <input
          name="password"
          type="password"
          autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
          minLength={8}
          required
        />
      </label>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={busy}>
        {mode === 'sign-in' ? 'Sign in' : 'Create account'}
      </button>{' '}
      <button
        type="button"
        onClick={() => {
          setError(null);
          setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in');
        }}
      >
        {mode === 'sign-in' ? 'Create an account' : 'I already have an account'}
      </button>
    </form>
  );
}
