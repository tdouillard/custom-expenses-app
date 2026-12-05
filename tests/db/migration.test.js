/* Migration test on a real Postgres (PLAN.md phase 5): the guard, a fresh install, the move of an existing
   database into schema `expenses`, row security per app_access, and the rollback.

   Runs only when TEST_DATABASE_URL is set (otherwise the suite is skipped). It DROPS and recreates the schemas
   public, expenses, ciam, auth, storage and backups, so it refuses any host but a local one.
   Example, with a throwaway Postgres 15 on port 54329:
     TEST_DATABASE_URL=postgres://postgres@localhost:54329/postgres npm run test:db
   The stubs (tests/db/stub.sql) stand in for Supabase's auth and storage. ciam.sql, shared.sql and admin.sql are copies of the
   platform files (applied in that order, as setup-db.js does). */
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const read = (...parts) => readFileSync(join(...parts), 'utf8');
const URL_ = process.env.TEST_DATABASE_URL;
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const APP_TABLES = ['members', 'events', 'event_access', 'expenses', 'settlements'];
const ANA = '00000000-0000-4000-8000-000000000001';
const BEN = '00000000-0000-4000-8000-000000000002';
const MAX = '00000000-0000-4000-8000-000000000003';

const SAMPLE = `
  insert into auth.users (id, email) values
    ('${ANA}', 'ana@example.com'), ('${BEN}', 'ben@example.com'), ('${MAX}', 'max@example.com');
  update public.profiles set name = 'Ana' where id = '${ANA}';
  update public.profiles set name = 'Ben' where id = '${BEN}';
  update public.profiles set name = 'Max', is_admin = true where id = '${MAX}';
  insert into public.members (name, user_id) values ('Ana', '${ANA}'), ('Ben', '${BEN}'), ('Max', '${MAX}');
  insert into public.events (id, name, date, recipients) values
    ('e1', 'Trip', '2024-05-01', '["Ana","Ben"]'), ('e2', 'Party', '2024-06-01', '[]');
  insert into public.event_access (event_id, user_id) values ('e1', '${ANA}'), ('e2', '${BEN}');
  insert into public.expenses (id, event_id, data) values
    ('x1', 'e1', '{"label":"Hotel","amount":100,"paidBy":"Ana"}'),
    ('x2', 'e2', '{"label":"Cake","amount":20,"paidBy":"Ben"}'),
    ('x3', 'e2', '{"label":"Music","amount":40,"paidBy":"Ben"}');
  insert into public.settlements (id, data) values
    ('s1', '{"from":"Ben","to":"Ana","amount":30}'), ('s2', '{"from":"Ana","to":"Ben","amount":5}');
`;

describe('expenses schema on a real Postgres', { skip: URL_ ? false : 'TEST_DATABASE_URL is not set (throwaway local database)' }, () => {
  let db;

  before(async () => {
    const host = new URL(URL_).hostname;
    if (!LOCAL_HOSTS.includes(host)) throw new Error(`refusing to reset ${host}: point TEST_DATABASE_URL at a local throwaway database`);
    db = new pg.Client({ connectionString: URL_ });
    await db.connect();
  });

  after(async () => { await db?.end(); });

  const rows = async (sql) => (await db.query(sql)).rows;
  const count = async (table) => (await rows(`select count(*)::int as n from ${table}`))[0].n;
  const admins = async () => (await rows('select count(*)::int as n from public.profiles where is_admin'))[0].n;
  const countsIn = async (schema) => {
    const out = {};
    for (const t of APP_TABLES) out[t] = await count(`${schema}.${t}`); // one query at a time on this client
    return out;
  };
  const locationsOf = async () => rows(`
    select table_schema, table_name from information_schema.tables
    where table_schema in ('public', 'expenses') and table_name in ('members', 'events', 'event_access', 'expenses', 'settlements')
    order by 2, 1`);

  /* Runs `statements` as an authenticated request whose token claims are `claims`, then rolls everything back.
     Returns the rows of the last statement. */
  async function as(claims, ...statements) {
    await db.query('begin');
    try {
      await db.query('set local role authenticated');
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      let last = [];
      for (const sql of statements) last = (await db.query(sql)).rows;
      return last;
    } finally {
      await db.query('rollback');
    }
  }

  /* Token claims as the platform hook would write them for this user (ciam.resolve_access). */
  async function claimsFor(userId) {
    const [{ app_access }] = await rows(`select ciam.resolve_access('${userId}') as app_access`);
    return { sub: userId, role: 'authenticated', app_access };
  }

  async function reset() {
    await db.query('drop schema if exists expenses, ciam, backups, storage, auth, public cascade; create schema public;');
  }

  /* Stub + the platform files. `shared` = false stops after ciam.sql (shared.sql is applied later in the upgrade test). */
  async function withPlatform({ shared = true } = {}) {
    await reset();
    await db.query(read(here, 'stub.sql'));
    await db.query(read(here, 'ciam.sql'));
    if (shared) {
      await db.query(read(here, 'shared.sql'));
      await db.query(read(here, 'admin.sql'));
    }
  }

  test('the schema refuses to run before the platform identity schema is applied', async () => {
    await reset();
    await db.query(read(here, 'stub.sql'));
    await assert.rejects(db.query(read(root, 'supabase', 'schema.sql')), /apply the platform identity schema first/);
  });

  test('the schema also refuses to run before the platform shared schema (profiles, delete_my_account)', async () => {
    await withPlatform({ shared: false });
    await assert.rejects(db.query(read(root, 'supabase', 'schema.sql')), /apply the platform shared schema first/);
    // An old public.delete_my_account() (previous version, no ciam) does not count either.
    await db.query(read(here, 'fixtures', 'schema-v1.sql'));
    await assert.rejects(db.query(read(root, 'supabase', 'schema.sql')), /apply the platform shared schema first/);
  });

  test('fresh database: tables are created in expenses, and the file is safe to run twice', async () => {
    await withPlatform();
    await db.query(read(root, 'supabase', 'schema.sql'));
    await db.query(read(root, 'supabase', 'schema.sql'));

    const locations = await locationsOf();
    assert.equal(locations.length, 5);
    assert.ok(locations.every((l) => l.table_schema === 'expenses'), JSON.stringify(locations));
    assert.equal((await rows(`select to_regclass('public.profiles') is not null as ok`))[0].ok, true, 'profiles stays in public');
    assert.deepEqual(await countsIn('expenses'), { members: 0, events: 0, event_access: 0, expenses: 0, settlements: 0 });
  });

  test('existing database: seed access, apply the platform shared schema, move the tables, rerun, and keep every row', async () => {
    await withPlatform({ shared: false });
    // The schema as it was before phase 5 (the committed version of supabase/schema.sql).
    await db.query(read(here, 'fixtures', 'schema-v1.sql'));
    await db.query(SAMPLE);
    const before = await countsIn('public');
    assert.deepEqual(before, { members: 3, events: 2, event_access: 2, expenses: 3, settlements: 2 });

    // Before the move, so nobody loses access.
    await db.query(read(root, 'supabase', 'seed-expenses-access.sql'));
    await db.query(read(root, 'supabase', 'seed-expenses-access.sql'));
    const [{ n: members }] = await rows(`select count(*)::int as n from ciam.group_members gm join ciam.groups g on g.id = gm.group_id where g.name = 'family'`);
    assert.equal(members, 3, 'every profile joins the family group');
    const roles = await rows(`select user_id, role from ciam.user_app_access where app_id = 'expenses' order by role`);
    assert.deepEqual(roles, [{ user_id: MAX, role: 'admin' }], 'only the flagged administrator gets an admin rule');
    assert.equal((await claimsFor(MAX)).app_access.platform, 'admin', 'and the platform admin role (Access section)');
    assert.equal((await claimsFor(ANA)).app_access.platform, undefined);
    assert.equal((await claimsFor(ANA)).app_access.expenses, 'member');
    assert.equal((await claimsFor(MAX)).app_access.expenses, 'admin');

    // The platform shared schema replaces the old profile policies and delete_my_account(), then the move (twice: idempotent).
    await db.query(read(here, 'shared.sql'));
    await db.query(read(here, 'admin.sql'));
    await db.query(read(root, 'supabase', 'schema.sql'));
    await db.query(read(root, 'supabase', 'schema.sql'));

    const locations = await locationsOf();
    assert.ok(locations.every((l) => l.table_schema === 'expenses'), JSON.stringify(locations));
    assert.deepEqual(await countsIn('expenses'), before, 'row counts unchanged');
    assert.equal(await count('public.profiles'), 3, 'profiles stay in public');
    assert.equal(await admins(), 1, 'is_admin kept for rollback');
    assert.equal((await rows(`select count(*)::int as n from pg_policies where schemaname = 'expenses'`))[0].n, 10);
    assert.equal((await rows(`select count(*)::int as n from pg_trigger where tgrelid = 'expenses.events'::regclass and not tgisinternal`))[0].n, 1);
    const oldFunctions = await rows(`select
      to_regprocedure('public.is_admin()') as is_admin, to_regprocedure('public.has_event_access(text)') as has_event_access,
      to_regprocedure('public.user_directory()') as user_directory, to_regprocedure('public.import_state(uuid,jsonb)') as import_state`);
    assert.deepEqual(oldFunctions[0], { is_admin: null, has_event_access: null, user_directory: null, import_state: null });
  });

  test('row security follows the app_access claim of each token', async () => {
    // Ben loses the expenses app (user rule beats the family group): his token has no `expenses` key.
    await db.query(`insert into ciam.user_app_access (user_id, app_id, effect, role) values ('${BEN}', 'expenses', 'deny', 'member')`);
    const anaClaims = await claimsFor(ANA);
    const benClaims = await claimsFor(BEN);
    const maxClaims = await claimsFor(MAX);
    assert.equal(benClaims.app_access.expenses, undefined);

    // (a) member: only the events they are tagged on, with their expenses; shared members and payments.
    const ana = {
      events: await as(anaClaims, 'select id from expenses.events order by id'),
      expenses: await as(anaClaims, 'select id from expenses.expenses order by id'),
      settlements: await as(anaClaims, 'select id from expenses.settlements'),
      members: await as(anaClaims, 'select name from expenses.members'),
      access: await as(anaClaims, 'select event_id from expenses.event_access'),
      ownProfile: await as(anaClaims, 'select id from public.profiles'),
    };
    assert.deepEqual(ana.events.map((r) => r.id), ['e1']);
    assert.deepEqual(ana.expenses.map((r) => r.id), ['x1']);
    assert.equal(ana.settlements.length, 2);
    assert.equal(ana.members.length, 3);
    assert.deepEqual(ana.access.map((r) => r.event_id), ['e1']);
    assert.deepEqual(ana.ownProfile.map((r) => r.id), [ANA], 'profiles show only the own row to a member');

    // (b) no expenses key: zero rows from every app table, even though Ben has event access rows.
    const ben = {
      events: await as(benClaims, 'select id from expenses.events'),
      expenses: await as(benClaims, 'select id from expenses.expenses'),
      settlements: await as(benClaims, 'select id from expenses.settlements'),
      members: await as(benClaims, 'select name from expenses.members'),
      access: await as(benClaims, 'select event_id from expenses.event_access'),
    };
    for (const [table, list] of Object.entries(ben)) assert.deepEqual(list, [], table);

    // (c) administrator: everything, and every profile.
    const max = {
      events: await as(maxClaims, 'select id from expenses.events order by id'),
      expenses: await as(maxClaims, 'select id from expenses.expenses'),
      access: await as(maxClaims, 'select event_id from expenses.event_access'),
      profiles: await as(maxClaims, 'select id from public.profiles'),
    };
    assert.deepEqual(max.events.map((r) => r.id), ['e1', 'e2']);
    assert.equal(max.expenses.length, 3);
    assert.equal(max.access.length, 2);
    assert.equal(max.profiles.length, 3);

    // The user directory lists only people with expenses access; emails only for administrators.
    const directoryAsAna = await as(anaClaims, 'select name, email from expenses.user_directory() order by name');
    assert.deepEqual(directoryAsAna.map((r) => r.name), ['Ana', 'Max'], 'Ben is denied, so not listed');
    assert.ok(directoryAsAna.every((r) => r.email === null));
    const directoryAsMax = await as(maxClaims, 'select email from expenses.user_directory() order by email');
    assert.deepEqual(directoryAsMax.map((r) => r.email), ['ana@example.com', 'max@example.com']);

    // Writes: no access, no insert. A member can create an event and then sees it (creator access).
    await assert.rejects(as(benClaims, `insert into expenses.events (id, name) values ('e9', 'Nope')`), /row-level security/);
    const created = await as(anaClaims,
      `insert into expenses.events (id, name) values ('e3', 'Camping')`,
      'select id from expenses.events order by id');
    assert.deepEqual(created.map((r) => r.id), ['e1', 'e3']);
  });

  test('deleting an account: the last administrator is refused, and an old sign-in too', async () => {
    await db.query(`
      insert into auth.sessions (id, user_id, created_at) values
        ('11111111-1111-4111-8111-111111111111', '${MAX}', now()),
        ('22222222-2222-4222-8222-222222222222', '${ANA}', now() - interval '1 hour')`);
    await assert.rejects(as({ sub: MAX, session_id: '11111111-1111-4111-8111-111111111111' }, 'select public.delete_my_account()'), /last_admin/);
    await assert.rejects(as({ sub: ANA, session_id: '22222222-2222-4222-8222-222222222222' }, 'select public.delete_my_account()'), /recent_login_required/);
    assert.equal(await count('auth.users'), 3, 'nobody was deleted');

    // A plain member with a recent sign-in can delete the account: event access goes, the member stays (link cleared).
    await db.query(`insert into auth.sessions (id, user_id, created_at) values ('33333333-3333-4333-8333-333333333333', '${BEN}', now())`);
    await db.query('begin');
    try {
      await db.query('set local role authenticated');
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: BEN, session_id: '33333333-3333-4333-8333-333333333333', app_access: {} })]);
      await db.query('select public.delete_my_account()');
      await db.query('reset role');
      assert.equal(await count('auth.users'), 2);
      assert.equal(await count(`expenses.event_access where user_id = '${BEN}'`), 0);
      assert.deepEqual(await rows(`select user_id from expenses.members where name = 'Ben'`), [{ user_id: null }]);
    } finally {
      await db.query('rollback');
    }
  });

  test('rollback: tables back in public with their data, the previous functions, and safe to run twice', async () => {
    const before = await countsIn('expenses');
    await db.query(read(root, 'supabase', 'rollback-expenses-schema.sql'));
    await db.query(read(root, 'supabase', 'rollback-expenses-schema.sql'));

    const locations = await locationsOf();
    assert.ok(locations.every((l) => l.table_schema === 'public'), JSON.stringify(locations));
    assert.deepEqual(await countsIn('public'), before, 'row counts unchanged');
    assert.equal(await admins(), 1, 'the administrator is flagged for the previous front-end');
    assert.equal((await rows(`select to_regprocedure('public.is_admin()') is not null as ok`))[0].ok, true);

    // The previous policies: a member sees their events; the administrator (flagged above) sees all of them.
    const ana = await as({ sub: ANA }, 'select id from public.events order by id');
    const max = await as({ sub: MAX }, 'select id from public.events order by id');
    assert.deepEqual(ana.map((r) => r.id), ['e1']);
    assert.deepEqual(max.map((r) => r.id), ['e1', 'e2']);
  });
});
