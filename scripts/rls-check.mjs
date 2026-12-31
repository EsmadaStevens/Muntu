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
  ROUTE_HEADERS,
  cspProblems,
  demoSql,
  DEFAULT_PREVIEW_SITE,
  assertConfirmed,
  hashToken,
  listChecks,
  operatorSql,
  parseArgs,
  payRunSql,
  routeUrl,
  summarize,
  testEmail,
  tokenFromBytes,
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
/** A Data API call that changed nothing: an error, or no row came back (row level security filtered it out). */
function unchanged(response, what) {
  must(response.error || (Array.isArray(response.data) && response.data.length === 0), `${what} changed a row`);
}
/** An operator statement that must fail. */
async function mustFail(run, what) {
  let failed = false;
  try {
    await run();
  } catch {
    failed = true;
  }
  must(failed, `${what} was allowed`);
}

/** A Data API call that must have been refused. */
function refused(response, what) {
  must(response.error, `${what} was allowed`);
}

const START = '2026-06-15';

/** add_worker_v2 takes the guard flag as well. */
const workerArgsV2 = (overrides = {}) => ({ ...workerArgs(), p_is_guard: false, ...overrides });

/** add_worker_v3 takes the transport answer (SI 49 paragraph 6) as well. */
const workerArgsV3 = (overrides = {}) => ({ ...workerArgsV2(), p_lives_beyond_3km_no_transport: 'unsure', ...overrides });
const finaliseArgs = (workerId) => ({
  p_worker_id: workerId,
  p_month: '2026-06-01',
  p_basic_ngwee: 130000,
  p_other_pay: [],
  p_holidays_worked: [],
  p_other_deductions: [],
  p_payment_reference: null,
  p_advances_taken_in: [],
  p_result: { gross: 130000 },
  p_rules_used: [],
  p_rule_ids_used: [],
  p_employer_name: 'RLS check household',
  p_worker_name: 'RLS check worker',
  p_worker_role: 'Cook',
});

const DRAFT = { month: '2026-06-01', basic_ngwee: 130000, other_pay: [], holidays_worked: [], other_deductions: [], payment_reference: 'RLS check' };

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
      must(rows.length === TABLES.length, 'Not all of the tables were found');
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
      refused(await B.client.rpc('add_worker_v2', workerArgsV2({ p_is_guard: true })), 'B calling add_worker_v2 without a household');
      refused(await B.client.rpc('add_worker_v3', workerArgsV3()), 'B calling add_worker_v3 without a household');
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
      // add_worker_v2 also takes the guard flag, and writes it.
      const guard = got(await A.client.rpc('add_worker_v2', workerArgsV2({ p_name: 'RLS check guard', p_is_guard: true })), 'add_worker_v2');
      must(got(await rls('workers').select('is_guard').eq('id', guard).single(), 'Reading the guard flag').is_guard === true, 'add_worker_v2 did not write the guard flag');
      refused(await A.client.rpc('add_worker_v2', workerArgsV2({ p_basic_ngwee: -1 })), 'add_worker_v2 with a negative pay');
      // The transport answer (SI 49 paragraph 6): add_worker_v2 leaves it 'unsure', add_worker_v3 writes it, only yes, no or unsure are allowed,
      // A can change it on A's own worker, and B cannot.
      const answer = async (id) => got(await rls('workers').select('lives_beyond_3km_no_transport').eq('id', id).single(), 'Reading the transport answer').lives_beyond_3km_no_transport;
      must((await answer(guard)) === 'unsure', 'add_worker_v2 did not leave the transport answer as unsure');
      const far = got(await A.client.rpc('add_worker_v3', workerArgsV3({ p_name: 'RLS check far', p_lives_beyond_3km_no_transport: 'yes' })), 'add_worker_v3');
      must((await answer(far)) === 'yes', 'add_worker_v3 did not write the transport answer');
      const near = got(await A.client.rpc('add_worker_v3', workerArgsV3({ p_name: 'RLS check near' })), 'add_worker_v3 with the default');
      must((await answer(near)) === 'unsure', 'add_worker_v3 did not default the transport answer to unsure');
      refused(await A.client.rpc('add_worker_v3', workerArgsV3({ p_lives_beyond_3km_no_transport: 'maybe' })), 'add_worker_v3 with a bad transport answer');
      got(await rls('workers').update({ lives_beyond_3km_no_transport: 'no' }).eq('id', far).select('id'), 'A changing the transport answer');
      must((await answer(far)) === 'no', 'A changing the transport answer did not stick');
      refused(await rls('workers').update({ lives_beyond_3km_no_transport: 'sometimes' }).eq('id', far).select('id'), 'A setting a bad transport answer');
      unchanged(await B.client.from('workers').update({ lives_beyond_3km_no_transport: 'yes' }).eq('id', far).select('id'), "B changing the transport answer of A's worker");
      must((await answer(far)) === 'no', "B changed the transport answer of A's worker");
      // The role and the guard flag are changed together by the app (edit worker), and both are allowed on A's own worker only.
      got(await rls('workers').update({ role: 'Guard or watchperson', is_guard: true, napsa_registered: false, worker_type: 'shortTerm' }).eq('id', far).select('id'), 'A editing the role, guard flag, NAPSA answer and job type together');
      unchanged(await B.client.from('workers').update({ role: 'x', is_guard: true }).eq('id', far).select('id'), "B editing A's worker");
    });


    // 11b: advances.
    await check('advances-rls', async () => {
      const adv = got(await rls('advances').insert({ worker_id: ctx.wA, amount_ngwee: 50000, date_given: '2026-06-20', note: 'RLS check' }).select('id').single(), 'A logging an advance').id;
      must(got(await rls('advances').select('id'), 'A reading advances').length === 1, 'A should see exactly one advance');
      must(got(await B.client.from('advances').select('id'), 'B reading advances').length === 0, 'B can read an advance of A');
      refused(await B.client.from('advances').insert({ worker_id: ctx.wA, amount_ngwee: 1, date_given: '2026-06-20' }), "B logging an advance for A's worker");
      unchanged(await B.client.from('advances').update({ acknowledged_on: '2026-06-21' }).eq('id', adv).select('id'), "B confirming A's advance");
      unchanged(await B.client.from('advances').delete().eq('id', adv).select('id'), "B deleting A's advance");
      refused(await rls('advances').insert({ worker_id: ctx.wA, amount_ngwee: 1, date_given: '2999-01-01' }), 'A logging an advance dated in the future');
      refused(await rls('advances').insert({ worker_id: ctx.wA, amount_ngwee: 0, date_given: '2026-06-20' }), 'A logging an advance of zero');
      refused(await rls('advances').update({ amount_ngwee: 1 }).eq('id', adv), 'A changing the amount of an advance');
      got(await rls('advances').update({ acknowledged_on: '2026-06-21' }).eq('id', adv).select('id'), 'A confirming the advance');
      refused(await rls('advances').update({ acknowledged_on: '2026-06-22' }).eq('id', adv), 'A confirming the advance a second time');
      unchanged(await rls('advances').delete().eq('id', adv).select('id'), 'A deleting an advance');
      const counts = (await operator(payRunSql.counts(ids.empA)))[0];
      must(Number(counts.advances) === 1, 'The advance is not there exactly once');
    });

    // 11c: drafts.
    await check('pay-run-drafts', async () => {
      const run = got(await rls('pay_runs').insert({ worker_id: ctx.wA, ...DRAFT }).select('id').single(), 'A saving a draft').id;
      got(await rls('pay_runs').update({ basic_ngwee: 140000, payment_reference: 'RLS check 2' }).eq('id', run).select('id'), 'A editing the draft');
      refused(await rls('pay_runs').insert({ worker_id: ctx.wA, ...DRAFT, month: '2026-07-01', status: 'final' }), 'A inserting a final pay run');
      refused(await rls('pay_runs').insert({ worker_id: ctx.wA, ...DRAFT, month: '2026-07-01', result: { gross: 1 } }), 'A inserting a result');
      refused(await rls('pay_runs').insert({ worker_id: ctx.wA, ...DRAFT, month: '2026-07-02' }), 'A inserting a month that is not the first of a month');
      for (const patch of [{ status: 'final' }, { result: { gross: 1 } }, { rules_used: [] }, { rule_ids_used: [] }, { advances_taken_in: [] }, { worker_name: 'x' }, { employer_name: 'x' }, { finalised_at: '2026-06-30T00:00:00Z' }, { month: '2026-08-01' }]) {
        refused(await rls('pay_runs').update(patch).eq('id', run), `A writing ${Object.keys(patch)[0]}`);
      }
      refused(await B.client.from('pay_runs').insert({ worker_id: ctx.wA, ...DRAFT, month: '2026-09-01' }), "B saving a draft for A's worker");
      must(got(await B.client.from('pay_runs').select('id'), 'B reading pay runs').length === 0, 'B can read a pay run of A');
      unchanged(await B.client.from('pay_runs').update({ basic_ngwee: 1 }).eq('id', run).select('id'), "B editing A's draft");
      unchanged(await B.client.from('pay_runs').delete().eq('id', run).select('id'), "B deleting A's draft");
      must(got(await rls('pay_runs').delete().eq('id', run).select('id'), 'A deleting the draft').length === 1, 'The draft was not deleted');
    });

    // 11d: only the server can finalise.
    await check('finalise-server-only', async () => {
      refused(await A.client.rpc('finalise_pay_run', finaliseArgs(ctx.wA)), 'A calling finalise_pay_run');
      refused(await ctx.anon.rpc('finalise_pay_run', finaliseArgs(ctx.wA)), 'A signed-out call of finalise_pay_run');
      const counts = (await operator(payRunSql.counts(ids.empA)))[0];
      must(Number(counts.pay_runs) === 0, 'A pay run was made by a user');
    });

    // 11e: the frozen rule, as the user.
    await check('frozen-as-user', async () => {
      const rows = await operator(payRunSql.finalise(ctx.wA2, '2026-06-01'));
      ctx.finalRun = rows[0]?.id;
      must(ctx.finalRun, 'The operator could not make a final pay run');
      const before = await operator(payRunSql.runSnapshot(ctx.finalRun));
      const seen = got(await rls('pay_runs').select('id,status').eq('id', ctx.finalRun), 'A reading the final pay run');
      must(seen.length === 1 && seen[0].status === 'final', 'A should see the final pay run');
      must(got(await B.client.from('pay_runs').select('id').eq('id', ctx.finalRun), 'B reading the final pay run').length === 0, 'B can read a final pay run of A');
      for (const who of [A.client, B.client]) {
        unchanged(await who.from('pay_runs').update({ basic_ngwee: 1 }).eq('id', ctx.finalRun).select('id'), 'A user changing a final pay run');
        unchanged(await who.from('pay_runs').delete().eq('id', ctx.finalRun).select('id'), 'A user deleting a final pay run');
      }
      unchanged(await rls('pay_runs').update({ status: 'draft' }).eq('id', ctx.finalRun).select('id'), 'A turning a final pay run back into a draft');
      must(same(await operator(payRunSql.runSnapshot(ctx.finalRun)), before), 'The final pay run changed');
    });

    // 11f: the frozen rule, as the operator.
    await check('frozen-as-operator', async () => {
      const before = await operator(payRunSql.runSnapshot(ctx.finalRun));
      await mustFail(() => operator(payRunSql.frozenUpdate(ctx.finalRun)), 'The operator changing a final pay run');
      await mustFail(() => operator(payRunSql.frozenDelete(ctx.finalRun)), 'The operator deleting a final pay run');
      must(same(await operator(payRunSql.runSnapshot(ctx.finalRun)), before), 'The final pay run changed or was deleted');
    });

    // 11b2: advance terms and cancelling.
    await check('advance-terms-and-cancel', async () => {
      const make = async (extra = {}) =>
        got(await rls('advances').insert({ worker_id: ctx.wA, amount_ngwee: 50000, date_given: '2026-06-20', note: 'RLS terms', ...extra }).select('id').single(), 'A logging an advance').id;
      refused(await rls('advances').insert({ worker_id: ctx.wA, amount_ngwee: 50000, date_given: '2026-06-20', repay_per_month_ngwee: 50001 }), 'A agreeing a repayment above the advance');
      refused(await rls('advances').insert({ worker_id: ctx.wA, amount_ngwee: 50000, date_given: '2026-06-20', repay_per_month_ngwee: 0 }), 'A agreeing a repayment of zero');
      refused(await rls('advances').insert({ worker_id: ctx.wA, amount_ngwee: 50000, date_given: '2026-06-20', cancelled_at: '2026-06-21T00:00:00Z' }), 'A logging an advance already cancelled');
      const a = await make({ repay_per_month_ngwee: 10000 });
      const read = async (id) => got(await rls('advances').select('repay_per_month_ngwee,cancelled_at,acknowledged_on').eq('id', id).single(), 'A reading the advance');
      must((await read(a)).repay_per_month_ngwee === 10000, 'The agreed repayment was not stored');
      // B can change nothing.
      unchanged(await B.client.from('advances').update({ repay_per_month_ngwee: 1 }).eq('id', a).select('id'), "B changing A's terms");
      unchanged(await B.client.from('advances').update({ cancelled_at: new Date().toISOString() }).eq('id', a).select('id'), "B cancelling A's advance");
      // A can change the terms while nothing is deducted, and clear them.
      got(await rls('advances').update({ repay_per_month_ngwee: 20000 }).eq('id', a).select('id'), 'A changing the terms');
      got(await rls('advances').update({ repay_per_month_ngwee: null }).eq('id', a).select('id'), 'A clearing the terms');
      refused(await rls('advances').update({ repay_per_month_ngwee: 60000 }).eq('id', a), 'A agreeing a repayment above the advance');
      refused(await rls('advances').update({ amount_ngwee: 1 }).eq('id', a), 'A changing the amount');
      // After a deduction: terms and cancelling are refused.
      const deducted = await operator(payRunSql.finaliseWithAdvance(ctx.wA, '2026-07-01', a, 10000));
      must(deducted[0]?.id, 'The operator could not make a pay run with a deduction');
      ctx.deductedRun = deducted[0].id;
      refused(await rls('advances').update({ repay_per_month_ngwee: 5000 }).eq('id', a), 'A changing the terms after a deduction');
      refused(await rls('advances').update({ cancelled_at: new Date().toISOString() }).eq('id', a), 'A cancelling after a deduction');
      must((await read(a)).cancelled_at === null, 'The advance was cancelled after a deduction');
      // A confirmed advance cannot be cancelled.
      const b = await make();
      got(await rls('advances').update({ acknowledged_on: '2026-06-21' }).eq('id', b).select('id'), 'A confirming the advance');
      refused(await rls('advances').update({ cancelled_at: new Date().toISOString() }).eq('id', b), 'A cancelling a confirmed advance');
      // An unconfirmed advance with nothing deducted can be cancelled, once, and then never changes.
      const c = await make({ repay_per_month_ngwee: 10000 });
      got(await rls('advances').update({ cancelled_at: '1999-01-01T00:00:00Z' }).eq('id', c).select('id'), 'A cancelling an advance');
      const cancelled = (await read(c)).cancelled_at;
      must(cancelled && !String(cancelled).startsWith('1999'), 'The database did not set the cancel time itself');
      refused(await rls('advances').update({ cancelled_at: null }).eq('id', c), 'A undoing a cancel');
      refused(await rls('advances').update({ cancelled_at: new Date().toISOString() }).eq('id', c), 'A cancelling a second time');
      refused(await rls('advances').update({ repay_per_month_ngwee: 5000 }).eq('id', c), 'A changing the terms of a cancelled advance');
      refused(await rls('advances').update({ acknowledged_on: '2026-06-22' }).eq('id', c), 'A confirming a cancelled advance');
      must(String((await read(c)).cancelled_at) === String(cancelled), 'The cancel time moved');
    });

    // 11g: share links.
    await check('share-limit-and-revoke', async () => {
      const make = () => {
        const token = tokenFromBytes(randomBytes(32));
        return { token, hash: hashToken(token) };
      };
      const made = [];
      for (let i = 0; i < 5; i += 1) {
        const m = make();
        made.push(got(await rls('payslip_shares').insert({ pay_run_id: ctx.finalRun, token_hash: m.hash }).select('id').single(), `A making link ${i + 1}`).id);
      }
      refused(await rls('payslip_shares').insert({ pay_run_id: ctx.finalRun, token_hash: make().hash }), 'A making a sixth active link');
      const draft = got(await rls('pay_runs').insert({ worker_id: ctx.wA, ...DRAFT }).select('id').single(), 'A saving a draft').id;
      refused(await rls('payslip_shares').insert({ pay_run_id: draft, token_hash: make().hash }), 'A making a link for a draft');
      got(await rls('pay_runs').delete().eq('id', draft).select('id'), 'A deleting the draft');
      refused(await rls('payslip_shares').insert({ pay_run_id: ctx.finalRun, token_hash: 'not a hash' }), 'A storing something that is not a hash');
      must(got(await B.client.from('payslip_shares').select('id'), 'B reading links').length === 0, 'B can read a link of A');
      refused(await B.client.from('payslip_shares').insert({ pay_run_id: ctx.finalRun, token_hash: make().hash }), "B making a link for A's pay run");
      unchanged(await B.client.from('payslip_shares').update({ revoked_at: new Date().toISOString() }).eq('id', made[0]).select('id'), "B turning off A's link");
      refused(await rls('payslip_shares').update({ expires_at: '2999-01-01T00:00:00Z' }).eq('id', made[0]), 'A changing the expiry of a link');
      unchanged(await rls('payslip_shares').delete().eq('id', made[0]).select('id'), 'A deleting a link');
      got(await rls('payslip_shares').update({ revoked_at: new Date().toISOString() }).eq('id', made[0]).select('id'), 'A turning off a link');
      refused(await rls('payslip_shares').update({ revoked_at: null }).eq('id', made[0]), 'A turning a link back on');
      refused(await rls('payslip_shares').update({ revoked_at: new Date().toISOString() }).eq('id', made[0]), 'A turning a link off twice');
      got(await rls('payslip_shares').insert({ pay_run_id: ctx.finalRun, token_hash: make().hash }).select('id').single(), 'A making a link after one was turned off');
    });

    // 11h: the deployed route, on the preview site.
    await check('public-route', async () => {
      const site = process.env.RLS_PREVIEW_SITE || DEFAULT_PREVIEW_SITE;
      ctx.site = site;
      const rows = await operator(payRunSql.finalise(ctx.wA, '2026-06-01'));
      const runId = rows[0]?.id;
      must(runId, 'The operator could not make a final pay run for the route check');
      const fresh = () => {
        const token = tokenFromBytes(randomBytes(32));
        return { token, hash: hashToken(token) };
      };
      const good = fresh();
      const expired = fresh();
      const revoked = fresh();
      await operator(payRunSql.insertShare(runId, good.hash, 'active'));
      await operator(payRunSql.insertShare(runId, expired.hash, 'expired'));
      await operator(payRunSql.insertShare(runId, revoked.hash, 'revoked'));
      const get = async (token) => {
        const r = await fetch(routeUrl(site, token), { redirect: 'manual' });
        return { status: r.status, headers: r.headers, body: await r.text() };
      };
      const ok = await get(good.token);
      must(ok.status === 200, `A good link answered ${ok.status}`);
      must(ok.body.includes('Employer-signed record') && ok.body.includes('RLS check worker'), 'A good link did not show the payslip');
      must(ok.body.includes('Calculated with the rates in force for June 2026.') && !ok.body.includes('Rules used'), 'The payslip does not show the one line about the rates, or still lists the rules');
      must(ok.body.includes('Employer signature') && ok.body.includes('print-only'), 'The payslip has no signature lines');
      const answers = [ok, await get(expired.token), await get(revoked.token), await get(fresh().token)];
      for (const a of answers) for (const [name, value] of Object.entries(ROUTE_HEADERS)) must(a.headers.get(name) === value, `The ${name} header was ${a.headers.get(name)}`);
      for (const a of answers) {
        const problems = cspProblems(a.headers.get('content-security-policy'));
        must(problems.length === 0, `The Content-Security-Policy is not strict: ${problems.join('; ')}`);
      }
      const bad = answers.slice(1);
      for (const a of bad) must(a.status === 404, `A link that is not available answered ${a.status}`);
      must(new Set(bad.map((a) => a.body)).size === 1, 'The pages for a wrong, expired and revoked link are not identical');
      must(!bad[0].body.includes('RLS check worker'), 'A link that is not available showed the payslip');
      const malformed = await fetch(`${site}/payslip/short`, { redirect: 'manual' });
      must(malformed.status === 404 && (await malformed.text()) === bad[0].body, 'A malformed link did not give the same 404');
    });

    // 12: cascades, as the user.
    // 11i: sample households.
    await check('demo-households', async () => {
      const hash = 'a'.repeat(64);
      for (const [who, label] of [[A.client, 'A'], [ctx.anon, 'a signed-out request']]) {
        refused(await who.rpc('claim_demo_slot', { p_ip_hash: hash }), `${label} calling claim_demo_slot`);
        refused(await who.rpc('create_demo_household', { p_owner_id: ctx.userAId, p_today: '2026-12-31' }), `${label} calling create_demo_household`);
        refused(await who.from('demo_slots').select('id'), `${label} reading demo_slots`);
        refused(await who.from('demo_accounts').select('user_id'), `${label} reading demo_accounts`);
        refused(await who.from('demo_slots').insert({ ip_hash: hash }), `${label} writing demo_slots`);
      }
      must((await operator(demoSql.userGrants())).length === 0, 'A user or anon has a grant on a sample-household table');
      const flags = await operator(demoSql.rlsFlags());
      must(flags.length === 2 && flags.every((r) => isTrue(r.relrowsecurity)), 'Row level security is not on for both sample-household tables');
      // A sample household for a new user C, made the way the server makes it.
      const C = await newUser('user C');
      const cId = (await operator(operatorSql.userIdByEmail(C.email)))[0]?.id;
      must(cId, 'Could not look up user C');
      must((await operator(demoSql.create(cId))).length === 1, 'create_demo_household made nothing');
      const emp = got(await C.client.from('employers').select('id,is_demo,expires_at,display_name'), 'C reading its household');
      must(emp.length === 1 && isTrue(emp[0].is_demo) && emp[0].display_name === 'Sample household (made-up data)', 'C does not see one sample household');
      const hours = (Date.parse(emp[0].expires_at) - Date.now()) / 3_600_000;
      must(hours > 23.5 && hours <= 24.1, `The sample household ends in ${hours.toFixed(2)} hours, not 24`);
      const workers = got(await C.client.from('workers').select('id,name'), 'C reading its workers');
      must(workers.length === 2 && workers.every((w) => / Sample$/.test(w.name)), 'The sample workers are not the two made-up ones');
      const advs = got(await C.client.from('advances').select('id,acknowledged_on'), 'C reading its advances');
      must(advs.length === 2 && advs.filter((a) => a.acknowledged_on === null).length === 1, 'There is not one confirmed and one open advance');
      must(got(await B.client.from('workers').select('id').in('id', workers.map((w) => w.id)), 'B reading the sample workers').length === 0, 'B can read the sample household');
      refused(await C.client.from('employers').update({ is_demo: false }).eq('id', emp[0].id), 'C turning its sample household into a real one');
      refused(await C.client.from('employers').update({ expires_at: null }).eq('id', emp[0].id), 'C removing the end of its sample household');
      // A link never outlives the sample household, and stops when it ends.
      const run = (await operator(payRunSql.finalise(workers[0].id, '2026-06-01')))[0]?.id;
      must(run, 'The operator could not make a final pay run in the sample household');
      const token = tokenFromBytes(randomBytes(32));
      const share = got(await C.client.from('payslip_shares').insert({ pay_run_id: run, token_hash: hashToken(token) }).select('expires_at').single(), 'C making a link');
      must(Date.parse(share.expires_at) <= Date.parse(emp[0].expires_at) + 1000, 'A link of a sample household outlives it');
      const site = ctx.site;
      must(site, 'The preview site is not known (the public-route check did not run)');
      const open = await fetch(routeUrl(site, token), { redirect: 'manual' });
      must(open.status === 200, `The link of a sample household answered ${open.status} before it ended`);
      await operator(operatorSql.employerExpiry(emp[0].id, 'past'));
      must(got(await C.client.from('workers').select('id'), 'C reading after the end').length === 0, 'C still reads its sample household after it ended');
      const closed = await fetch(routeUrl(site, token), { redirect: 'manual' });
      must(closed.status === 404, `The link of an ended sample household answered ${closed.status}`);
      // Removing the user (what the daily cleanup does) removes the household and its demo_accounts row.
      await awsRaw(['backend', 'user', 'delete', '--env', ENV, '--email', C.email, '--yes']);
      ids.deletedEmails = [...(ids.deletedEmails ?? []), C.email];
      const left = (await operator(demoSql.leftovers(cId, emp[0].id)))[0];
      must(Number(left.accounts) + Number(left.employers) + Number(left.workers) === 0, 'Removing the sample user left rows behind');
    });
    await check('cascades', async () => {
      const tmp = got(
        await rls('workers').insert({ employer_id: ids.empA, name: 'RLS temp worker', role: 'Cook', worker_type: 'regular', start_date: START }).select('id').single(),
        'Creating a temporary worker',
      ).id;
      got(await rls('pay_changes').insert({ worker_id: tmp, effective_month: '2026-06-01', basic_ngwee: 1 }), 'Creating its pay change');
      const before = (await operator(operatorSql.counts(ids.empA)))[0];
      const owned = (await operator(payRunSql.ids(ids.empA)))[0];
      const runIds = String(owned.runs).split(',').filter(Boolean);
      const advanceIds = String(owned.advances).split(',').filter(Boolean);
      must(runIds.length >= 1 && advanceIds.length >= 1, 'There were no pay runs or advances to prove the cascade with');
      got(await rls('workers').delete().eq('id', tmp).select('id'), 'Deleting the worker');
      const afterWorker = (await operator(operatorSql.counts(ids.empA)))[0];
      must(Number(afterWorker.workers) === Number(before.workers) - 1 && Number(afterWorker.pay_changes) === Number(before.pay_changes) - 1, 'Deleting a worker did not delete its pay change');
      got(await rls('employers').delete().eq('id', ids.empA).select('id'), 'Deleting the household');
      const gone = (await operator(operatorSql.counts(ids.empA)))[0];
      must(Number(gone.employers) === 0 && Number(gone.workers) === 0 && Number(gone.pay_changes) === 0, 'Deleting the household left workers or pay changes');
      const goneRuns = (await operator(payRunSql.remaining(runIds, advanceIds)))[0];
      must(Number(goneRuns.advances) === 0 && Number(goneRuns.pay_runs) === 0 && Number(goneRuns.shares) === 0, 'Deleting the household left advances, final pay runs or share links');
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
      if ((isB && ids.userBDeleted) || ids.deletedEmails?.includes(email)) {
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
