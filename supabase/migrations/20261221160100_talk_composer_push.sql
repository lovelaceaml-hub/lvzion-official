-- Connect new authenticated composer posts to the Talk producer behind an independent, default-off gate.
begin;

create table app_private.talk_push_producer_settings (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false
);
alter table app_private.talk_push_producer_settings enable row level security;
revoke all on app_private.talk_push_producer_settings from public,anon,authenticated,service_role;
insert into app_private.talk_push_producer_settings default values;

create function app_private.talk_push_plain_structure(p_message uuid) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from app_private.talk_messages m
 join app_private.talk_messages root on root.id=coalesce(m.parent_id,m.id) and root.space_id=m.space_id
 join app_private.talk_spaces space on space.id=m.space_id
 where space.kind in ('group','unit','department') and m.id=p_message and m.deleted_at is null and root.deleted_at is null
  and m.kind='message' and root.kind='message' and m.body is not null and root.body is not null
  and not exists(select 1 from app_private.talk_cards x where x.message_id in (m.id,root.id))
  and not exists(select 1 from app_private.talk_polls x where x.message_id in (m.id,root.id))
  and not exists(select 1 from app_private.talk_forwards x where x.message_id in (m.id,root.id))
  and not exists(select 1 from app_private.talk_files x where x.message_id in (m.id,root.id)))
$$;

create or replace function app_private.talk_push_ordinary_context(p_message uuid) returns boolean
language sql stable set search_path='' as $$
 select app_private.talk_push_plain_structure(p_message) and exists(
  select 1 from app_private.talk_messages m
  join app_private.talk_messages root on root.id=coalesce(m.parent_id,m.id)
  join app_private.talk_push_contexts message_context on message_context.message_id=m.id
  join app_private.talk_push_contexts root_context on root_context.message_id=root.id
  where m.id=p_message and message_context.context='ordinary' and root_context.context='ordinary'
   and message_context.edited_at is not distinct from m.edited_at
   and root_context.edited_at is not distinct from root.edited_at)
$$;

create function app_private.talk_stage_composer_push(p_message uuid) returns integer
language plpgsql volatile set search_path='' as $$
declare added integer;
begin
 insert into app_private.push_outbox(member_id,kind,title,body,url,reference,created_at)
 select recipient.id,'talk','Talk','You have an update in Talk.','/talk','talk:'||m.id,m.created_at
 from app_private.talk_messages m join app_private.talk_spaces s on s.id=m.space_id
 cross join lateral app_private.talk_people(s) recipient(id)
 where m.id=p_message and m.created_at between now()-interval '1 day' and clock_timestamp()
  and app_private.has_member_account(recipient.id)
  and app_private.talk_push_recipient(recipient.id,m.id)
  and not app_private.talk_push_quiet_at(recipient.id,m.created_at)
  and not app_private.talk_push_quiet_at(recipient.id,now())
  and exists(select 1 from app_private.push_subscriptions p where p.member_id=recipient.id)
 on conflict(member_id,reference) do nothing;
 get diagnostics added=row_count;
 return added;
end $$;

create or replace function app_private.talk_queue_ordinary(p_message uuid) returns integer
language sql volatile set search_path='' as $$
 select case when app_private.talk_push_ordinary_context(p_message)
  then app_private.talk_stage_composer_push(p_message) else 0 end
$$;

-- Only a newly committed normal composer post reaches this helper. A plain reply also needs its
-- current root to have been classified through the ordinary composer path.
create function app_private.talk_classify_composer_push(p_actor uuid,p_message uuid) returns void
language plpgsql volatile set search_path='' as $$
declare m app_private.talk_messages;
begin
 if not exists(select 1 from app_private.talk_push_producer_settings where enabled) then return;end if;
 select * into m from app_private.talk_messages where id=p_message and author_id=p_actor and deleted_at is null;
 if not found then return;end if;
 if app_private.talk_push_plain_structure(m.id)
  and (m.parent_id is null or app_private.talk_push_ordinary_context(m.parent_id))
 then
  insert into app_private.talk_push_contexts(message_id,context,edited_at) values(m.id,'ordinary',m.edited_at)
  on conflict(message_id) do nothing;
 end if;
 perform app_private.talk_stage_composer_push(m.id);
end $$;

-- Preserve all current command, receipt and room authorization rules in the existing implementation.
alter function app_private.talk_command(jsonb) rename to talk_command_without_push;
revoke all on function app_private.talk_command_without_push(jsonb) from public,anon,authenticated,service_role;

create function app_private.talk_command(p_command jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare actor uuid; req uuid; replay boolean; result jsonb;
begin
 if p_command->>'op' is distinct from 'message.post'
  or not exists(select 1 from app_private.talk_push_producer_settings where enabled) then
  return app_private.talk_command_without_push(p_command);
 end if;

 actor:=app_private.talk_actor();
 req:=app_private.gg_uuid(p_command->'requestId');
 perform pg_advisory_xact_lock(hashtextextended('talk-composer-post:'||actor::text||':'||req::text,0));
 replay:=exists(select 1 from app_private.talk_receipts r where r.actor_id=actor and r.request_id=req);
 result:=app_private.talk_command_without_push(p_command);
 if not replay and result->'ok'='true'::jsonb then
  begin
   perform app_private.talk_classify_composer_push(actor,(result->>'id')::uuid);
  exception when others then
   -- Phone delivery failure must not undo a successful Talk post.
   null;
  end;
 end if;
 return result;
end $$;

revoke all on function app_private.talk_command(jsonb),app_private.talk_push_plain_structure(uuid),
 app_private.talk_stage_composer_push(uuid),app_private.talk_classify_composer_push(uuid,uuid)
 from public,anon,authenticated,service_role;
grant execute on function app_private.talk_command(jsonb) to authenticated;

create or replace function public.talk_command(p_command jsonb) returns jsonb
language sql volatile security invoker set search_path='' as $$
 select app_private.talk_command(p_command)
$$;

commit;
