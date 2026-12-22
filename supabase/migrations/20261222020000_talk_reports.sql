-- Talk reporting (tk-p07). Cases grant no access to conversations or files.
begin;

create table app_private.talk_reports(
 id uuid primary key default gen_random_uuid(),
 -- Keep the case reference when ordinary message maintenance deletes its target.
 message_id uuid not null,
 space_id uuid not null references app_private.talk_spaces on delete cascade,
 author_id uuid,
 reporter_id uuid not null references public.members on delete cascade,
 reason text,
 created_at timestamptz not null default clock_timestamp(),
 closed_at timestamptz,
 outcome text check(outcome in ('dismissed','removed','expired')),
 unique(message_id,reporter_id),
 check((closed_at is null and outcome is null and reason is not null)
    or (closed_at is not null and outcome is not null and reason is null))
);
create index talk_reports_space on app_private.talk_reports(space_id);
create index talk_reports_closed on app_private.talk_reports(closed_at) where closed_at is not null;
alter table app_private.talk_reports enable row level security;
revoke all on app_private.talk_reports from public,anon,authenticated,service_role;

create function app_private.talk_report_can_remove(p_actor uuid,s app_private.talk_spaces)
returns boolean language sql stable set search_path='' as $$
 select app_private.talk_reads_space(p_actor,s) and app_private.talk_moderates(p_actor,s)
$$;

create function app_private.talk_report_can_review(
 p_actor uuid,r app_private.talk_reports,s app_private.talk_spaces
) returns boolean language sql stable set search_path='' as $$
 select p_actor is distinct from r.author_id
  and (r.closed_at is null or r.closed_at>now()-interval '90 days')
  and (app_private.talk_report_can_remove(p_actor,s)
    or (app_private.is_owner(p_actor) and (r.closed_at is not null or app_private.talk_space_open(s))))
$$;

create function app_private.talk_report_metadata(r app_private.talk_reports)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',r.id,'createdAt',r.created_at,'closedAt',r.closed_at,'outcome',r.outcome)
$$;

create function public.talk_report_submit(p_message_id uuid,p_reason text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=app_private.talk_actor(); m app_private.talk_messages; report_id uuid; reason_text text;
begin
 -- The ordinary loader checks current space access and locks before any report is written.
 m:=app_private.talk_load_message(p_message_id,actor);
 actor:=app_private.talk_actor();
 reason_text:=app_private.talk_text(to_jsonb(p_reason),500);
 if reason_text is null then raise exception 'TALK_INVALID' using errcode='22023'; end if;
 insert into app_private.talk_reports(message_id,space_id,author_id,reporter_id,reason)
 values(m.id,m.space_id,m.author_id,actor,reason_text)
 -- Return the first case without changing any decision or reason, even if cleanup is racing.
 on conflict(message_id,reporter_id) do update set id=app_private.talk_reports.id
 returning id into report_id;
 return jsonb_build_object('id',report_id);
end $$;

create function public.talk_report_queue()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=app_private.talk_actor();
begin
 return (
  with eligible as (
   select r.* from app_private.talk_reports r join app_private.talk_spaces s on s.id=r.space_id
   where app_private.talk_report_can_review(actor,r,s)
  ), page as (
   select app_private.talk_report_metadata(r) item,r.closed_at,r.created_at,r.id
   from eligible r order by (r.closed_at is not null),r.created_at desc,r.id limit 100
  )
  select jsonb_build_object('openCount',(select count(*) from eligible where closed_at is null),
   'cases',coalesce(jsonb_agg(item order by (closed_at is not null),created_at desc,id),'[]'::jsonb)) from page
 );
end $$;

create function public.talk_report_get(p_report_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=app_private.talk_actor(); r app_private.talk_reports; s app_private.talk_spaces; result jsonb;
begin
 select * into r from app_private.talk_reports where id=p_report_id;
 select * into s from app_private.talk_spaces where id=r.space_id;
 if s.id is null or not app_private.talk_report_can_review(actor,r,s) then
  raise exception 'TALK_DENIED' using errcode='42501';
 end if;
 result:=app_private.talk_report_metadata(r)||jsonb_build_object('reporter',(
  select jsonb_build_object('id',m.id,'name',m.display_name) from public.members m where m.id=r.reporter_id));
 if r.closed_at is not null then return result; end if;
 return result||jsonb_build_object('reason',r.reason,'canRemove',true,
  'text',(select body from app_private.talk_messages where id=r.message_id and deleted_at is null));
end $$;

-- Ordinary deletion or expiry closes the case and wipes the report reason in the same transaction.
create function app_private.talk_report_target_gone()
returns trigger language plpgsql set search_path='' as $$
declare final_outcome text;
begin
 if tg_op='DELETE' then final_outcome:='expired';
 elsif old.deleted_at is null and new.deleted_at is not null then
  final_outcome:=case when new.deleted_by is null then 'expired' else 'removed' end;
 else return null;
 end if;
 update app_private.talk_reports set outcome=final_outcome,closed_at=clock_timestamp(),reason=null
 where message_id=old.id and closed_at is null;
 return null;
end $$;

create trigger talk_report_target_gone after update of deleted_at or delete on app_private.talk_messages
for each row execute function app_private.talk_report_target_gone();

create function public.talk_report_resolve(p_report_id uuid,p_outcome text,p_confirm boolean default false)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=app_private.talk_actor(); r app_private.talk_reports; s app_private.talk_spaces;
begin
 if p_outcome is null or p_outcome not in ('dismissed','removed')
    or (p_outcome='removed' and p_confirm is distinct from true) then
  raise exception 'TALK_INVALID' using errcode='22023';
 end if;
 -- Match message removal's lock order. Recheck the case after the message lock.
 select * into r from app_private.talk_reports where id=p_report_id;
 perform 1 from app_private.talk_messages where id=r.message_id for update;
 select * into r from app_private.talk_reports where id=p_report_id for update;
 actor:=app_private.talk_actor();
 select * into s from app_private.talk_spaces where id=r.space_id;
 if s.id is null or not app_private.talk_report_can_review(actor,r,s) then
  raise exception 'TALK_DENIED' using errcode='42501';
 end if;
 if r.closed_at is not null then
  if r.outcome<>p_outcome then raise exception 'TALK_REPORT_CLOSED' using errcode='40001'; end if;
 elsif p_outcome='removed' then
  if app_private.talk_report_can_remove(actor,s) then
   perform public.talk_command(jsonb_build_object(
    'op','message.remove','requestId',gen_random_uuid(),'messageId',r.message_id));
  else
   -- Only the owner can reach this branch. Use the same cleanup on this locked target.
   perform app_private.talk_clear_message(r.message_id,actor);
   delete from app_private.talk_mentions where message_id=r.message_id;
   update app_private.talk_messages set mention_leaders=false,mention_all=false where id=r.message_id;
   insert into app_private.talk_audit(actor_id,operation,target_id)
   values(actor,'message.remove',r.message_id);
  end if;
 else
  update app_private.talk_reports set outcome=p_outcome,closed_at=clock_timestamp(),reason=null where id=r.id;
 end if;
 return jsonb_build_object('id',r.id,'outcome',p_outcome);
end $$;

create function app_private.talk_report_cleanup() returns void
language sql volatile security definer set search_path='' as $$
 delete from app_private.talk_reports where closed_at<=now()-interval '90 days'
$$;

create or replace function public.talk_maintenance() returns jsonb
language plpgsql volatile security invoker set search_path='' as $$
declare result jsonb;
begin
 result:=app_private.talk_maintenance();
 perform app_private.talk_prayer_cleanup();
 perform app_private.talk_report_cleanup();
 return result;
end $$;

revoke all on function app_private.talk_report_cleanup(),app_private.talk_report_target_gone(),
 app_private.talk_report_can_remove(uuid,app_private.talk_spaces),
 app_private.talk_report_can_review(uuid,app_private.talk_reports,app_private.talk_spaces),
 app_private.talk_report_metadata(app_private.talk_reports),
 public.talk_report_submit(uuid,text),public.talk_report_queue(),
 public.talk_report_get(uuid),public.talk_report_resolve(uuid,text,boolean)
 from public,anon,authenticated,service_role;
grant execute on function app_private.talk_report_cleanup() to service_role;
grant execute on function public.talk_report_submit(uuid,text),public.talk_report_queue(),
 public.talk_report_get(uuid),public.talk_report_resolve(uuid,text,boolean) to authenticated;

commit;
