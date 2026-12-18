-- Prayer replies use Talk's group-board access and moderation without becoming board messages.
-- No prayer text, attachments, mentions, forwarding, notifications or Realtime events are copied.
begin;

create table app_private.talk_prayer_threads (
 prayer_id uuid primary key references app_private.gg_care(id) on delete cascade,
 audience_version integer not null default 1,
 closed boolean not null default false
);

create table app_private.talk_prayer_replies (
 id uuid primary key default gen_random_uuid(),
 prayer_id uuid not null references app_private.talk_prayer_threads(prayer_id) on delete cascade,
 audience_version integer not null,
 author_id uuid not null references public.members(id) on delete restrict,
 body text check (body is null or length(btrim(body)) between 1 and 2000),
 created_at timestamptz not null default clock_timestamp(),
 edited_at timestamptz,
 removed_at timestamptz,
 removed_by uuid references public.members(id) on delete restrict,
 check ((body is null) = (removed_at is not null)),
 check ((removed_by is null) = (removed_at is null))
);
create index talk_prayer_replies_thread_idx
 on app_private.talk_prayer_replies(prayer_id,audience_version,created_at desc,id desc) where removed_at is null;
create index talk_prayer_replies_author_idx on app_private.talk_prayer_replies(author_id,created_at);
create index talk_prayer_replies_expiry_idx on app_private.talk_prayer_replies(created_at);

create table app_private.talk_prayer_receipts (
 actor_id uuid not null references public.members(id) on delete restrict,
 request_id uuid not null,
 prayer_id uuid not null references app_private.talk_prayer_threads(prayer_id) on delete cascade,
 audience_version integer not null,
 digest bytea not null,
 target_id uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key (actor_id,request_id)
);
create index talk_prayer_receipts_expiry_idx on app_private.talk_prayer_receipts(created_at);

alter table app_private.talk_prayer_threads enable row level security;
alter table app_private.talk_prayer_replies enable row level security;
alter table app_private.talk_prayer_receipts enable row level security;
revoke all on app_private.talk_prayer_threads,app_private.talk_prayer_replies,app_private.talk_prayer_receipts
 from public,anon,authenticated,service_role;

-- Answered and reopened keep the thread. A changed audience can never pick up old replies.
create function app_private.talk_prayer_invalidate() returns trigger
language plpgsql set search_path='' as $$
begin
 update app_private.talk_prayer_threads
 set audience_version=audience_version+1,closed=false where prayer_id=new.id;
 return new;
end $$;

create trigger talk_prayer_invalidate after update of group_id,kind,visibility,removed_at on app_private.gg_care
 for each row when (
  old.group_id is distinct from new.group_id or old.kind is distinct from new.kind
  or old.visibility is distinct from new.visibility or old.removed_at is distinct from new.removed_at
 ) execute function app_private.talk_prayer_invalidate();

create function app_private.talk_prayer_board(p_actor uuid,c app_private.gg_care)
returns app_private.talk_spaces language plpgsql stable set search_path='' as $$
declare board app_private.talk_spaces;
begin
 if c.id is not null and app_private.gg_has_access(p_actor) and c.kind='prayer'
   and c.visibility='group' and c.removed_at is null
   and (c.status='open' or c.done_at>now()-interval '30 days')
   and app_private.gg_reads_care(p_actor,c) then
  select * into board from app_private.talk_spaces s
   where s.kind='group' and s.group_id=c.group_id and app_private.talk_reads_space(p_actor,s);
 end if;
 if board.id is null then raise exception 'TALK_DENIED' using errcode='42501'; end if;
 return board;
end $$;

create function public.talk_prayer_thread(p_prayer uuid,p_before uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 actor uuid:=app_private.talk_actor();
 prayer app_private.gg_care;
 board app_private.talk_spaces;
 thread app_private.talk_prayer_threads;
 cursor_row app_private.talk_prayer_replies;
 moderator boolean;
 cutoff timestamptz:=now()-interval '90 days';
begin
 select * into prayer from app_private.gg_care where id=p_prayer;
 board:=app_private.talk_prayer_board(actor,prayer);
 moderator:=app_private.talk_moderates(actor,board);
 select * into thread from app_private.talk_prayer_threads where prayer_id=p_prayer;

 if p_before is not null then
  select * into cursor_row from app_private.talk_prayer_replies r
   where r.id=p_before and r.prayer_id=p_prayer and r.audience_version=thread.audience_version
     and r.removed_at is null and r.created_at>=cutoff;
  if not found then raise exception 'TALK_DENIED' using errcode='42501'; end if;
 end if;

 return jsonb_build_object(
  'prayerId',p_prayer,'closed',coalesce(thread.closed,false),'canModerate',moderator,
  'replyCount',(select count(*) from app_private.talk_prayer_replies r
    where r.prayer_id=p_prayer and r.audience_version=thread.audience_version
      and r.removed_at is null and r.created_at>=cutoff),
  'replies',coalesce((select jsonb_agg(jsonb_build_object(
    'id',r.id,'author',m.display_name,'body',r.body,'createdAt',r.created_at,'editedAt',r.edited_at,
    'canEdit',r.author_id=actor and r.created_at>=now()-interval '24 hours',
    'canRemove',r.author_id=actor or moderator
   ) order by r.created_at desc,r.id desc)
   from (
    select r.* from app_private.talk_prayer_replies r
     where r.prayer_id=p_prayer and r.audience_version=thread.audience_version
       and r.removed_at is null and r.created_at>=cutoff
       and (p_before is null or (r.created_at,r.id)<(cursor_row.created_at,cursor_row.id))
     order by r.created_at desc,r.id desc limit 50
   ) r join public.members m on m.id=r.author_id),'[]'::jsonb)
 );
end $$;

-- Hold the current authorization rows through the write. The parent itself is locked separately.
create function app_private.talk_prayer_lock_access(p_actor uuid,p_group uuid) returns void
language plpgsql set search_path='' as $$
begin
 perform 1 from public.members where id=p_actor for share;
 perform 1 from app_private.account_links where member_id=p_actor and auth_user_id=auth.uid() for share;
 perform 1 from auth.users u join auth.sessions s on s.user_id=u.id
  where u.id=auth.uid() and s.id::text=(auth.jwt()->>'session_id') for share of u,s;
 perform 1 from app_private.app_modules where module_key='group-goals' for share;
 perform 1 from public.church_groups g join public.age_categories c on c.id=g.age_category_id
  where g.id=p_group for share of g,c;
 perform 1 from public.member_placements
  where member_id=p_actor and ended_at is null for share;
 perform 1 from public.church_units u join public.member_placements p on p.unit_id=u.id
  where p.member_id=p_actor and p.group_id=p_group and p.ended_at is null for share of u;
 perform 1 from app_private.role_assignments
  where member_id=p_actor and group_id=p_group and role_key='group_leader' and ended_at is null for share;
end $$;

create function public.talk_prayer_command(p_command jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
 actor uuid:=app_private.talk_actor();
 op text:=p_command->>'op';
 command_request uuid;
 source_prayer uuid;
 prayer app_private.gg_care;
 board app_private.talk_spaces;
 thread app_private.talk_prayer_threads;
 receipt app_private.talk_prayer_receipts;
 reply app_private.talk_prayer_replies;
 fingerprint bytea;
 target uuid;
 message_body text;
begin
 if jsonb_typeof(p_command) is distinct from 'object' or octet_length(p_command::text)>8192
   or op is null or op not in ('reply.post','reply.edit','reply.remove','thread.close') then
  raise exception 'TALK_INVALID' using errcode='22023';
 end if;
 perform app_private.gg_keys(p_command,case op
  when 'reply.post' then array['op','requestId','prayerId','body']
  when 'reply.edit' then array['op','requestId','prayerId','replyId','body']
  when 'reply.remove' then array['op','requestId','prayerId','replyId']
  else array['op','requestId','prayerId','closed'] end);
 command_request:=app_private.gg_uuid(p_command->'requestId');
 source_prayer:=app_private.gg_uuid(p_command->'prayerId');

 -- Reject unauthorized requests before taking locks. The authoritative check comes after locking.
 select * into prayer from app_private.gg_care c where c.id=source_prayer;
 perform app_private.talk_prayer_board(actor,prayer);
 perform pg_advisory_xact_lock(hashtextextended('talk_prayer_actor:'||actor,0));
 select * into prayer from app_private.gg_care c where c.id=source_prayer for update;
 perform app_private.talk_prayer_lock_access(actor,prayer.group_id);
 if app_private.talk_actor() is distinct from actor then raise exception 'TALK_DENIED' using errcode='42501'; end if;
 board:=app_private.talk_prayer_board(actor,prayer);

 insert into app_private.talk_prayer_threads(prayer_id) values(prayer.id) on conflict do nothing;
 select * into thread from app_private.talk_prayer_threads t where t.prayer_id=prayer.id;
 fingerprint:=sha256(convert_to(p_command::text,'UTF8'));
 select * into receipt from app_private.talk_prayer_receipts r
  where r.actor_id=actor and r.request_id=command_request;
 if found then
  if receipt.prayer_id<>prayer.id or receipt.audience_version<>thread.audience_version then
   raise exception 'TALK_DENIED' using errcode='42501';
  end if;
  if receipt.digest<>fingerprint then raise exception 'TALK_INVALID' using errcode='22023'; end if;
  return jsonb_build_object('ok',true,'id',receipt.target_id);
 end if;

 if op in ('reply.post','reply.edit') then
  message_body:=app_private.talk_text(p_command->'body',2000);
  if message_body is null then raise exception 'TALK_EMPTY' using errcode='23514'; end if;
 end if;

 if op='reply.post' then
  if thread.closed and not app_private.talk_moderates(actor,board) then
   raise exception 'TALK_CLOSED' using errcode='23514';
  end if;
  if (select count(*) from app_private.talk_prayer_replies r
       where r.author_id=actor and r.created_at>clock_timestamp()-interval '1 day')>=200 then
   raise exception 'TALK_LIMIT' using errcode='23514';
  end if;
  insert into app_private.talk_prayer_replies(prayer_id,audience_version,author_id,body)
   values(prayer.id,thread.audience_version,actor,message_body) returning id into target;
 elsif op='thread.close' then
  if not app_private.talk_moderates(actor,board) then raise exception 'TALK_DENIED' using errcode='42501'; end if;
  if jsonb_typeof(p_command->'closed') is distinct from 'boolean' then raise exception 'TALK_INVALID' using errcode='22023'; end if;
  update app_private.talk_prayer_threads t set closed=(p_command->>'closed')::boolean where t.prayer_id=prayer.id;
  target:=prayer.id;
 else
  select * into reply from app_private.talk_prayer_replies r
   where r.id=app_private.gg_uuid(p_command->'replyId') and r.prayer_id=prayer.id
     and r.audience_version=thread.audience_version and r.removed_at is null
     and r.created_at>=clock_timestamp()-interval '90 days' for update;
  if not found then raise exception 'TALK_DENIED' using errcode='42501'; end if;
  if op='reply.edit' then
   if reply.author_id<>actor then raise exception 'TALK_DENIED' using errcode='42501'; end if;
   if reply.created_at<clock_timestamp()-interval '24 hours' then raise exception 'TALK_EDIT_LATE' using errcode='23514'; end if;
   update app_private.talk_prayer_replies set body=message_body,edited_at=clock_timestamp() where id=reply.id;
  else
   if reply.author_id<>actor and not app_private.talk_moderates(actor,board) then
    raise exception 'TALK_DENIED' using errcode='42501';
   end if;
   update app_private.talk_prayer_replies set body=null,removed_at=clock_timestamp(),removed_by=actor where id=reply.id;
  end if;
  target:=reply.id;
 end if;

 insert into app_private.talk_prayer_receipts(actor_id,request_id,prayer_id,audience_version,digest,target_id)
  values(actor,command_request,prayer.id,thread.audience_version,fingerprint,target);
 return jsonb_build_object('ok',true,'id',target);
end $$;

-- Reuse the existing service-only maintenance RPC and preserve its result for callers.
create function app_private.talk_prayer_cleanup() returns void
language plpgsql volatile security definer set search_path='' as $$
begin
 delete from app_private.talk_prayer_replies where created_at<now()-interval '90 days';
 delete from app_private.talk_prayer_receipts where created_at<now()-interval '30 days';
end $$;

create or replace function public.talk_maintenance() returns jsonb
language plpgsql volatile security invoker set search_path='' as $$
declare result jsonb;
begin
 result:=app_private.talk_maintenance();
 perform app_private.talk_prayer_cleanup();
 return result;
end $$;

revoke all on function app_private.talk_prayer_cleanup() from public,anon,authenticated,service_role;
grant execute on function app_private.talk_prayer_cleanup() to service_role;

revoke all on function app_private.talk_prayer_invalidate(),app_private.talk_prayer_board(uuid,app_private.gg_care),
 app_private.talk_prayer_lock_access(uuid,uuid),public.talk_prayer_thread(uuid,uuid),public.talk_prayer_command(jsonb)
 from public,anon,authenticated,service_role;
grant execute on function public.talk_prayer_thread(uuid,uuid),public.talk_prayer_command(jsonb) to authenticated;

commit;
