// TEMPORARY. Asks the deployed PREVIEW probe route two questions (pay-runs spikes S1 and S2), then deletes the
// one test user it made. Removed in pay-runs task 6, right after it has been run once.
//
//   node scripts/probe-preview.mjs --confirm preview
//
// It refuses without `--confirm preview` and when the preview and production backend addresses are the same.
// It builds no SQL and touches no table. It prints the email of the test user it created and deleted.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createClient } from '@aws-amplifygen3/backend-client-js';
import { RlsCheckError, assertCanRun, assertConfirmed, parseArgs, testEmail } from './rls-lib.mjs';

const ENV = 'preview';

function awsRaw(args) {
  return new Promise((resolve, reject) => {
    execFile(
      'aws',
      ['amplifygen3', ...args],
      { env: { ...process.env, AWS_PAGER: '', CI: 'true' }, maxBuffer: 16 * 1024 * 1024, timeout: 180_000, windowsHide: true },
      (error, stdout, stderr) => {
        if (error) reject(new Error(`aws amplifygen3 ${args[0]} ${args[1] ?? ''} failed: ${String(stderr || error.message).split('\n')[0]}`.trim()));
        else resolve(stdout);
      },
    );
  });
}

async function lookupBackend(env) {
  const out = await awsRaw(['backend', 'info', '--env', env]);
  const url = /URL:\s+(\S+)/.exec(out)?.[1];
  const key = /Publishable key:\s+(\S+)/.exec(out)?.[1];
  if (!url || !key) throw new RlsCheckError(`Could not read the backend address for ${env}.`);
  return { url, key };
}

async function previewSiteUrl() {
  const out = await awsRaw(['app', 'get']);
  const site = /preview\s+PREVIEW\s+(https:\/\/\S+)/i.exec(out)?.[1];
  if (!site) throw new RlsCheckError('Could not read the preview site address.');
  return site.replace(/\/+$/, '');
}

const word = (step) => (step?.ok ? 'ok' : `FAILED (${step?.reason ?? 'no answer'})`);

async function main() {
  const args = parseArgs(process.argv.slice(2));
  assertConfirmed(args);

  const preview = await lookupBackend('preview');
  const production = await lookupBackend('production');
  assertCanRun({ args, previewUrl: preview.url, productionUrl: production.url });
  const site = await previewSiteUrl();

  let email = null;
  let exitCode = 1;
  try {
    email = testEmail(randomBytes(8).toString('hex'));
    const secret = randomBytes(18).toString('base64url');
    const client = createClient(preview.url, preview.key);
    const up = await client.auth.signUp.email({ email, password: secret, name: 'probe user' });
    if (up.error) throw new Error('Sign-up of the test user failed.');
    const signedIn = await client.auth.signIn.email({ email, password: secret });
    if (signedIn.error) throw new Error('Sign-in of the test user failed.');

    // S2 starts here: a short-lived JWT from the session.
    const minted = await client.auth.token();
    const jwt = minted?.data?.token;
    if (minted?.error || typeof jwt !== 'string') {
      console.log('S2 (the browser can get a token): FAILED (auth.token() gave no token)');
      return;
    }
    console.log('S2a (the browser can get a token): ok');

    const response = await fetch(`${site}/api/internal/probe`, { headers: { authorization: `Bearer ${jwt}` }, cache: 'no-store' });
    if (response.status !== 200) {
      console.log(`The probe route answered ${response.status}. Is the preview deployed with it?`);
      return;
    }
    const answer = await response.json();
    console.log(`S2 (the server accepts that token and acts as the user): ${word(answer.user)}`);
    console.log(`S1 (the server can act as the server-only role): ${word(answer.admin)}`);
    exitCode = answer.user?.ok && answer.admin?.ok ? 0 : 1;
  } finally {
    if (email) {
      try {
        await awsRaw(['backend', 'user', 'delete', '--env', ENV, '--email', email, '--yes']);
        console.log(`Test user created and deleted: ${email}`);
      } catch {
        console.log(`CLEANUP FAILED: delete the test user ${email} by hand.`);
        exitCode = 1;
      }
    }
    process.exitCode = exitCode;
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : 'The probe could not start.');
  process.exitCode = 1;
});
