-- Talk: scheduled posts (Talk plan suggestion "built in scheduled posts", yes in Anthony's Talk answers of
-- 2026-12-18). Notes: docs/talk/README.md (Scheduled posts).
--
-- What this adds
-- 1. A member writes a message now and picks when it goes out (1 minute to 30 days ahead) in a space they can post
--    in. Until then only the writer sees it, on the Scheduled page, and can cancel it. Up to 20 waiting a member.
-- 2. talk_send_scheduled() sends what is due, as the writer, through the same table as any message (so live
--    updates, unread counts and notices work as usual). It runs every minute on the database's own scheduler
--    (pg_cron, like the notification sender); where pg_cron is missing (the PGlite tests) only the function exists.
-- 3. A post whose writer can no longer read the space when it comes due is not sent; it stays on their Scheduled
--    page marked "Not sent" until they remove it, or 7 days pass. Sent rows are dropped a day after sending.
-- 4. Plain text only: pictures, @mentions and pins are for posting now. The week's services posted to each duty
--    department space (tk-s07) are built on this with the department spaces (plan step tk-p08).
-- Hosted: tested migration; the coordinator decides the release (Anthony's rule of 2026-12-18).
-- Rollback (only while nothing is waiting): select cron.unschedule('lvz-talk-scheduled') where it exists; drop
-- talk_scheduled, talk_cmd_schedule, talk_send_scheduled, talk_scheduled_list (both schemas); restore
-- talk_command_more from 20261219080000 and talk_maintenance from 20261218200100.
begin;

create table app_private.talk_scheduled(
 id uuid primary key default gen_random_uuid(),
 space_id uuid not null references app_private.talk_spaces on delete cascade,
 author_id uuid not null references public.members on delete cascade,
 body text not null check(length(btrim(body)) between 1 and 2000),
 send_at timestamptz not null,
 created_at timestamptz not null default clock_timestamp(),
 sent_at timestamptz,
 message_id uuid references app_private.talk_messages on delete set null,
 not_sent text check(not_sent in ('access','limit'))
);
create index talk_scheduled_due_idx on app_private.talk_scheduled(send_at) where sent_at is null and not_sent is null;
create index talk_scheduled_author_idx on app_private.talk_scheduled(author_id,send_at);
alter table app_private.talk_scheduled enable row level security;
revoke all on app_private.talk_scheduled from public,anon,authenticated,service_role;

-- ---- Commands ----
-- schedule.create {spaceId, body, sendAt}; schedule.cancel {scheduleId} (your own, waiting or not sent).
create function app_private.talk_cmd_schedule(p_actor uuid,p jsonb) returns jsonb language plpgsql volatile set search_path='' as $$
declare a uuid:=p_actor;op text:=p->>'op';s app_private.talk_spaces;v_text text;v_at timestamptz;v_id uuid;begin
 if op='schedule.create' then
  perform app_private.gg_keys(p,array['op','requestId','spaceId','body','sendAt']);
  select * into s from app_private.talk_spaces where id=app_private.gg_uuid(p->'spaceId');
  if not found or not app_private.talk_reads_space(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  v_text:=app_private.talk_text(p->'body',2000);
  if v_text is null then raise exception 'TALK_EMPTY' using errcode='23514';end if;
  if jsonb_typeof(p->'sendAt') is distinct from 'string' or (p->>'sendAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+(Z|[+-][0-9]{2}:?[0-9]{2})$' then raise exception 'TALK_INVALID' using errcode='22023';end if;
  begin v_at:=(p->>'sendAt')::timestamptz;exception when others then raise exception 'TALK_INVALID' using errcode='22023';end;
  if v_at<clock_timestamp()+interval '1 minute' or v_at>clock_timestamp()+interval '30 days' then raise exception 'TALK_SCHEDULE_TIME' using errcode='23514';end if;
  perform pg_advisory_xact_lock(hashtextextended('talk_scheduled:'||a::text,0));
  if (select count(*) from app_private.talk_scheduled where author_id=a and sent_at is null and not_sent is null)>=20 then raise exception 'TALK_LIMIT' using errcode='23514';end if;
  insert into app_private.talk_scheduled(space_id,author_id,body,send_at) values(s.id,a,v_text,v_at) returning id into v_id;
  return jsonb_build_object('ok',true,'id',v_id);

 elsif op='schedule.cancel' then
  perform app_private.gg_keys(p,array['op','requestId','scheduleId']);
  delete from app_private.talk_scheduled where id=app_private.gg_uuid(p->'scheduleId') and author_id=a and sent_at is null returning id into v_id;
  if v_id is null then raise exception 'TALK_SCHEDULE_GONE' using errcode='23514';end if;
  return jsonb_build_object('ok',true,'id',v_id);
 end if;
 return null;
end $$;

create or replace function app_private.talk_command_more(p_actor uuid,p jsonb) returns jsonb language plpgsql volatile set search_path='' as $$
begin
 case p->>'op'
  when 'message.forward' then return app_private.talk_cmd_forward(p_actor,p);
  when 'message.save' then return app_private.talk_cmd_save(p_actor,p);
  when 'poll.create','poll.vote','poll.close' then return app_private.talk_cmd_poll(p_actor,p);
  when 'schedule.create','schedule.cancel' then return app_private.talk_cmd_schedule(p_actor,p);
  else return null;
 end case;
end $$;

-- ---- Clean up: sent rows after a day, "not sent" rows after a week ----
create function app_private.talk_scheduled_cleanup() returns void language sql volatile set search_path='' as $$
 delete from app_private.talk_scheduled where (sent_at is not null and sent_at<clock_timestamp()-interval '1 day')
  or (not_sent is not null and send_at<clock_timestamp()-interval '7 days') $$;

-- ---- Sending: what is due goes out as the writer, if they still have Talk and can still read the space ----
create function app_private.talk_send_scheduled() returns integer language plpgsql volatile security definer set search_path='' as $$
declare r app_private.talk_scheduled;s app_private.talk_spaces;m app_private.talk_messages;n integer:=0;begin
 for r in select * from app_private.talk_scheduled where sent_at is null and not_sent is null and send_at<=clock_timestamp()
  order by send_at,id limit 500 for update skip locked loop
  select * into s from app_private.talk_spaces where id=r.space_id;
  -- The same checks a live post gets: Talk access (an enabled account link) and the space itself.
  if not app_private.gg_has_access(r.author_id) or not app_private.talk_reads_space(r.author_id,s) then
   update app_private.talk_scheduled set not_sent='access' where id=r.id;continue;
  end if;
  if (select count(*) from app_private.talk_messages where author_id=r.author_id and created_at>clock_timestamp()-interval '1 day')>=200 then
   update app_private.talk_scheduled set not_sent='limit' where id=r.id;continue;
  end if;
  insert into app_private.talk_messages(space_id,author_id,kind,body) values(r.space_id,r.author_id,'message',r.body) returning * into m;
  update app_private.talk_scheduled set sent_at=m.created_at,message_id=m.id where id=r.id;
  n:=n+1;
 end loop;
 perform app_private.talk_scheduled_cleanup();
 return n;
end $$;

-- ---- The Scheduled page: the member's own waiting posts, soonest first, then any that were not sent ----
create function app_private.talk_scheduled_list() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.talk_actor();begin
 return (select jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object('id',t.id,'spaceId',s.id,'spaceKind',s.kind,
   'spaceName',app_private.talk_space_name(s),'body',t.body,'sendAt',t.send_at,'createdAt',t.created_at,'notSent',t.not_sent)
   order by (t.not_sent is not null),t.send_at,t.id),'[]'::jsonb))
  from app_private.talk_scheduled t join app_private.talk_spaces s on s.id=t.space_id
  where t.author_id=a and t.sent_at is null);
end $$;
create function public.talk_scheduled_list() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.talk_scheduled_list()$$;

do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where (n.nspname='app_private' and p.proname in ('talk_cmd_schedule','talk_command_more','talk_send_scheduled','talk_scheduled_list','talk_scheduled_cleanup'))
   or (n.nspname='public' and p.proname='talk_scheduled_list') loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;
end $$;
grant execute on function app_private.talk_scheduled_list(),public.talk_scheduled_list() to authenticated;

-- Every minute on the database's own scheduler, where it exists.
do $outer$
begin
 if not exists(select 1 from pg_available_extensions where name='pg_cron') then
  raise notice 'pg_cron is not available; scheduled Talk posts are sent only when talk_send_scheduled() is called';
  return;
 end if;
 create extension if not exists pg_cron;
 perform cron.schedule('lvz-talk-scheduled','* * * * *','select app_private.talk_send_scheduled()');
end $outer$;
commit;
