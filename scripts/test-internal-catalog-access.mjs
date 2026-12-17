// No credentials or network. Exercise the recorded DDL with disposable trigger
// fixtures plus the real four helper definitions from the catalog migrations.
import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8');
const pg = new PGlite();
const migration = read('20261217200817_restrict_catalog_and_trigger_access.sql');
const tables = [
  'electronic_artist_style_locks', 'electronic_catalog_quarantine',
  'electronic_ingestion_runs', 'electronic_source_assertions'
];
const triggers = [
  'enforce_catalog_artist_style_lock', 'preserve_recommendable_electronic_gate',
  'sync_catalog_artist_to_electronic_v2', 'sync_catalog_track_to_electronic_v2'
];

try {
  await pg.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  for (const name of ['20260713000100_global_electronic_events.sql', '20260713000200_electronic_catalog_v2.sql']) {
    const sql = read(name);
    await pg.exec(sql.slice(sql.indexOf('create or replace function'), sql.indexOf('create table if not exists')));
  }
  await pg.exec('create function public.rls_auto_enable() returns event_trigger language plpgsql security definer as $$ begin return; end; $$;');
  for (const [index, table] of tables.entries()) {
    await pg.exec(`
      create table public.${table} (id int primary key, updated_at timestamptz, checked boolean default false);
      alter table public.${table} enable row level security;
      grant all on public.${table} to anon, authenticated, service_role;
      create function public.${triggers[index]}() returns trigger language plpgsql security definer
        as $$ begin new.checked = true; return new; end; $$;
      create trigger run_check before insert on public.${table} for each row execute function public.${triggers[index]}();
      create trigger stamp before update on public.${table} for each row execute function public.set_updated_at();
    `);
  }
  for (const id of [1, 2]) {
    await pg.transaction(tx => tx.exec(migration));
    for (const table of tables) {
      for (const role of ['anon', 'authenticated']) {
        const { rows } = await pg.query(
          "select has_table_privilege($1::name,$2::text,'select,insert,update,delete,truncate,references,trigger') as direct",
          [role, table]
        );
        assert.deepEqual(rows, [{ direct: false }]);
      }
      await pg.transaction(async tx => {
        await tx.exec('set local role service_role');
        await tx.query('insert into public.' + table + ' (id) values ($1)', [id]);
        await tx.exec('update public.' + table + ' set id=id');
      });
      const { rows } = await pg.query('select count(*)::int n from public.' + table + ' where checked and updated_at is not null');
      assert.equal(rows[0].n, id);
    }
    for (const name of [...triggers, 'rls_auto_enable']) {
      const { rows } = await pg.query(`
        select has_function_privilege('anon',$1,'execute') as a,
               has_function_privilege('authenticated',$1,'execute') as b`, [name + '()']);
      assert.deepEqual(rows, [{ a: false, b: false }]);
    }
    const { rows } = await pg.query(`
      select catalog_key('Artist Name') as key, electronic_confidence('high')::text as conf,
        merge_electronic_status('candidate','verified') as status`);
    assert.deepEqual(rows, [{ key: 'artist_name', conf: '0.92', status: 'verified' }]);
  }
  console.log('PASS internal catalog: table permissions, trigger permissions, server writes and helper functions');
} finally {
  await pg.close();
}
