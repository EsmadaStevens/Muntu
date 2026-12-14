// Keep-alive check for the Amplify backend. Run by .github/workflows/keep-alive.yml.
// It signs in as a dedicated test user, which makes an authenticated call that
// reaches the backend's database. Any error exits non-zero, so the workflow run
// fails and GitHub emails the repository owner. A paused backend serves nothing,
// so it fails here too.
//
// For now the check is the sign-in alone. Once the household tables are on production, add an
// authenticated Data API read after sign-in, for example:
//   const { error } = await backend.from('employers').select('id').limit(1);
import { createClient } from '@aws-amplifygen3/backend-client-js';

function required(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing ${name}.`);
    process.exit(1);
  }
  return value;
}

const backend = createClient(
  required('AMPLIFY_BACKEND_URL'),
  required('AMPLIFY_BACKEND_PUBLISHABLE_KEY'),
);

const signIn = await backend.auth.signIn.email({
  email: required('KEEPALIVE_EMAIL'),
  password: required('KEEPALIVE_PASSWORD'),
});
if (signIn.error) {
  // Print the status and code only. Never print credentials or tokens.
  console.error(`Sign-in failed: status ${signIn.error.status}, code ${signIn.error.code}.`);
  process.exit(1);
}

const { data, error } = await backend.auth.getSession();
if (error || !data?.session) {
  console.error('Session check failed after sign-in.');
  process.exit(1);
}

await backend.auth.signOut();
console.log('Backend is reachable and sign-in works.');
