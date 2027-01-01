// demo-household: a check of the deployed sample-household route.
//   $env:AWS_REGION='eu-north-1'; node scripts/demo-smoke.mjs --confirm preview        (needs `aws login`)
//   $env:AWS_REGION='eu-north-1'; node scripts/demo-smoke.mjs --confirm production     (the same check on the live site)
// It makes sample households from this machine until the rate limit refuses one, checks each one as its user would see it,
// then deletes every user it made and the rate-limit rows made while it ran. Sign-in details stay in memory and are
// never printed.
import { execFile } from 'node:child_process';
import { createClient } from '@aws-amplifygen3/backend-client-js';
import { createServerAdmin, defaultChainCredentialsProvider } from '@aws-amplifygen3/auth-js/server';

const ENV = process.argv[process.argv.indexOf('--confirm') + 1];
if (!process.argv.includes('--confirm') || (ENV !== 'preview' && ENV !== 'production')) {
  console.error('Refusing to run: pass --confirm preview or --confirm production.');
  process.exit(2);
}
const SITE = ENV === 'production' ? 'https://muntu.amplify.app' : process.env.DEMO_PREVIEW_SITE || 'https://preview-cmti--muntu.amplify.app';
const aws = (args) =>
  new Promise((resolve, reject) =>
    execFile('aws', ['amplifygen3', ...args], { env: { ...process.env, AWS_PAGER: '', CI: 'true' }, timeout: 180_000, windowsHide: true }, (e, out, err) =>
      e ? reject(new Error(String(err || e.message).split('\n')[0])) : resolve(out),
    ),
  );
const info = await aws(['backend', 'info', '--env', ENV]);
const url = /URL:\s+(\S+)/.exec(info)?.[1];
const key = /Publishable key:\s+(\S+)/.exec(info)?.[1];
if (!url || !key) throw new Error(`Could not read the ${ENV} backend address.`);
const started = JSON.parse((await aws(['db', 'query', 'select now() as t', '--env', ENV, '--output', 'json'])).trim())[0].t;
const admin = createServerAdmin({ baseUrl: `${url.replace(/\/$/, '')}/auth`, awsCredentialsProvider: defaultChainCredentialsProvider() });

const results = [];
const step = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
};
const post = (headers = {}) => fetch(`${SITE}/api/demo`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: '{}', redirect: 'manual' });
const made = [];

try {
  const home = await (await fetch(`${SITE}/`)).text();
  step('the home page offers the sample-household button', home.includes('offerDemo') && home.includes('true'));

  const get = await fetch(`${SITE}/api/demo`, { redirect: 'manual' });
  step('GET is refused', get.status === 405, String(get.status));
  const noOrigin = await post();
  step('a POST with no Origin is refused', noOrigin.status === 403, String(noOrigin.status));
  const foreign = await post({ origin: 'https://evil.example' });
  step('a POST from another site is refused', foreign.status === 403, String(foreign.status));
  step('a refusal is not cached either', foreign.headers.get('cache-control') === 'no-store');

  let limited = null;
  for (let i = 0; i < 5 && limited === null; i += 1) {
    const r = await post({ origin: SITE });
    if (r.status === 429) {
      limited = { n: i, body: await r.json() };
      break;
    }
    const body = await r.json();
    if (r.status !== 201) {
      step(`sample ${i + 1} was made`, false, `status ${r.status}`);
      break;
    }
    made.push(body.email);
    step(`sample ${i + 1}: 201, not cached`, r.headers.get('cache-control') === 'no-store');
    step(`sample ${i + 1}: an unguessable address and a long password`, /^demo-[0-9a-f]{32}@demo\.muntu\.invalid$/.test(body.email) && typeof body.password === 'string' && body.password.length >= 32);
    const client = createClient(url, key);
    const signedIn = await client.auth.signIn.email({ email: body.email, password: body.password });
    step(`sample ${i + 1}: the details sign in`, !signedIn.error);
    const emp = await client.from('employers').select('is_demo,expires_at,display_name');
    const hours = emp.data?.[0] ? (Date.parse(emp.data[0].expires_at) - Date.now()) / 3_600_000 : 0;
    step(`sample ${i + 1}: one sample household that ends in 24 hours`, emp.data?.length === 1 && emp.data[0].is_demo === true && emp.data[0].display_name === 'Sample household (made-up data)' && hours > 23.5 && hours <= 24.1);
    const workers = await client.from('workers').select('name,lives_beyond_3km_no_transport,napsa_registered');
    step(`sample ${i + 1}: two made-up workers`, workers.data?.length === 2 && workers.data.every((w) => / Sample$/.test(w.name)));
    const runs = await client.from('pay_runs').select('month,status,employer_name');
    step(`sample ${i + 1}: four final pay runs with the sample name`, runs.data?.length === 4 && runs.data.every((p) => p.status === 'final' && p.employer_name === 'Sample household (made-up data)'));
    const advs = await client.from('advances').select('acknowledged_on');
    step(`sample ${i + 1}: one confirmed and one open advance`, advs.data?.length === 2 && advs.data.filter((a) => a.acknowledged_on === null).length === 1);
  }
  step('the rate limit refuses the fourth in an hour from one address', limited !== null && limited.n === 3, limited ? `refused at number ${limited.n + 1}` : 'never refused');
  step('the refusal is the plain sentence', limited?.body?.message === 'Too many sample households were made just now. Please try again later.');
} catch (e) {
  step('no unexpected error', false, e instanceof Error ? e.message : 'failed');
} finally {
  for (const email of made) {
    const rows = JSON.parse((await aws(['db', 'query', `select id from auth."user" where email = '${email.replace(/[^a-z0-9@.-]/g, '')}'`, '--env', ENV, '--output', 'json'])).trim() || '[]');
    const id = rows[0]?.id;
    const removed = id ? await admin.deleteUser({ userId: id }) : { error: 'no id' };
    step('removed a sample user this check made', !removed.error);
  }
  await aws(['db', 'query', `delete from public.demo_slots where created_at >= '${String(started).replace(/[^0-9 :.+\-T]/g, '')}'`, '--env', ENV, '--output', 'json']);
  console.log('Removed the rate-limit rows made while the check ran.');
}
const failed = results.filter((ok) => !ok).length;
console.log(`${results.length - failed} of ${results.length} steps passed.`);
process.exit(failed === 0 ? 0 : 1);
