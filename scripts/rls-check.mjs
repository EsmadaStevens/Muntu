// Row level security check on the PREVIEW environment.
//
//   npm run test:rls -- --confirm preview     runs the checks (needs `aws login` and a go-ahead)
//   npm run test:rls -- --list                prints the checks and does nothing else
//
// It signs up two test users, proves that one cannot see or change the other's rows, checks the
// grants and columns, and deletes everything it made. It refuses to run without `--confirm
// preview`, and refuses when the preview and production backend addresses are the same.
// It is not part of `npm test`. See README.md.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createClient } from '@aws-amplifygen3/backend-client-js';
import {
  RlsCheckError,
  TABLES,
  TABLE_COLUMNS,
  assertCanRun,
  assertConfirmed,
  listChecks,
  operatorSql,
  parseArgs,
  summarize,
  testEmail,
} from './rls-lib.mjs';

const ENV = 'preview';

/** Runs `aws amplifygen3 ...` with an argument list (never a shell string) and returns its output. */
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

/** Finds a backend address and its client key. The key is used in memory only and never printed. */
async function lookupBackend(env) {
  const out = await awsRaw(['backend', 'info', '--env', env]);
  const url = /URL:\s+(\S+)/.exec(out)?.[1];
  const key = /Publishable key:\s+(\S+)/.exec(out)?.[1];
  if (!url || !key) throw new RlsCheckError(`Could not read the backend address for ${env}.`);
  return { url, key };
}

/** Runs one operator SQL statement on preview and returns its rows. */
async function operator(statement) {
  const out = await awsRaw(['db', 'query', statement, '--env', ENV, '--output', 'json']);
  const text = out.trim();
  if (text === '') return [];
  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : [];
}

const isTrue = (v) => v === true || v === 't' || v === 'true';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function must(condition, message) {
  if (!condition) throw new Error(message);
}

/** A Data API call that must have succeeded. Returns its data. */
function got(response, what) {
  must(!response.error, `${what} was refused (${response.status ?? '?'})`);
  return response.data;
}
/** A Data API call that must have been refused. */
function refused(response, what) {
  must(response.error, `${what} was allowed`);
}

const START = '2026-06-15';

const workerArgs = (overrides = {}) => ({
  p_name: 'RLS check worker',
  p_role: 'Cook',
  p_worker_type: 'regular',
  p_start_date: START,
  p_napsa_registered: null,
  p_effective_month: '2026-06-01',
  p_basic_ngwee: 130000,
  p_transport_ngwee: 0,
  p_housing_ngwee: 0,
  p_meals_ngwee: 0,
  p_other_allowance_ngwee: 0,
  ...overrides,
});

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: npm run test:rls -- --confirm preview | --list');
    return;
  }
  if (args.list) {
    console.log(listChecks().join('\n'));
    return;
  }
  assertConfirmed(args);

  const preview = await lookupBackend('preview');
  const production = await lookupBackend('production');
  assertCanRun({ args, previewUrl: preview.url, productionUrl: production.url });

  const results = [];
  const cleanup = [];
  const emails = [];
  const ids = { empA: null, empB: null, userBDeleted: false };
  const ctx = {};

  const check = async (id, fn) => {
    try {
      const detail = await fn();
      results.push({ id, status: 'PASS', ...(detail ? { detail } : {}) });
    } catch (e) {
      results.push({ id, status: 'FAIL', detail: e instanceof Error ? e.message : 'failed' });
    }
  };

  try {
    // ---- Set-up: two users, each with its own client. Passwords are random and kept in memory only.
    const newUser = async (label) => {
      const email = testEmail(randomBytes(8).toString('hex'));
      const secret = randomBytes(18).toString('base64url');
      const client = createClient(preview.url, preview.key);
      const up = await client.auth.signUp.email({ email, password: secret, name: label });
      must(!up.error, `Sign-up of ${label} failed`);
      emails.push(email);
      const inn = await client.auth.signIn.email({ email, password: secret });
      must(!inn.error && inn.data?.user, `Sign-in of ${label} failed`);
      return { client, email };
    };

    let A;
    let B;
    try {
      A = await newUser('user A');
      B = await newUser('user B');
      ctx.anon = createClient(preview.url, preview.key);
      const idRows = await operator(operatorSql.userIdByEmail(A.email));
      ctx.userAId = idRows[0]?.id;
      must(ctx.userAId, 'Could not look up user A');
    } catch (e) {
      results.push({ id: 'set-up', status: 'FAIL', detail: e instanceof Error ? e.message : 'failed' });
      throw e;
    }

    const rls = (table) => A.client.from(table);

    // 1 to 3: structure, read by the operator.
    await check('rls-enabled', async () => {
      const rows = await operator(operatorSql.rlsFlags());
      must(rows.length === TABLES.length, 'Not all three tables were found');
      for (const r of rows) must(isTrue(r.relrowsecurity), `${r.relname} has row level security off`);
    });
    await check('no-anon-grants', async () => {
      const rows = await operator(operatorSql.anonGrants());
      must(rows.length === 0, `anon or PUBLIC has ${rows.length} grant(s) on the three tables`);
    });
    await check('columns-exact', async () => {
      const rows = await operator(operatorSql.columns());
      for (const table of TABLES) {
        const have = rows.filter((r) => r.table_name === table).map((r) => r.column_name);
        must(same(have, TABLE_COLUMNS[table]), `${table} has unexpected columns`);
      }
    });

    // 4: A's own rows, made directly and through add_worker.
    await check('a-sees-own-rows', async () => {
      const emp = got(await rls('employers').insert({ employer_type: 'household' }).select('id').single(), 'Creating the household');
      ids.empA = emp.id;
      ctx.wA = got(
        await rls('workers').insert({ employer_id: ids.empA, name: 'RLS check worker', role: 'Cook', worker_type: 'regular', start_date: START, napsa_registered: null }).select('id').single(),
        'Creating the worker',
      ).id;
      ctx.pA = got(
        await rls('pay_changes').insert({ worker_id: ctx.wA, effective_month: '2026-06-01', basic_ngwee: 130000 }).select('id').single(),
        'Creating the pay change',
      ).id;
      ctx.wA2 = got(await A.client.rpc('add_worker', workerArgs()), 'add_worker');
      must(typeof ctx.wA2 === 'string', 'add_worker returned no id');
      must(got(await rls('employers').select('id'), 'Reading employers').length === 1, 'A should see exactly one household');
      must(got(await rls('workers').select('id'), 'Reading workers').length === 2, 'A should see two workers');
      must(got(await rls('pay_changes').select('id'), 'Reading pay changes').length === 2, 'A should see two pay changes');
    });
    must(ids.empA, 'User A has no household, so the other checks cannot run.');

    // 5: B reads nothing.
    await check('b-reads-nothing', async () => {
      for (const table of TABLES) {
        const rows = got(await B.client.from(table).select('id'), `B reading ${table}`);
        must(rows.length === 0, `B can read ${rows.length} row(s) in ${table}`);
      }
    });

    // 6: B cannot change A's rows.
    await check('b-cannot-change', async () => {
      const before = await operator(operatorSql.snapshot(ids.empA));
      const beforeCounts = await operator(operatorSql.counts(ids.empA));
      const results2 = [
        await B.client.from('workers').update({ name: 'changed by B' }).eq('id', ctx.wA).select('id'),
        await B.client.from('pay_changes').update({ basic_ngwee: 1 }).eq('id', ctx.pA).select('id'),
        await B.client.from('employers').update({ employer_type: 'business' }).eq('id', ids.empA).select('id'),
        await B.client.from('workers').delete().eq('id', ctx.wA).select('id'),
        await B.client.from('pay_changes').delete().eq('id', ctx.pA).select('id'),
        await B.client.from('employers').delete().eq('id', ids.empA).select('id'),
      ];
      for (const r of results2) must(r.error || (Array.isArray(r.data) && r.data.length === 0), 'B changed a row of A');
      must(same(await operator(operatorSql.snapshot(ids.empA)), before), "A's rows changed");
      must(same(await operator(operatorSql.counts(ids.empA)), beforeCounts), "A's row counts changed");
    });

    // 7: B cannot insert under A.
    await check('b-cannot-insert', async () => {
      refused(await B.client.from('workers').insert({ employer_id: ids.empA, name: 'x', role: 'x', worker_type: 'regular', start_date: START }), 'B inserting a worker under A');
      refused(await B.client.from('pay_changes').insert({ worker_id: ctx.wA, effective_month: '2026-07-01', basic_ngwee: 1 }), "B inserting a pay change under A's worker");
      refused(await B.client.from('employers').insert({ employer_type: 'household', owner_id: ctx.userAId }), "B inserting an employer with A's owner_id");
      refused(await B.client.rpc('add_worker', workerArgs()), 'B calling add_worker without a household');
    });

    // 8: signed out.
    await check('signed-out-refused', async () => {
      for (const table of TABLES) refused(await ctx.anon.from(table).select('id'), `A signed-out read of ${table}`);
      refused(await ctx.anon.from('employers').insert({ employer_type: 'household' }), 'A signed-out insert');
    });

    // 9: protected columns and the one-household rule.
    await check('a-cannot-set-protected', async () => {
      refused(await rls('employers').insert({ employer_type: 'household', is_demo: true, expires_at: '2099-01-01T00:00:00Z' }), 'A setting is_demo and expires_at on insert');
      refused(await rls('employers').update({ expires_at: '2099-01-01T00:00:00Z' }).eq('id', ids.empA), 'A setting expires_at');
      refused(await rls('employers').update({ is_demo: true }).eq('id', ids.empA), 'A setting is_demo');
      refused(await rls('employers').insert({ employer_type: 'household' }), 'A creating a second household');
      const row = (await operator(operatorSql.employerById(ids.empA)))[0];
      must(row && !isTrue(row.is_demo) && (row.expires_at === null || row.expires_at === undefined), 'The household was changed');
    });

    // 10: an expired household hides itself.
    await check('expired-household-hidden', async () => {
      await operator(operatorSql.employerExpiry(ids.empA, 'past'));
      try {
        must(got(await rls('employers').select('id'), 'Reading employers').length === 0, 'An expired household is still visible');
        must(got(await rls('workers').select('id'), 'Reading workers').length === 0, 'Workers of an expired household are still visible');
        must(got(await rls('pay_changes').select('id'), 'Reading pay changes').length === 0, 'Pay changes of an expired household are still visible');
      } finally {
        await operator(operatorSql.employerExpiry(ids.empA, 'clear'));
      }
      must(got(await rls('employers').select('id'), 'Reading employers again').length === 1, 'The household did not come back after the expiry was cleared');
    });

    // 11: add_worker is all or nothing.
    await check('add-worker-atomic', async () => {
      const counts = async () => (await operator(operatorSql.counts(ids.empA)))[0];
      const start = await counts();
      refused(await A.client.rpc('add_worker', workerArgs({ p_basic_ngwee: -1 })), 'add_worker with a negative pay');
      must(same(await counts(), start), 'A bad pay left a row behind');
      refused(await A.client.rpc('add_worker', workerArgs({ p_effective_month: '2026-05-01' })), 'add_worker with pay before the start month');
      must(same(await counts(), start), 'A pay before the start month left a row behind');
      got(await A.client.rpc('add_worker', workerArgs({ p_name: 'RLS check worker 3' })), 'add_worker');
      const end = await counts();
      must(Number(end.workers) === Number(start.workers) + 1 && Number(end.pay_changes) === Number(start.pay_changes) + 1, 'add_worker did not create one worker and one pay change together');
    });

    // 12: cascades, as the user.
    await check('cascades', async () => {
      const tmp = got(
        await rls('workers').insert({ employer_id: ids.empA, name: 'RLS temp worker', role: 'Cook', worker_type: 'regular', start_date: START }).select('id').single(),
        'Creating a temporary worker',
      ).id;
      got(await rls('pay_changes').insert({ worker_id: tmp, effective_month: '2026-06-01', basic_ngwee: 1 }), 'Creating its pay change');
      const before = (await operator(operatorSql.counts(ids.empA)))[0];
      got(await rls('workers').delete().eq('id', tmp).select('id'), 'Deleting the worker');
      const afterWorker = (await operator(operatorSql.counts(ids.empA)))[0];
      must(Number(afterWorker.workers) === Number(before.workers) - 1 && Number(afterWorker.pay_changes) === Number(before.pay_changes) - 1, 'Deleting a worker did not delete its pay change');
      got(await rls('employers').delete().eq('id', ids.empA).select('id'), 'Deleting the household');
      const gone = (await operator(operatorSql.counts(ids.empA)))[0];
      must(Number(gone.employers) === 0 && Number(gone.workers) === 0 && Number(gone.pay_changes) === 0, 'Deleting the household left workers or pay changes');
    });

    // 13: deleting a sign-in user removes that user's rows (done by the operator CLI).
    await check('user-delete-cascade', async () => {
      const emp = got(await B.client.from('employers').insert({ employer_type: 'household' }).select('id').single(), 'B creating a household').id;
      ids.empB = emp;
      const w = got(await B.client.from('workers').insert({ employer_id: emp, name: 'RLS check worker B', role: 'Cook', worker_type: 'regular', start_date: START }).select('id').single(), 'B creating a worker').id;
      got(await B.client.from('pay_changes').insert({ worker_id: w, effective_month: '2026-06-01', basic_ngwee: 1 }), 'B creating a pay change');
      const before = (await operator(operatorSql.counts(emp)))[0];
      must(Number(before.employers) === 1 && Number(before.workers) === 1 && Number(before.pay_changes) === 1, 'The rows of user B were not there to delete');
      await awsRaw(['backend', 'user', 'delete', '--env', ENV, '--email', B.email, '--yes']);
      ids.userBDeleted = true;
      const after = (await operator(operatorSql.counts(emp)))[0];
      must(Number(after.employers) === 0 && Number(after.workers) === 0 && Number(after.pay_changes) === 0, 'Deleting the user left rows behind');
    });

    // 14: platform lint.
    await check('lint', async () => {
      await awsRaw(['db', 'lint', '--level', 'error', '--fail-on', 'error', '--env', ENV]);
    });
  } catch (e) {
    if (e instanceof RlsCheckError) throw e;
    // A set-up failure is already in the results. Anything else is reported too.
    if (!results.some((r) => r.status === 'FAIL')) results.push({ id: 'run', status: 'FAIL', detail: e instanceof Error ? e.message : 'failed' });
  } finally {
    // Delete every test row by its key, then both users. Each step is reported.
    const step = async (what, fn) => {
      try {
        await fn();
        cleanup.push({ what, ok: true });
      } catch (e) {
        cleanup.push({ what, ok: false, detail: e instanceof Error ? e.message : 'failed' });
      }
    };
    for (const [label, id] of [['household A', ids.empA], ['household B', ids.empB]]) {
      if (id) await step(`rows of ${label}`, async () => {
        await operator(operatorSql.deleteEmployer(id));
        const left = (await operator(operatorSql.counts(id)))[0];
        must(Number(left.employers) + Number(left.workers) + Number(left.pay_changes) === 0, 'rows are still there');
      });
    }
    for (const email of emails) {
      const isB = email === emails[1];
      if (isB && ids.userBDeleted) {
        cleanup.push({ what: `user ${email}`, ok: true, detail: 'already deleted by the user-delete check' });
        continue;
      }
      await step(`user ${email}`, async () => {
        await awsRaw(['backend', 'user', 'delete', '--env', ENV, '--email', email, '--yes']);
      });
    }
    const { exitCode, lines } = summarize(results, cleanup, emails);
    console.log(lines.join('\n'));
    process.exitCode = exitCode;
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : 'The check could not start.');
  process.exitCode = 1;
});
