-- Recorded by Supabase. Run once in a transaction. The three application
-- tables are only used by server-side handlers and the rotation RPC.
set local lock_timeout = '5s';

alter table public.beta_events enable row level security;
alter table public.waitlist_signups enable row level security;
alter table public.sonic_opening_rotation enable row level security;

revoke all privileges on table public.beta_events, public.waitlist_signups,
  public.sonic_opening_rotation from public, anon, authenticated;

create policy sonic_operations_backend_only on public.beta_events
  as restrictive for all to anon, authenticated using (false) with check (false);

create policy sonic_operations_backend_only on public.waitlist_signups
  as restrictive for all to anon, authenticated using (false) with check (false);

create policy sonic_operations_backend_only on public.sonic_opening_rotation
  as restrictive for all to anon, authenticated using (false) with check (false);

grant select, insert on public.beta_events to service_role;
grant select, insert, update on public.waitlist_signups, public.sonic_opening_rotation to service_role;

notify pgrst, 'reload schema';
