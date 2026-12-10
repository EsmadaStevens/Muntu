import { Authenticator } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';

export default function App() {
  return (
    <main className="page">
      <h1>Muntu</h1>
      <p>Employ your worker legally and fairly. Sign in to start.</p>
      <Authenticator>
        {({ signOut, user }) => (
          <section>
            <p>You are signed in as {user?.signInDetails?.loginId}.</p>
            <button type="button" onClick={signOut}>
              Sign out
            </button>
          </section>
        )}
      </Authenticator>
    </main>
  );
}
