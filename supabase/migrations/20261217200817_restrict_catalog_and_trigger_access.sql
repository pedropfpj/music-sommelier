-- Recorded by Supabase. Restrict direct access without disabling triggers.
-- Keep the helper functions' search paths independent of the caller.
set local lock_timeout = '5s';

revoke all privileges on table public.electronic_artist_style_locks,
  public.electronic_catalog_quarantine, public.electronic_ingestion_runs,
  public.electronic_source_assertions from public, anon, authenticated;

revoke execute on function
  public.enforce_catalog_artist_style_lock(),
  public.preserve_recommendable_electronic_gate(),
  public.sync_catalog_artist_to_electronic_v2(),
  public.sync_catalog_track_to_electronic_v2(),
  public.rls_auto_enable()
from public, anon, authenticated;

alter function public.set_updated_at() set search_path = pg_catalog, pg_temp;
alter function public.catalog_key(text) set search_path = pg_catalog, pg_temp;
alter function public.electronic_confidence(text, numeric) set search_path = pg_catalog, pg_temp;
alter function public.merge_electronic_status(text, text) set search_path = pg_catalog, pg_temp;

notify pgrst, 'reload schema';
