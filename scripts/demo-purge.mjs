// Deletes every sample household on preview now, expired or not: the sign-in users listed in demo_accounts (their
// households go with them), then the rate-limit rows. The same rule as the daily cleanup, without waiting for the end time.
//   $env:AWS_REGION='eu-north-1'; node scripts/demo-purge.mjs --confirm preview
//   ... --confirm production --since 2027-01-01T00:00:00Z     (production: only what was made at or after that time, e.g. by a check)
import { execFile } from 'node:child_process';
import { createServerAdmin, defaultChainCredentialsProvider } from '@aws-amplifygen3/auth-js/server';

const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const ENV = arg('--confirm');
const since = arg('--since');
if (ENV !== 'preview' && ENV !== 'production') {
  console.error('Refusing to run: pass --confirm preview or --confirm production.');
  process.exit(2);
}
if (ENV === 'production' && !(since && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(since))) {
  console.error('Refusing to run on production without --since <YYYY-MM-DDTHH:MM:SSZ>.');
  process.exit(2);
}
const after = (col) => (since ? ` and ${col} >= '${since}'` : '');
const aws = (args) =>
  new Promise((resolve, reject) =>
    execFile('aws', ['amplifygen3', ...args], { env: { ...process.env, AWS_PAGER: '', CI: 'true' }, timeout: 180_000, windowsHide: true }, (e, out, err) =>
      e ? reject(new Error(String(err || e.message).split('\n')[0])) : resolve(out),
    ),
  );
const query = async (sql) => JSON.parse((await aws(['db', 'query', sql, '--env', ENV, '--output', 'json'])).trim() || '[]');
const info = await aws(['backend', 'info', '--env', ENV]);
const url = /URL:\s+(\S+)/.exec(info)?.[1];
if (!url) throw new Error(`Could not read the ${ENV} backend address.`);
const admin = createServerAdmin({ baseUrl: `${url.replace(/\/$/, '')}/auth`, awsCredentialsProvider: defaultChainCredentialsProvider() });

// Never a user who owns a real household.
const users = await query(
  `select d.user_id from public.demo_accounts d where not exists (select 1 from public.employers e where e.owner_id = d.user_id and not e.is_demo)${after('d.created_at')}`,
);
let removed = 0;
for (const u of users) {
  const r = await admin.deleteUser({ userId: String(u.user_id) });
  if (!r.error) removed += 1;
}
await query(`delete from public.demo_slots where true${after('created_at')}`);
const left = (await query('select (select count(*) from public.demo_accounts) as accounts, (select count(*) from public.employers where is_demo) as households, (select count(*) from public.demo_slots) as slots'))[0];
console.log(`Removed ${removed} of ${users.length} sample users. Left: ${left.accounts} accounts, ${left.households} sample households, ${left.slots} rate-limit rows.`);
