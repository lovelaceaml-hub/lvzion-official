-- Talk: "Seen by" on your own messages (Talk plan feature tk-f45, switched on in Anthony's Talk answers of 2026-12-18).
-- His decision tk-d12 a ("no seen marks") and the tk-f45 switch disagree; the planner took the switch as his newer,
-- more specific word. This build keeps it as small as it can: only the writer of a message sees who has seen it,
-- nobody sees anyone else's, and there are no online dots or typing marks.
-- Notes: docs/talk/README.md (Seen by, and the privacy review).
--
-- Nothing new is stored. A member has seen a message once their read position in that space (or, for a reply, in
-- that thread) is at or after it. Only people who can read the space now are counted; the writer is not.
-- Hosted: tested migration; the coordinator decides the release (Anthony's rule of 2026-12-18).
-- Rollback: drop the talk_signal_seen triggers and function, public.talk_seen, app_private.talk_seen and
-- app_private.talk_seen_ids, and restore
-- app_private.talk_message_json from 20261219031000.
begin;

create function app_private.talk_seen_ids(m app_private.talk_messages,s app_private.talk_spaces) returns setof uuid language sql stable set search_path='' as $$
 select x.member_id from (
  select r.member_id from app_private.talk_reads r where m.parent_id is null and r.space_id=s.id and r.read_at>=m.created_at
  union
  select r.member_id from app_private.talk_thread_reads r where r.message_id=coalesce(m.parent_id,m.id) and r.read_at>=m.created_at) x
 where x.member_id is distinct from m.author_id and app_private.talk_reads_space(x.member_id,s) and app_private.gg_has_access(x.member_id) $$;

create or replace function app_private.talk_message_json(m app_private.talk_messages,s app_private.talk_spaces,p_actor uuid,p_moderates boolean) returns jsonb language sql stable set search_path='' as $$
 select b||jsonb_build_object('forward',fw)
  -- A card with no note has nothing of its own to edit.
  ||case when fw is not null and m.body is null then jsonb_build_object('canEdit',false) else '{}'::jsonb end
  -- Only the writer learns how many have seen their message.
  ||case when m.author_id=p_actor and m.kind='message' and m.deleted_at is null
   then jsonb_build_object('seenBy',(select count(*)::int from app_private.talk_seen_ids(m,s))) else '{}'::jsonb end
 from (select app_private.talk_message_json_base(m,s,p_actor,p_moderates) b,app_private.talk_forward_json(m,p_actor) fw) x $$;

-- When a read position moves on, the space hears a text free "seen" signal carrying only the time read up to, so a
-- writer who has the space open sees the count change. Only the writer's page reloads for it (components/talk/live.ts).
create function app_private.talk_signal_seen() returns trigger language plpgsql security definer set search_path='' as $$
declare v_space uuid;begin
 if tg_op='UPDATE' and new.read_at<=old.read_at then return null;end if;
 if tg_table_name='talk_reads' then v_space:=new.space_id;
 else select space_id into v_space from app_private.talk_messages where id=new.message_id;end if;
 perform realtime.send(jsonb_build_object('space',v_space,'at',new.read_at),'seen','talk:'||v_space::text,true);
 return null;
exception when others then return null;
end $$;
create trigger talk_signal_seen after insert or update of read_at on app_private.talk_reads for each row execute function app_private.talk_signal_seen();
create trigger talk_signal_seen after insert or update of read_at on app_private.talk_thread_reads for each row execute function app_private.talk_signal_seen();

-- Who has seen one of your messages, by name. Refused for anyone but the writer.
create function app_private.talk_seen(p_message uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.talk_actor();m app_private.talk_messages;s app_private.talk_spaces;begin
 select * into m from app_private.talk_messages where id=p_message and deleted_at is null;
 if not found or m.author_id is distinct from a or m.kind<>'message' then raise exception 'TALK_DENIED' using errcode='42501';end if;
 select * into s from app_private.talk_spaces where id=m.space_id;
 if not app_private.talk_reads_space(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
 return jsonb_build_object('people',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name) order by p.display_name,p.id)
  from public.members p where p.id in (select app_private.talk_seen_ids(m,s))),'[]'::jsonb),
  'of',(select count(*)::int from app_private.talk_people(s) x where x is distinct from m.author_id));
end $$;
create function public.talk_seen(p_message uuid) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.talk_seen(p_message)$$;

do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where (n.nspname='app_private' and p.proname in ('talk_seen_ids','talk_message_json','talk_seen','talk_signal_seen')) or (n.nspname='public' and p.proname='talk_seen') loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;
end $$;
grant execute on function app_private.talk_seen(uuid),public.talk_seen(uuid) to authenticated;
commit;
