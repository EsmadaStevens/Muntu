// demo-household task 1: can server code create a sign-in user, sign it in and delete it, on preview?
//   $env:AWS_REGION='eu-north-1'; node scripts/demo-probe.mjs --confirm preview      (needs `aws login`; the admin API signs for that region)
// The address is under the reserved demo domain, the password is random and kept in memory only, and nothing secret is printed.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createClient } from '@aws-amplifygen3/backend-client-js';
import { createServerAdmin, defaultChainCredentialsProvider } from '@aws-amplifygen3/auth-js/server';

if (!process.argv.includes('--confirm') || process.argv[process.argv.indexOf('--confirm') + 1] !== 'preview') {
  console.error('Refusing to run: pass --confirm preview.');
  process.exit(2);
}
const aws = (args) =>
  new Promise((resolve, reject) =>
    execFile('aws', ['amplifygen3', ...args], { env: { ...process.env, AWS_PAGER: '', CI: 'true' }, timeout: 180_000, windowsHide: true }, (e, out, err) =>
      e ? reject(new Error(String(err || e.message).split('\n')[0])) : resolve(out),
    ),
  );
const info = await aws(['backend', 'info', '--env', 'preview']);
const url = /URL:\s+(\S+)/.exec(info)?.[1];
const key = /Publishable key:\s+(\S+)/.exec(info)?.[1];
if (!url || !key) throw new Error('Could not read the preview backend address.');

const steps = [];
const step = (name, ok, detail = '') => {
  steps.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
};
const email = `demo-${randomBytes(8).toString('hex')}@demo.muntu.invalid`;
const password = randomBytes(24).toString('base64url');
const admin = createServerAdmin({ baseUrl: `${url.replace(/\/$/, '')}/auth`, awsCredentialsProvider: defaultChainCredentialsProvider() });
let userId = null;
try {
  const created = await admin.createUser({ email, password, name: 'Sample household' });
  userId = created.data?.user?.id ?? created.data?.id ?? null;
  step('create a user with the admin API (service role)', !created.error && typeof userId === 'string', created.error ? String(created.error.message ?? created.error.status) : '');

  const client = createClient(url, key);
  const signedIn = await client.auth.signIn.email({ email, password });
  step('sign that user in with its email and password', !signedIn.error && Boolean(signedIn.data?.user), signedIn.error ? String(signedIn.error.message ?? signedIn.error.status) : '');
  const token = signedIn.data?.token ?? null;
  // Finding, not a check: outside a browser the client keeps the session in its own cookie and returns no token, and the browser
  // client keeps its session in localStorage on its own, so a server cannot hand a session to the browser.
  console.log(`NOTE the sign-in returned ${typeof token === 'string' ? 'a token' : 'no token'} to the server`);

  // Findings, not checks: does the backend itself let a signed-in user change the email or the password?
  const auth = client.auth;
  if (typeof auth.changeEmail === 'function') {
    const r = await auth.changeEmail({ newEmail: `demo-${randomBytes(8).toString('hex')}@demo.muntu.invalid` });
    const rows = JSON.parse((await aws(['db', 'query', `select email from auth."user" where id = '${String(userId).replace(/[^A-Za-z0-9_-]/g, '')}'`, '--env', 'preview', '--output', 'json'])).trim() || '[]');
    const now = rows[0]?.email;
    console.log(`NOTE changeEmail: ${r.error ? `refused (${r.error.status ?? ''})` : 'accepted'}; the stored address ${now === undefined ? 'could not be read' : now === email ? 'did not change' : 'changed'}`);
  } else console.log('NOTE changeEmail: not offered by the client');
  if (typeof auth.changePassword === 'function') {
    const r = await auth.changePassword({ currentPassword: password, newPassword: randomBytes(24).toString('base64url') });
    console.log(`NOTE changePassword with the current password: ${r.error ? `refused (${r.error.status ?? ''})` : 'accepted'}`);
    const r2 = await auth.changePassword({ currentPassword: 'wrong-password-123', newPassword: randomBytes(24).toString('base64url') });
    console.log(`NOTE changePassword without the current password: ${r2.error ? 'refused' : 'accepted'}`);
  } else console.log('NOTE changePassword: not offered by the client');

  const own = await client.from('employers').select('id');
  step('the new user reads its own (empty) household list under RLS', !own.error && Array.isArray(own.data) && own.data.length === 0, own.error ? String(own.error.message) : '');
} catch (e) {
  step('no unexpected error', false, e instanceof Error ? e.message : 'failed');
} finally {
  if (userId) {
    const removed = await admin.deleteUser({ userId });
    step('delete the user with the admin API', !removed.error, removed.error ? String(removed.error.message ?? removed.error.status) : '');
    const gone = await admin.getUser({ userId });
    step('the user is gone', Boolean(gone.error) || !gone.data);
    const again = await createClient(url, key).auth.signIn.email({ email, password });
    step('the deleted user can no longer sign in', Boolean(again.error));
  }
}
const failed = steps.filter((s) => !s.ok).length;
console.log(`${steps.length - failed} of ${steps.length} steps passed.`);
process.exit(failed === 0 ? 0 : 1);
