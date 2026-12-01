-- Individual conversations belong to an accepted friendship, never to its feed.
begin;
create table if not exists public.friend_messages (
  id uuid primary key default gen_random_uuid(),
  sequence bigint generated always as identity unique,
  relationship_id uuid not null references public.friend_edges(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  client_request_id uuid not null,
  request_fingerprint text not null,
  body text not null default '' check(char_length(body)<=2000),
  track jsonb check(track is null or jsonb_typeof(track)='object'),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique(sender_id,client_request_id),
  check(deleted_at is not null or char_length(trim(body))>0 or track is not null)
);
create index if not exists friend_messages_conversation_idx on public.friend_messages(relationship_id,sequence desc);
alter table public.friend_messages enable row level security;
revoke all on public.friend_messages from public,anon,authenticated;
grant select,insert,update,delete on public.friend_messages to service_role;
revoke all on sequence public.friend_messages_sequence_seq from public,anon,authenticated;
grant usage,select on sequence public.friend_messages_sequence_seq to service_role;
drop policy if exists friend_messages_service_only on public.friend_messages;
create policy friend_messages_service_only on public.friend_messages as restrictive for all to anon,authenticated using(false) with check(false);

-- The API uses this only to synchronize both private blocklists before access.
create or replace function public.sonic_friend_conversation_peer(p_actor_id uuid,p_relationship_id uuid)
returns uuid language plpgsql stable set search_path=pg_catalog,public as $$
declare e public.friend_edges;
begin
 select * into e from public.friend_edges where id=p_relationship_id and status='accepted' and p_actor_id in(user_low,user_high);
 if not found or public.sonic_friend_blocked(e.user_low,e.user_high) then raise exception 'conversation_not_found'; end if;
 return case when p_actor_id=e.user_low then e.user_high else e.user_low end;
end $$;
create or replace function public.sonic_friend_message_json(m public.friend_messages,p_actor_id uuid)
returns jsonb language sql stable set search_path=pg_catalog,public as $$
 select jsonb_build_object('id',m.id,'sequence',m.sequence::text,'relationshipId',m.relationship_id,
  'mine',m.sender_id=p_actor_id,'text',case when m.deleted_at is null then m.body else '' end,
  'track',case when m.deleted_at is null then m.track else null end,'createdAt',m.created_at,'deleted',m.deleted_at is not null);
$$;
create or replace function public.sonic_friend_messages(p_actor_id uuid,p_action text,p_relationship_id uuid,p_payload jsonb default '{}')
returns jsonb language plpgsql set search_path=pg_catalog,public as $$
declare e public.friend_edges; peer uuid; m public.friend_messages; request_id uuid; fingerprint text; result jsonb; before_sequence bigint;
begin
 if p_actor_id is null then raise exception 'login_required'; end if;
 -- Serialize against removal and the existing block hook, then re-check the edge.
 select * into e from public.friend_edges where id=p_relationship_id and status='accepted' and p_actor_id in(user_low,user_high);
 if not found then raise exception 'conversation_not_found'; end if;
 perform public.sonic_friend_pair_lock(e.user_low,e.user_high);
 select * into e from public.friend_edges where id=p_relationship_id and status='accepted' and p_actor_id in(user_low,user_high) for update;
 if not found or public.sonic_friend_blocked(e.user_low,e.user_high) then raise exception 'conversation_not_found'; end if;
 peer:=case when p_actor_id=e.user_low then e.user_high else e.user_low end;
 if p_action='conversation' then
   before_sequence:=coalesce((p_payload->>'before')::bigint,9223372036854775807);
   select coalesce(jsonb_agg(public.sonic_friend_message_json(rows,p_actor_id) order by rows.sequence desc),'[]') into result
     from (select * from public.friend_messages where relationship_id=e.id and sequence<before_sequence order by sequence desc limit 50) rows;
   return jsonb_build_object('person',public.sonic_friend_person(peer,true),'messages',result,
     'nextCursor',case when jsonb_array_length(result)=50 then result->49->>'sequence' else null end);
 elsif p_action='message' or p_action='delete-message' then
   select * into m from public.friend_messages where id=(p_payload->>'messageId')::uuid and relationship_id=e.id;
   if not found or (p_action='message' and m.deleted_at is not null) or (p_action='delete-message' and m.sender_id<>p_actor_id) then raise exception 'message_not_found'; end if;
   if p_action='delete-message' then
     update public.friend_messages set body='',track=null,deleted_at=coalesce(deleted_at,now()) where id=m.id returning * into m;
   end if;
   return jsonb_build_object('message',public.sonic_friend_message_json(m,p_actor_id));
 elsif p_action='send-message' then
   request_id:=(p_payload->>'clientRequestId')::uuid;
   if request_id is null then raise exception 'invalid_request_id'; end if;
   if not exists(select 1 from public.friend_settings where user_id=p_actor_id) then raise exception 'friends_identity_required'; end if;
   if char_length(coalesce(p_payload->>'text',''))>2000 or (trim(coalesce(p_payload->>'text',''))='' and coalesce(p_payload->'track','null')='null') then raise exception 'invalid_message'; end if;
   fingerprint:=encode(sha256(convert_to(jsonb_build_object('relationship',e.id,'text',coalesce(p_payload->>'text',''),'track',p_payload->'track')::text,'UTF8')),'hex');
   -- One request ID cannot be replayed concurrently into another conversation.
   perform pg_advisory_xact_lock(hashtextextended('sonic-message:'||p_actor_id::text||':'||request_id::text,0));
   select * into m from public.friend_messages where sender_id=p_actor_id and client_request_id=request_id;
   if found then
     if m.relationship_id<>e.id or m.request_fingerprint<>fingerprint then raise exception 'request_conflict'; end if;
     return jsonb_build_object('message',public.sonic_friend_message_json(m,p_actor_id));
   end if;
   insert into public.friend_messages(relationship_id,sender_id,client_request_id,request_fingerprint,body,track)
     values(e.id,p_actor_id,request_id,fingerprint,coalesce(p_payload->>'text',''),nullif(p_payload->'track','null'::jsonb)) returning * into m;
   return jsonb_build_object('message',public.sonic_friend_message_json(m,p_actor_id));
 end if;
 raise exception 'invalid_action';
end $$;
revoke all on function public.sonic_friend_conversation_peer(uuid,uuid),public.sonic_friend_message_json(public.friend_messages,uuid),public.sonic_friend_messages(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.sonic_friend_conversation_peer(uuid,uuid),public.sonic_friend_message_json(public.friend_messages,uuid),public.sonic_friend_messages(uuid,text,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
