-- Talk: save a message for later, with an optional reminder (Talk plan suggestion "save for later and reminders",
-- yes in Anthony's Talk answers of 2026-12-18). Notes: docs/talk/README.md (Saved).
--
-- What this adds
-- 1. A member's own list of saved messages (talk_saved), at most 200. Nobody else sees what a member saved.
-- 2. An optional reminder time. A reminder that is due shows first on the Saved page and as a count on the Talk
--    page. Phone notifications for reminders come with Talk's notices on the shared sender (plan step tk-p06).
-- 3. A saved message that is removed, or in a space the member can no longer read, drops off the list. The 90 day
--    clean up takes the saved rows with the message.
-- 4. talk_command_more becomes a short list of commands; forwarding moves to talk_cmd_forward unchanged. Later
--    slices add a talk_cmd_* function and a line here.
-- Hosted: tested migration; the coordinator decides the release (Anthony's rule of 2026-12-18).
-- Version 20261219075000 (was 20261219050000, which Mother's Love notices also used).
-- Rollback (only while nothing is saved): drop talk_saved, talk_cmd_save, talk_saved_list (both schemas);
-- rename talk_cmd_forward back to talk_command_more; restore talk_message_json from 20261219033000.
begin;

create table app_private.talk_saved(
 member_id uuid not null references public.members on delete cascade,
 message_id uuid not null references app_private.talk_messages on delete cascade,
 created_at timestamptz not null default clock_timestamp(),
 remind_at timestamptz,
 primary key(member_id,message_id)
);
create index talk_saved_remind_idx on app_private.talk_saved(member_id,remind_at) where remind_at is not null;
alter table app_private.talk_saved enable row level security;
revoke all on app_private.talk_saved from public,anon,authenticated,service_role;

-- ---- Commands ----
alter function app_private.talk_command_more(uuid,jsonb) rename to talk_cmd_forward;

-- message.save {messageId, saved, remindAt?}: saved false takes it off the list; remindAt null clears the reminder.
create function app_private.talk_cmd_save(p_actor uuid,p jsonb) returns jsonb language plpgsql volatile set search_path='' as $$
declare a uuid:=p_actor;m app_private.talk_messages;v_at timestamptz;begin
 perform app_private.gg_keys(p,array['op','requestId','messageId','saved'],array['remindAt']);
 if jsonb_typeof(p->'saved') is distinct from 'boolean' then raise exception 'TALK_INVALID' using errcode='22023';end if;
 -- Taking something off your own list always works, even once the message is gone or out of reach.
 if not (p->>'saved')::boolean then
  delete from app_private.talk_saved where member_id=a and message_id=app_private.gg_uuid(p->'messageId');
  return jsonb_build_object('ok',true,'id',app_private.gg_uuid(p->'messageId'));
 end if;
 m:=app_private.talk_load_message(app_private.gg_uuid(p->'messageId'),a);
 if p ? 'remindAt' and p->'remindAt'<>'null'::jsonb then
  if jsonb_typeof(p->'remindAt') is distinct from 'string' or (p->>'remindAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+(Z|[+-][0-9]{2}:?[0-9]{2})$' then raise exception 'TALK_INVALID' using errcode='22023';end if;
  begin v_at:=(p->>'remindAt')::timestamptz;exception when others then raise exception 'TALK_INVALID' using errcode='22023';end;
  if v_at<clock_timestamp()-interval '5 minutes' or v_at>clock_timestamp()+interval '366 days' then raise exception 'TALK_REMIND' using errcode='23514';end if;
 end if;
 -- Rows the Saved page no longer shows (a removed message, a space out of reach) are cleared first, so they never
 -- count toward the 200.
 delete from app_private.talk_saved sv using app_private.talk_messages x,app_private.talk_spaces xs
  where sv.member_id=a and x.id=sv.message_id and xs.id=x.space_id and (x.deleted_at is not null or not app_private.talk_reads_space(a,xs));
 if not exists(select 1 from app_private.talk_saved where member_id=a and message_id=m.id)
  and (select count(*) from app_private.talk_saved where member_id=a)>=200 then raise exception 'TALK_LIMIT' using errcode='23514';end if;
 insert into app_private.talk_saved(member_id,message_id,remind_at) values(a,m.id,v_at)
  on conflict(member_id,message_id) do update set remind_at=excluded.remind_at;
 return jsonb_build_object('ok',true,'id',m.id);
end $$;

create function app_private.talk_command_more(p_actor uuid,p jsonb) returns jsonb language plpgsql volatile set search_path='' as $$
begin
 case p->>'op'
  when 'message.forward' then return app_private.talk_cmd_forward(p_actor,p);
  when 'message.save' then return app_private.talk_cmd_save(p_actor,p);
  else return null;
 end case;
end $$;

-- ---- How a message reads: the member's own saved mark ----
create or replace function app_private.talk_message_json(m app_private.talk_messages,s app_private.talk_spaces,p_actor uuid,p_moderates boolean) returns jsonb language sql stable set search_path='' as $$
 select b||jsonb_build_object('forward',fw)
  -- A card with no note has nothing of its own to edit.
  ||case when fw is not null and m.body is null then jsonb_build_object('canEdit',false) else '{}'::jsonb end
  -- Only the writer learns how many have seen their message.
  ||case when m.author_id=p_actor and m.kind='message' and m.deleted_at is null
   then jsonb_build_object('seenBy',(select count(*)::int from app_private.talk_seen_ids(m,s))) else '{}'::jsonb end
  -- Saved and its reminder are the reader's own.
  ||jsonb_build_object('saved',sv.message_id is not null,'remindAt',sv.remind_at)
 from (select app_private.talk_message_json_base(m,s,p_actor,p_moderates) b,app_private.talk_forward_json(m,p_actor) fw) x
  left join app_private.talk_saved sv on sv.member_id=p_actor and sv.message_id=m.id $$;

-- ---- The Saved page: due reminders first, then upcoming reminders, then the rest, newest saved first ----
create function app_private.talk_saved_list() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.talk_actor();now_ timestamptz:=clock_timestamp();begin
 return (select jsonb_build_object(
  'items',coalesce(jsonb_agg(x.j order by x.rank,x.sort_at,x.id),'[]'::jsonb),
  'due',count(*) filter (where x.rank=0)::int)
 from (
  select m.id,case when sv.remind_at<=now_ then 0 when sv.remind_at is not null then 1 else 2 end rank,
   case when sv.remind_at is not null then sv.remind_at else now_+(now_-sv.created_at) end sort_at,
   jsonb_build_object('spaceId',s.id,'spaceKind',s.kind,'spaceName',app_private.talk_space_name(s),'savedAt',sv.created_at,
    'remindAt',sv.remind_at,'due',coalesce(sv.remind_at<=now_,false),
    'message',app_private.talk_message_json(m,s,a,app_private.talk_moderates(a,s))) j
  from app_private.talk_saved sv
  join app_private.talk_messages m on m.id=sv.message_id and m.deleted_at is null
  join app_private.talk_spaces s on s.id=m.space_id
  where sv.member_id=a and app_private.talk_reads_space(a,s)) x);
end $$;
create function public.talk_saved_list() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.talk_saved_list()$$;

do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where (n.nspname='app_private' and p.proname in ('talk_cmd_forward','talk_cmd_save','talk_command_more','talk_message_json','talk_saved_list'))
   or (n.nspname='public' and p.proname='talk_saved_list') loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;
end $$;
grant execute on function app_private.talk_saved_list(),public.talk_saved_list() to authenticated;
commit;
