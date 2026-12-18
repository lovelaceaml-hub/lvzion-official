-- Talk: forwarding a message into another space (Talk plan feature tk-f22, on in Anthony's Talk answers of 2026-12-18).
-- Notes: docs/talk/README.md (Forwarding, and the privacy review).
--
-- What this adds
-- 1. "Forward" puts a copy card of a message into another space the member can read, with an optional note.
--    The card shows the original's current text, who wrote it, where and when. Files are not copied; the card
--    says how many the original has, and anyone who can read the original's space can open it from the card.
-- 2. The card always follows the original: an edit shows, and once the original is removed (by its writer, a
--    leader or the 90 day clean up) the card says "The original message was removed." Nothing is kept twice.
-- 3. Forwarding a card that has no note of its own forwards the original it points to.
-- 4. Room for later Talk commands: talk_command now hands commands it does not know to talk_command_base (the
--    Slice 2 command function, renamed, unchanged) and tries talk_command_more first. Later slices replace
--    talk_command_more and keep every command already in it.
-- Hosted: tested migration; the coordinator decides the release (Anthony's rule of 2026-12-18).
-- Rollback (only while no forwards exist): drop the talk_signal_forwards trigger and function, talk_command, talk_command_more, talk_message_json,
-- talk_forward_json and talk_forwards; rename talk_command_base and talk_message_json_base back; grant
-- execute on app_private.talk_command(jsonb) to authenticated again.
begin;

create table app_private.talk_forwards(
 message_id uuid primary key references app_private.talk_messages on delete cascade,
 source_id uuid references app_private.talk_messages on delete set null,
 forwarded_by uuid not null references public.members on delete restrict,
 created_at timestamptz not null default clock_timestamp()
);
create index talk_forwards_source_idx on app_private.talk_forwards(source_id) where source_id is not null;
alter table app_private.talk_forwards enable row level security;
revoke all on app_private.talk_forwards from public,anon,authenticated,service_role;

-- ---- How a forwarded card reads ----
create function app_private.talk_forward_json(m app_private.talk_messages,p_actor uuid) returns jsonb language sql stable set search_path='' as $$
 select case when f.message_id is null or m.deleted_at is not null then null
  when o.id is null or o.deleted_at is not null then jsonb_build_object('removed',true)
  else jsonb_build_object('removed',false,'id',o.id,'parentId',o.parent_id,'spaceId',o.space_id,
   'spaceName',app_private.talk_space_name(os),'authorName',(select display_name from public.members where id=o.author_id),
   'createdAt',o.created_at,'edited',o.edited_at is not null,'body',o.body,
   'files',(select count(*)::int from app_private.talk_files x where x.message_id=o.id),
   'canOpen',app_private.talk_reads_space(p_actor,os)) end
 from (select 1) one
  left join app_private.talk_forwards f on f.message_id=m.id
  left join app_private.talk_messages o on o.id=f.source_id
  left join app_private.talk_spaces os on os.id=o.space_id $$;

alter function app_private.talk_message_json(app_private.talk_messages,app_private.talk_spaces,uuid,boolean) rename to talk_message_json_base;
create function app_private.talk_message_json(m app_private.talk_messages,s app_private.talk_spaces,p_actor uuid,p_moderates boolean) returns jsonb language sql stable set search_path='' as $$
 select b||jsonb_build_object('forward',fw)
  -- A card with no note has nothing of its own to edit.
  ||case when fw is not null and m.body is null then jsonb_build_object('canEdit',false) else '{}'::jsonb end
 from (select app_private.talk_message_json_base(m,s,p_actor,p_moderates) b,app_private.talk_forward_json(m,p_actor) fw) x $$;

-- When the original changes, the spaces that show it as a card hear about it too.
create function app_private.talk_signal_forwards() returns trigger language plpgsql security definer set search_path='' as $$
declare v uuid;begin
 for v in select distinct c.space_id from app_private.talk_forwards f join app_private.talk_messages c on c.id=f.message_id
  where f.source_id=new.id and c.deleted_at is null loop
  perform app_private.talk_signal(v);
 end loop;
 return null;
end $$;
create trigger talk_signal_forwards after update of body,deleted_at on app_private.talk_messages for each row
 when (old.body is distinct from new.body or old.deleted_at is distinct from new.deleted_at)
 execute function app_private.talk_signal_forwards();

-- ---- Commands ----
alter function app_private.talk_command(jsonb) rename to talk_command_base;

-- Commands added after Slice 2. Returns null for a command it does not know. A result with noReceipt is not kept
-- in the retry log (for commands that are harmless to repeat).
create function app_private.talk_command_more(p_actor uuid,p jsonb) returns jsonb language plpgsql volatile set search_path='' as $$
declare a uuid:=p_actor;op text:=p->>'op';src app_private.talk_messages;m app_private.talk_messages;s app_private.talk_spaces;
 v_text text;v_source uuid;begin
 if op='message.forward' then
  perform app_private.gg_keys(p,array['op','requestId','messageId','spaceId'],array['body']);
  src:=app_private.talk_load_message(app_private.gg_uuid(p->'messageId'),a);
  if src.kind<>'message' then raise exception 'TALK_DENIED' using errcode='42501';end if;
  select * into s from app_private.talk_spaces where id=app_private.gg_uuid(p->'spaceId');
  if not found or not app_private.talk_reads_space(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  if s.id=src.space_id then raise exception 'TALK_INVALID' using errcode='22023';end if;
  v_text:=app_private.talk_text(p->'body',2000);
  v_source:=src.id;
  -- A card with nothing added forwards the original it points to.
  if src.body is null and exists(select 1 from app_private.talk_forwards where message_id=src.id) then
   select f.source_id into v_source from app_private.talk_forwards f where f.message_id=src.id;
   if v_source is null or not exists(select 1 from app_private.talk_messages where id=v_source and deleted_at is null) then
    raise exception 'TALK_DENIED' using errcode='42501';end if;
  end if;
  if (select count(*) from app_private.talk_messages where author_id=a and created_at>clock_timestamp()-interval '1 day')>=200 then raise exception 'TALK_LIMIT' using errcode='23514';end if;
  insert into app_private.talk_messages(space_id,author_id,kind,body) values(s.id,a,'message',v_text) returning * into m;
  insert into app_private.talk_forwards(message_id,source_id,forwarded_by) values(m.id,v_source,a);
  insert into app_private.talk_reads(member_id,space_id,read_at) values(a,s.id,m.created_at)
   on conflict(member_id,space_id) do update set read_at=greatest(app_private.talk_reads.read_at,excluded.read_at);
  return jsonb_build_object('ok',true,'id',m.id,'spaceId',s.id);
 end if;
 return null;
end $$;

create function app_private.talk_command(p_command jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.talk_actor();p jsonb:=p_command;req uuid;digest text;rc app_private.talk_receipts;result jsonb;begin
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>8192 then raise exception 'TALK_INVALID' using errcode='22023';end if;
 req:=app_private.gg_uuid(p->'requestId');
 digest:=encode(sha256(convert_to(p::text,'UTF8')),'hex');
 select * into rc from app_private.talk_receipts where actor_id=a and request_id=req;
 if found then
  if rc.command_digest<>digest then raise exception 'TALK_INVALID' using errcode='22023';end if;
  return rc.result;
 end if;
 result:=app_private.talk_command_more(a,p);
 if result is null then return app_private.talk_command_base(p);end if;
 if result ? 'noReceipt' then return result-'noReceipt';end if;
 insert into app_private.talk_audit(actor_id,operation,target_id) values(a,p->>'op',(result->>'id')::uuid);
 insert into app_private.talk_receipts(actor_id,request_id,command_digest,result) values(a,req,digest,result);
 return result;
end $$;

-- ---- Grants: only the new talk_command is reachable; the base and the helpers stay internal ----
do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='app_private' and p.proname in ('talk_command','talk_command_base','talk_command_more','talk_message_json',
   'talk_message_json_base','talk_forward_json','talk_signal_forwards') loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;
end $$;
grant execute on function app_private.talk_command(jsonb) to authenticated;
commit;
