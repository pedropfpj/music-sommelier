// In-memory PostgreSQL only. No network, production data or credentials.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const tables = ['beta_events', 'waitlist_signups', 'sonic_opening_rotation'];
const clients = ['anon', 'authenticated'];
const migration = name => readFile(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8');
const sql = await migration('20261217200718_server_only_operations.sql');

async function asRole(role, statement) {
  assert.ok([...clients, 'service_role'].includes(role));
  return db.transaction(async tx => {
    await tx.exec('set local role ' + role);
    return (await tx.query(statement)).rows;
  });
}

async function snapshot() {
  return Promise.all(tables.map(async table =>
    (await db.query('select * from public.' + table + ' order by id')).rows));
}

try {
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  for (const file of [
    '20260619022000_grant_data_api_roles.sql',
    '20260630000100_waitlist_signups.sql',
    '20260630000200_beta_events.sql',
    '20260719000100_beta_events_analytics_v2.sql',
    '20260723000100_opening_rotation.sql'
  ]) {
    // gen_random_uuid() is built into PostgreSQL in this test environment.
    await db.exec((await migration(file)).replace('create extension if not exists pgcrypto;', ''));
  }
  await db.exec(`
    insert into public.beta_events(event_name) values ('fixture');
    insert into public.waitlist_signups(email) values ('fixture@example.com');
    insert into public.sonic_opening_rotation(id, counter) values ('global-v3', 7);
    grant delete on public.beta_events to service_role; -- existing retention job
    create table public.unrelated_fixture (id integer);
    insert into public.unrelated_fixture values (1);
  `);
  // Simulate older grants and policies. Keep an unrelated table as a scope check.
  for (const table of tables) {
    await db.exec(`
      grant all on public.${table} to public, anon, authenticated;
      create policy legacy_access on public.${table} for all using (true) with check (true);
    `);
  }
  const before = await snapshot();
  const applyOnce = () => db.transaction(tx => tx.exec(sql));
  for (let pass = 1; pass <= 2; pass++) {
    // An accidental replay must abort instead of replacing an existing policy.
    if (pass === 1) await applyOnce();
    else await assert.rejects(applyOnce(), {code: '42710'});
    assert.deepEqual(await snapshot(), before, 'Rows must be unchanged');
    for (const role of clients) {
      assert.deepEqual(await asRole(role, 'select id from public.unrelated_fixture'), [{id: 1}]);
      await assert.rejects(asRole(role, 'select public.next_sonic_opening_slot()'), {code: '42501'});
      for (const table of tables) {
        const { rows } = await db.query(`
          select relrowsecurity as rls, has_table_privilege($1::name, oid,
            'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') as access
          from pg_class where oid = $2::regclass`, [role, 'public.' + table]);
        assert.deepEqual(rows, [{rls: true, access: false}], role + ' ' + table);
        await assert.rejects(asRole(role, 'select * from public.' + table), {code: '42501'});
      }
    }
  }

  // Prove the restrictive policies still hold if table grants are later restored.
  for (const table of tables) {
    await db.exec('grant select, insert on public.' + table + ' to anon, authenticated');
    for (const role of clients) {
      assert.deepEqual(await asRole(role, 'select * from public.' + table), []);
      await assert.rejects(asRole(role, 'insert into public.' + table + ' default values'), {code: '42501'});
    }
  }
  for (const table of tables) {
    await db.exec('revoke select, insert on public.' + table + ' from anon, authenticated');
  }
  assert.deepEqual(await snapshot(), before);

  const backend = statement => asRole('service_role', statement);
  const grants = await backend(`
    select has_table_privilege('public.beta_events', 'DELETE') as retention,
           has_table_privilege('public.waitlist_signups', 'DELETE') as new_waitlist_delete,
           has_table_privilege('public.sonic_opening_rotation', 'DELETE') as new_counter_delete
  `);
  assert.deepEqual(grants, [{retention: true, new_waitlist_delete: false, new_counter_delete: false}]);
  await backend("insert into public.beta_events(event_name) values ('server_fixture')");
  assert.equal((await backend('select id from public.beta_events')).length, 2);
  await backend(`insert into public.waitlist_signups(email) values ('fixture@example.com')
    on conflict (email) do update set status = 'approved'`);
  assert.equal((await backend('select status from public.waitlist_signups'))[0].status, 'approved');
  assert.equal((await backend('select public.next_sonic_opening_slot()::int as slot'))[0].slot, 7);
  assert.equal((await backend('select counter::int from public.sonic_opening_rotation'))[0].counter, 8);
  console.log('PASS server-only operations: replay protection, rows preserved, ACLs, restrictive RLS, service access, scope');
} finally {
  await db.close();
}
