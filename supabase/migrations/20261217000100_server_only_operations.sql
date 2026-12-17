-- Internal operational tables only. The analytics collector, waitlist handler
-- and rotation RPC run on the server. No catalog or profile grants change.
begin;
set local lock_timeout = '5s';

alter table public.beta_events enable row level security;
alter table public.waitlist_signups enable row level security;
alter table public.sonic_opening_rotation enable row level security;

-- Older installations granted Data API roles access to new tables by default.
revoke all privileges on table public.beta_events, public.waitlist_signups,
  public.sonic_opening_rotation from public, anon, authenticated;

-- A later accidental grant or a legacy permissive policy must not restore
-- direct access for clients. Supabase's service_role has BYPASSRLS.
drop policy if exists sonic_operations_backend_only on public.beta_events;
create policy sonic_operations_backend_only on public.beta_events
  as restrictive for all to anon, authenticated using (false) with check (false);

drop policy if exists sonic_operations_backend_only on public.waitlist_signups;
create policy sonic_operations_backend_only on public.waitlist_signups
  as restrictive for all to anon, authenticated using (false) with check (false);

drop policy if exists sonic_operations_backend_only on public.sonic_opening_rotation;
create policy sonic_operations_backend_only on public.sonic_opening_rotation
  as restrictive for all to anon, authenticated using (false) with check (false);

-- Retain the grants required by the existing backend and any other service grants.
grant select, insert on public.beta_events to service_role;
grant select, insert, update on public.waitlist_signups, public.sonic_opening_rotation to service_role;

notify pgrst, 'reload schema';
commit;
