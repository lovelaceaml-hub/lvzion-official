-- Talk Slice 2: replies under a message, mentions, and the small rules that come with them
-- (Talk plan step tk-p05; features tk-f13, tk-f14, tk-f18 to tk-f22, tk-f26 to tk-f29, tk-f33, tk-f34, tk-f48).
-- Anthony's Talk answers of 2026-12-18 apply: replies one level deep (tk-d06 a), only a space's leaders may notify
-- everyone (tk-d07 a), threads inbox on (tk-f21), no private messages. Notes: docs/talk/README.md.
--
-- What this adds
-- 1. A reply belongs to one top level message in the same space (parent_id). A reply to a reply is refused.
--    Replies do not make the space unread; they reach the people who follow that thread.
-- 2. Following is automatic: the author of the message, everyone who replied and everyone named in the thread.
--    "Stop telling me about this" mutes one thread for one member (talk_thread_mutes).
-- 3. A read position per member per thread (talk_thread_reads), so a thread shows what is new.
-- 4. Mentions are stored as rows (talk_mentions), resolved when posting and never parsed from text when read.
--    Only people who can read the space can be named. @leaders names the space's leaders; @everyone is for the
--    space's leaders only.
-- 5. "For you": a count per space of what names you or answers you (mentions and replies in threads you follow).
-- 6. A leader can close replies on a message. Edits are possible for 24 hours. At most 5 pinned messages a space.
-- 7. A removed message that has replies stays as a "removed" line so the replies still make sense.
-- Hosted: tested migration; the coordinator decides the release (Anthony's rule of 2026-12-18).
-- Rollback (only while no replies or mentions exist): drop the talk_mentions, talk_thread_reads and
-- talk_thread_mutes tables, the parent_id, replies_closed, mention_leaders and mention_all columns, the
-- talk_thread functions, and restore the talk_* functions from 20261218150000.
begin;

alter table app_private.talk_messages
 add column parent_id uuid references app_private.talk_messages on delete restrict,
 add column replies_closed boolean not null default false,
 add column mention_leaders boolean not null default false,
 add column mention_all boolean not null default false,
 add constraint talk_messages_parent_check check(parent_id is null or (parent_id<>id and not pinned and not replies_closed and kind='message'));
create index talk_messages_parent_idx on app_private.talk_messages(parent_id,created_at) where parent_id is not null;

create table app_private.talk_mentions(
 message_id uuid not null references app_private.talk_messages on delete cascade,
 member_id uuid not null references public.members on delete restrict,
 primary key(message_id,member_id)
);
create index talk_mentions_member_idx on app_private.talk_mentions(member_id);
create table app_private.talk_thread_reads(
 member_id uuid not null references public.members on delete cascade,
 message_id uuid not null references app_private.talk_messages on delete cascade,
 read_at timestamptz not null,
 primary key(member_id,message_id)
);
create table app_private.talk_thread_mutes(
 member_id uuid not null references public.members on delete cascade,
 message_id uuid not null references app_private.talk_messages on delete cascade,
 created_at timestamptz not null default clock_timestamp(),
 primary key(member_id,message_id)
);
do $$ declare t text;begin
 foreach t in array array['talk_mentions','talk_thread_reads','talk_thread_mutes'] loop
  execute format('alter table app_private.%I enable row level security',t);
  execute format('revoke all on app_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- ---- Who is in a space, and what is for you ----
-- Everyone who can read the space and may use Talk. Worked out each time, never stored (tk-f62).
create function app_private.talk_people(s app_private.talk_spaces) returns setof uuid language sql stable set search_path='' as $$
 select m.id from public.members m where app_private.talk_reads_space(m.id,s) and app_private.gg_has_access(m.id) $$;
-- A member follows a thread when they wrote it, replied in it, were named in it by name, or lead the space and
-- @leaders was used in it; and has not muted it. @everyone does not make the whole space follow: an announcement
-- would otherwise tell everyone about every reply (the @everyone message itself is still for everyone).
create function app_private.talk_follows(p_member uuid,p_parent uuid) returns boolean language sql stable set search_path='' as $$
 select coalesce(not exists(select 1 from app_private.talk_thread_mutes x where x.member_id=p_member and x.message_id=p_parent)
  and exists(select 1 from app_private.talk_messages t where (t.id=p_parent or t.parent_id=p_parent)
   and (t.author_id=p_member or exists(select 1 from app_private.talk_mentions n where n.message_id=t.id and n.member_id=p_member)
    or (t.mention_leaders and app_private.talk_moderates(p_member,(select s from app_private.talk_spaces s where s.id=t.space_id))))),false) $$;
-- Does this message name the member (by name, as a leader, or as everyone)?
create function app_private.talk_names(p_member uuid,m app_private.talk_messages,s app_private.talk_spaces) returns boolean language sql stable set search_path='' as $$
 select coalesce(m.mention_all or (m.mention_leaders and app_private.talk_moderates(p_member,s))
  or exists(select 1 from app_private.talk_mentions n where n.message_id=m.id and n.member_id=p_member),false) $$;
-- What is new in a space: top level messages from others after the read position. Replies are counted for the
-- people who follow their thread (talk_for_you_count), not for the whole space.
create or replace function app_private.talk_unread_count(p_member uuid,s app_private.talk_spaces) returns integer language sql stable set search_path='' as $$
 select count(*)::int from app_private.talk_messages m
 where m.space_id=s.id and m.parent_id is null and m.deleted_at is null and m.author_id is distinct from p_member
  and m.created_at>coalesce((select r.read_at from app_private.talk_reads r where r.member_id=p_member and r.space_id=s.id),'-infinity'::timestamptz) $$;
-- What is for you in a space: unread messages that name you (opening or answering their thread counts as reading them),
-- and unread replies in threads you follow.
create function app_private.talk_for_you_count(p_member uuid,s app_private.talk_spaces) returns integer language sql stable set search_path='' as $$
 select count(*)::int from app_private.talk_messages m
 where m.space_id=s.id and m.deleted_at is null and m.author_id is distinct from p_member
  and case when m.parent_id is null then
   app_private.talk_names(p_member,m,s)
   and m.created_at>coalesce((select r.read_at from app_private.talk_reads r where r.member_id=p_member and r.space_id=s.id),'-infinity'::timestamptz)
   and m.created_at>coalesce((select r.read_at from app_private.talk_thread_reads r where r.member_id=p_member and r.message_id=m.id),'-infinity'::timestamptz)
  else
   (app_private.talk_names(p_member,m,s) or app_private.talk_follows(p_member,m.parent_id))
   and m.created_at>coalesce((select r.read_at from app_private.talk_thread_reads r where r.member_id=p_member and r.message_id=m.parent_id),'-infinity'::timestamptz)
  end $$;

-- ---- How a message reads ----
create or replace function app_private.talk_message_json(m app_private.talk_messages,s app_private.talk_spaces,p_actor uuid,p_moderates boolean) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',m.id,'spaceId',m.space_id,'kind',m.kind,'body',m.body,'pinned',m.pinned,
  'authorId',m.author_id,'authorName',(select display_name from public.members where id=m.author_id),
  'createdAt',m.created_at,'edited',m.edited_at is not null,'mine',m.author_id=p_actor,
  'removed',m.deleted_at is not null,'parentId',m.parent_id,
  'canEdit',m.deleted_at is null and m.author_id=p_actor and m.kind='message' and m.created_at>clock_timestamp()-interval '24 hours',
  'canRemove',m.deleted_at is null and (m.author_id=p_actor or p_moderates),
  'canPin',m.deleted_at is null and m.kind='message' and m.parent_id is null and p_moderates,
  'canReply',m.deleted_at is null and m.parent_id is null and (not m.replies_closed or p_moderates),
  'canClose',m.deleted_at is null and m.parent_id is null and p_moderates,
  'repliesClosed',m.replies_closed,
  'replyCount',(select count(*)::int from app_private.talk_messages r where r.parent_id=m.id and r.deleted_at is null),
  'lastReplyAt',(select max(r.created_at) from app_private.talk_messages r where r.parent_id=m.id and r.deleted_at is null),
  'replyNew',case when m.parent_id is null then (select count(*)::int from app_private.talk_messages r where r.parent_id=m.id and r.deleted_at is null
    and r.author_id is distinct from p_actor and app_private.talk_follows(p_actor,m.id)
    and r.created_at>coalesce((select t.read_at from app_private.talk_thread_reads t where t.member_id=p_actor and t.message_id=m.id),'-infinity'::timestamptz)) else 0 end,
  'muted',exists(select 1 from app_private.talk_thread_mutes x where x.member_id=p_actor and x.message_id=coalesce(m.parent_id,m.id)),
  'mentions',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name) order by p.display_name,p.id)
    from app_private.talk_mentions n join public.members p on p.id=n.member_id where n.message_id=m.id),'[]'::jsonb),
  'mentionLeaders',m.mention_leaders,'mentionAll',m.mention_all,
  'forMe',m.author_id is distinct from p_actor and app_private.talk_names(p_actor,m,s),
  'files',case when m.deleted_at is null then app_private.talk_files_json(m.id) else '[]'::jsonb end,
  'reactions',case when m.deleted_at is null then app_private.talk_reactions_json(m.id,p_actor) else '[]'::jsonb end) $$;

-- ---- Reads ----
create or replace function app_private.talk_inbox(p_group uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.talk_actor();begin
 return jsonb_build_object('spaces',coalesce((select jsonb_agg(x.j order by x.g_own desc,x.gname,x.kind_order,x.sname,x.id) from (
  select s.id,coalesce(app_private.talk_group_of(s)=(app_private.gg_placement(a)).group_id,false) g_own,
   (select name from public.church_groups where id=app_private.talk_group_of(s)) gname,
   case s.kind when 'group' then 0 else 1 end kind_order,app_private.talk_space_name(s) sname,
   jsonb_build_object('id',s.id,'kind',s.kind,'name',app_private.talk_space_name(s),
    'groupId',app_private.talk_group_of(s),'groupName',(select name from public.church_groups where id=app_private.talk_group_of(s)),
    'unitId',s.unit_id,'unread',app_private.talk_unread_count(a,s),'forYou',app_private.talk_for_you_count(a,s),
    'lastAt',(select max(m.created_at) from app_private.talk_messages m where m.space_id=s.id and m.deleted_at is null),
    'leader',app_private.talk_moderates(a,s)) j
  from app_private.talk_my_spaces(a) s where p_group is null or app_private.talk_group_of(s)=p_group) x),'[]'::jsonb));
end $$;

create or replace function app_private.talk_unread() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.talk_actor();begin
 return (select jsonb_build_object('spaces',count(*) filter (where x.unread>0 or x.for_you>0)::int,'forYou',coalesce(sum(x.for_you),0)::int)
  from (select app_private.talk_unread_count(a,s) unread,app_private.talk_for_you_count(a,s) for_you from app_private.talk_my_spaces(a) s) x);
end $$;

-- One space: the newest 60 top level messages (or 60 before p_before). A removed message that still has replies
-- stays as a removed line. The first page also lists the people who can be named.
create or replace function app_private.talk_space(p_space uuid,p_before timestamptz) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.talk_actor();s app_private.talk_spaces;moderates boolean;begin
 select * into s from app_private.talk_spaces where id=p_space;
 if not found or not app_private.talk_reads_space(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
 moderates:=app_private.talk_moderates(a,s);
 return jsonb_build_object(
  'space',jsonb_build_object('id',s.id,'kind',s.kind,'name',app_private.talk_space_name(s),
   'groupId',app_private.talk_group_of(s),'groupName',(select name from public.church_groups where id=app_private.talk_group_of(s)),
   'unitId',s.unit_id,'leader',moderates,'canPost',true,
   'who',case s.kind when 'group' then 'Everyone placed in this group and its group leader can read this.'
    else 'This unit, its unit leader and the group leader can read this.' end),
  'me',jsonb_build_object('id',a,'name',(select display_name from public.members where id=a)),
  'readAt',(select r.read_at from app_private.talk_reads r where r.member_id=a and r.space_id=s.id),
  'messages',coalesce((select jsonb_agg(x.j order by x.c,x.id) from (
   select m.created_at c,m.id,app_private.talk_message_json(m,s,a,moderates) j from app_private.talk_messages m
   where m.space_id=s.id and m.parent_id is null
    and (m.deleted_at is null or exists(select 1 from app_private.talk_messages r where r.parent_id=m.id and r.deleted_at is null))
    and (p_before is null or m.created_at<p_before)
   order by m.created_at desc,m.id desc limit 60) x),'[]'::jsonb),
  'more',exists(select 1 from (select m.created_at from app_private.talk_messages m where m.space_id=s.id and m.parent_id is null
   and (m.deleted_at is null or exists(select 1 from app_private.talk_messages r where r.parent_id=m.id and r.deleted_at is null))
   and (p_before is null or m.created_at<p_before) order by m.created_at desc offset 60 limit 1) y),
  'pinned',coalesce((select jsonb_agg(app_private.talk_message_json(m,s,a,moderates) order by m.created_at desc,m.id)
   from app_private.talk_messages m where m.space_id=s.id and m.deleted_at is null and m.pinned),'[]'::jsonb),
  'people',case when p_before is null then coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,
    'leader',app_private.talk_moderates(p.id,s)) order by p.display_name,p.id)
   from public.members p where p.id in (select app_private.talk_people(s))),'[]'::jsonb) end);
end $$;

-- One thread: the message and every reply, oldest first, and where the member had read up to.
create function app_private.talk_thread(p_message uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.talk_actor();m app_private.talk_messages;s app_private.talk_spaces;moderates boolean;begin
 select * into m from app_private.talk_messages where id=p_message and parent_id is null;
 if not found then raise exception 'TALK_DENIED' using errcode='42501';end if;
 select * into s from app_private.talk_spaces where id=m.space_id;
 if not app_private.talk_reads_space(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
 if m.deleted_at is not null and not exists(select 1 from app_private.talk_messages r where r.parent_id=m.id and r.deleted_at is null) then
  raise exception 'TALK_DENIED' using errcode='42501';end if;
 moderates:=app_private.talk_moderates(a,s);
 return jsonb_build_object('spaceId',s.id,'spaceName',app_private.talk_space_name(s),
  'message',app_private.talk_message_json(m,s,a,moderates),
  'readAt',(select r.read_at from app_private.talk_thread_reads r where r.member_id=a and r.message_id=m.id),
  'following',app_private.talk_follows(a,m.id),
  -- The newest 500 replies, oldest first, so the latest (and the read position) always show; earlier says how many are left out.
  'replies',coalesce((select jsonb_agg(app_private.talk_message_json(r,s,a,moderates) order by r.created_at,r.id)
   from (select * from app_private.talk_messages where parent_id=m.id and deleted_at is null order by created_at desc,id desc limit 500) r),'[]'::jsonb),
  'earlier',greatest(0,(select count(*)::int from app_private.talk_messages where parent_id=m.id and deleted_at is null)-500));
end $$;

-- ---- Commands ----
create or replace function app_private.talk_command(p_command jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.talk_actor();op text;req uuid;rc app_private.talk_receipts;digest text;p jsonb:=p_command;
 s app_private.talk_spaces;m app_private.talk_messages;parent app_private.talk_messages;v_id uuid;v_text text;v_bool boolean;v_files uuid[];
 v_emoji text;v_at timestamptz;v_mime text;v_size integer;v_name text;v_kind text;v_people uuid[];v_leaders boolean;v_all boolean;result jsonb;
begin
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>8192 then raise exception 'TALK_INVALID' using errcode='22023';end if;
 op:=p->>'op';
 req:=app_private.gg_uuid(p->'requestId');
 digest:=encode(sha256(convert_to(p::text,'UTF8')),'hex');
 select * into rc from app_private.talk_receipts where actor_id=a and request_id=req;
 if found then
  if rc.command_digest<>digest then raise exception 'TALK_INVALID' using errcode='22023';end if;
  return rc.result;
 end if;

 if op='message.post' then
  perform app_private.gg_keys(p,array['op','requestId','spaceId','body','fileIds','pinned'],array['parentId','mentions','mentionLeaders','mentionAll']);
  select * into s from app_private.talk_spaces where id=app_private.gg_uuid(p->'spaceId');
  if not found or not app_private.talk_reads_space(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  if jsonb_typeof(p->'pinned') is distinct from 'boolean' or jsonb_typeof(p->'fileIds') is distinct from 'array' or jsonb_array_length(p->'fileIds')>6
   or (p ? 'mentions' and (jsonb_typeof(p->'mentions') is distinct from 'array' or jsonb_array_length(p->'mentions')>20))
   or (p ? 'mentionLeaders' and jsonb_typeof(p->'mentionLeaders') is distinct from 'boolean')
   or (p ? 'mentionAll' and jsonb_typeof(p->'mentionAll') is distinct from 'boolean')
   then raise exception 'TALK_INVALID' using errcode='22023';end if;
  v_bool:=(p->>'pinned')::boolean;
  v_leaders:=coalesce((p->>'mentionLeaders')::boolean,false);v_all:=coalesce((p->>'mentionAll')::boolean,false);
  if v_bool and not app_private.talk_moderates(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  -- Only the space's leaders may notify everyone (tk-d07 a).
  if v_all and not app_private.talk_moderates(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  if p ? 'parentId' and p->'parentId'<>'null'::jsonb then
   select * into parent from app_private.talk_messages where id=app_private.gg_uuid(p->'parentId') for update;
   if not found or parent.space_id<>s.id or parent.deleted_at is not null then raise exception 'TALK_DENIED' using errcode='42501';end if;
   if parent.parent_id is not null or v_bool then raise exception 'TALK_INVALID' using errcode='22023';end if;
   if parent.replies_closed and not app_private.talk_moderates(a,s) then raise exception 'TALK_CLOSED' using errcode='23514';end if;
  end if;
  select coalesce(array_agg(distinct app_private.gg_uuid(e)),'{}') into v_files from jsonb_array_elements(p->'fileIds') e;
  select coalesce(array_agg(distinct app_private.gg_uuid(e)),'{}') into v_people from jsonb_array_elements(coalesce(p->'mentions','[]'::jsonb)) e;
  -- Only people who can read this space can be named.
  if exists(select 1 from unnest(v_people) x where x not in (select app_private.talk_people(s))) then raise exception 'TALK_MENTION' using errcode='23514';end if;
  v_text:=app_private.talk_text(p->'body',2000);
  if v_text is null and cardinality(v_files)=0 then raise exception 'TALK_EMPTY' using errcode='23514';end if;
  if (select count(*) from app_private.talk_files f where f.id=any(v_files) and f.space_id=s.id and f.uploader_id=a and f.message_id is null)<>cardinality(v_files)
   then raise exception 'TALK_FILE' using errcode='23514';end if;
  if (select count(*) from app_private.talk_messages where author_id=a and created_at>clock_timestamp()-interval '1 day')>=200 then raise exception 'TALK_LIMIT' using errcode='23514';end if;
  -- One pin change at a time per space, so two at once cannot pass the limit of 5 together.
  if v_bool then perform pg_advisory_xact_lock(hashtextextended('talk_pins:'||s.id::text,0));end if;
  if v_bool and (select count(*) from app_private.talk_messages where space_id=s.id and pinned and deleted_at is null)>=5 then raise exception 'TALK_PIN_LIMIT' using errcode='23514';end if;
  insert into app_private.talk_messages(space_id,author_id,kind,body,pinned,parent_id,mention_leaders,mention_all)
   values(s.id,a,'message',v_text,v_bool,parent.id,v_leaders,v_all) returning * into m;
  insert into app_private.talk_mentions(message_id,member_id) select m.id,x from unnest(v_people) x where x<>a;
  update app_private.talk_files set message_id=m.id where id=any(v_files);
  -- Writing means you have read what came before.
  if m.parent_id is null then
   insert into app_private.talk_reads(member_id,space_id,read_at) values(a,s.id,m.created_at)
    on conflict(member_id,space_id) do update set read_at=greatest(app_private.talk_reads.read_at,excluded.read_at);
  else
   insert into app_private.talk_thread_reads(member_id,message_id,read_at) values(a,m.parent_id,m.created_at)
    on conflict(member_id,message_id) do update set read_at=greatest(app_private.talk_thread_reads.read_at,excluded.read_at);
  end if;
  result:=jsonb_build_object('ok',true,'id',m.id);

 elsif op='message.edit' then
  perform app_private.gg_keys(p,array['op','requestId','messageId','body']);
  m:=app_private.talk_load_message(app_private.gg_uuid(p->'messageId'),a);select * into s from app_private.talk_spaces where id=m.space_id;
  if m.author_id is distinct from a or m.kind<>'message' then raise exception 'TALK_DENIED' using errcode='42501';end if;
  -- Editing is open for 24 hours, so a message cannot change long after people answered it (tk-f13).
  if m.created_at<clock_timestamp()-interval '24 hours' then raise exception 'TALK_EDIT_LATE' using errcode='23514';end if;
  v_text:=app_private.talk_text(p->'body',2000);
  if v_text is null and not exists(select 1 from app_private.talk_files where message_id=m.id) then raise exception 'TALK_EMPTY' using errcode='23514';end if;
  update app_private.talk_messages set body=v_text,edited_at=clock_timestamp() where id=m.id;
  -- A name taken out of the text is no longer a mention; names cannot be added by editing.
  delete from app_private.talk_mentions n using public.members p
   where n.message_id=m.id and p.id=n.member_id and (v_text is null or position('@'||p.display_name in v_text)=0);
  update app_private.talk_messages set mention_leaders=mention_leaders and coalesce(position('@leaders' in v_text)>0,false),
   mention_all=mention_all and coalesce(position('@everyone' in v_text)>0,false) where id=m.id;
  result:=jsonb_build_object('ok',true,'id',m.id);

 elsif op='message.remove' then
  perform app_private.gg_keys(p,array['op','requestId','messageId']);
  m:=app_private.talk_load_message(app_private.gg_uuid(p->'messageId'),a);select * into s from app_private.talk_spaces where id=m.space_id;
  if m.author_id is distinct from a and not app_private.talk_moderates(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  perform app_private.talk_clear_message(m.id,a);
  delete from app_private.talk_mentions where message_id=m.id;
  update app_private.talk_messages set mention_leaders=false,mention_all=false where id=m.id;
  result:=jsonb_build_object('ok',true,'id',m.id);

 elsif op='message.pin' then
  perform app_private.gg_keys(p,array['op','requestId','messageId','pinned']);
  if jsonb_typeof(p->'pinned') is distinct from 'boolean' then raise exception 'TALK_INVALID' using errcode='22023';end if;
  m:=app_private.talk_load_message(app_private.gg_uuid(p->'messageId'),a);select * into s from app_private.talk_spaces where id=m.space_id;
  if m.kind<>'message' or m.parent_id is not null or not app_private.talk_moderates(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  if (p->>'pinned')::boolean and not m.pinned then perform pg_advisory_xact_lock(hashtextextended('talk_pins:'||s.id::text,0));end if;
  if (p->>'pinned')::boolean and not m.pinned and (select count(*) from app_private.talk_messages where space_id=s.id and pinned and deleted_at is null)>=5
   then raise exception 'TALK_PIN_LIMIT' using errcode='23514';end if;
  update app_private.talk_messages set pinned=(p->>'pinned')::boolean where id=m.id;
  result:=jsonb_build_object('ok',true,'id',m.id);

 elsif op='thread.close' then
  perform app_private.gg_keys(p,array['op','requestId','messageId','closed']);
  if jsonb_typeof(p->'closed') is distinct from 'boolean' then raise exception 'TALK_INVALID' using errcode='22023';end if;
  m:=app_private.talk_load_message(app_private.gg_uuid(p->'messageId'),a);select * into s from app_private.talk_spaces where id=m.space_id;
  if m.parent_id is not null or not app_private.talk_moderates(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  update app_private.talk_messages set replies_closed=(p->>'closed')::boolean where id=m.id;
  result:=jsonb_build_object('ok',true,'id',m.id);

 elsif op='thread.mute' then
  -- "Stop telling me about this" (tk-f20). Not kept in the retry log; repeating it is harmless.
  perform app_private.gg_keys(p,array['op','requestId','messageId','muted']);
  if jsonb_typeof(p->'muted') is distinct from 'boolean' then raise exception 'TALK_INVALID' using errcode='22023';end if;
  -- A removed message that still has replies stays open as a thread, so it can be muted too (like thread.read).
  select * into m from app_private.talk_messages where id=app_private.gg_uuid(p->'messageId') and parent_id is null;
  if not found then raise exception 'TALK_DENIED' using errcode='42501';end if;
  select * into s from app_private.talk_spaces where id=m.space_id;
  if not app_private.talk_reads_space(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  if (p->>'muted')::boolean then
   insert into app_private.talk_thread_mutes(member_id,message_id) values(a,m.id) on conflict do nothing;
  else
   delete from app_private.talk_thread_mutes where member_id=a and message_id=m.id;
  end if;
  return jsonb_build_object('ok',true,'id',m.id);

 elsif op='thread.read' then
  perform app_private.gg_keys(p,array['op','requestId','messageId','at']);
  select * into m from app_private.talk_messages where id=app_private.gg_uuid(p->'messageId') and parent_id is null;
  if not found then raise exception 'TALK_DENIED' using errcode='42501';end if;
  select * into s from app_private.talk_spaces where id=m.space_id;
  if not app_private.talk_reads_space(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  if jsonb_typeof(p->'at') is distinct from 'string' or (p->>'at') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+(Z|[+-][0-9]{2}:?[0-9]{2})$' then raise exception 'TALK_INVALID' using errcode='22023';end if;
  begin v_at:=(p->>'at')::timestamptz;exception when others then raise exception 'TALK_INVALID' using errcode='22023';end;
  v_at:=least(v_at,clock_timestamp());
  insert into app_private.talk_thread_reads(member_id,message_id,read_at) values(a,m.id,v_at)
   on conflict(member_id,message_id) do update set read_at=greatest(app_private.talk_thread_reads.read_at,excluded.read_at);
  return jsonb_build_object('ok',true,'id',m.id);

 elsif op='react' then
  perform app_private.gg_keys(p,array['op','requestId','messageId','emoji','on']);
  if jsonb_typeof(p->'emoji') is distinct from 'string' or jsonb_typeof(p->'on') is distinct from 'boolean' then raise exception 'TALK_INVALID' using errcode='22023';end if;
  v_emoji:=p->>'emoji';
  if length(v_emoji) not between 1 and 16 or v_emoji ~ '[\x00-\x7f]' then raise exception 'TALK_INVALID' using errcode='22023';end if;
  m:=app_private.talk_load_message(app_private.gg_uuid(p->'messageId'),a);select * into s from app_private.talk_spaces where id=m.space_id;
  if (p->>'on')::boolean then
   if not exists(select 1 from app_private.talk_reactions where message_id=m.id and member_id=a and emoji=v_emoji) and (
    (select count(*) from app_private.talk_reactions where message_id=m.id and member_id=a)>=10
    or (select count(distinct emoji) from app_private.talk_reactions where message_id=m.id and emoji<>v_emoji)>=24)
    then raise exception 'TALK_LIMIT' using errcode='23514';end if;
   insert into app_private.talk_reactions(message_id,member_id,emoji) values(m.id,a,v_emoji) on conflict do nothing;
  else
   delete from app_private.talk_reactions where message_id=m.id and member_id=a and emoji=v_emoji;
  end if;
  result:=jsonb_build_object('ok',true,'id',m.id);

 elsif op='read' then
  perform app_private.gg_keys(p,array['op','requestId','spaceId','at']);
  select * into s from app_private.talk_spaces where id=app_private.gg_uuid(p->'spaceId');
  if not found or not app_private.talk_reads_space(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  if jsonb_typeof(p->'at') is distinct from 'string' or (p->>'at') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+(Z|[+-][0-9]{2}:?[0-9]{2})$' then raise exception 'TALK_INVALID' using errcode='22023';end if;
  begin v_at:=(p->>'at')::timestamptz;exception when others then raise exception 'TALK_INVALID' using errcode='22023';end;
  v_at:=least(v_at,clock_timestamp());
  insert into app_private.talk_reads(member_id,space_id,read_at) values(a,s.id,v_at)
   on conflict(member_id,space_id) do update set read_at=greatest(app_private.talk_reads.read_at,excluded.read_at);
  return jsonb_build_object('ok',true,'id',s.id);

 elsif op='file.start' then
  perform app_private.gg_keys(p,array['op','requestId','spaceId','name','mime','size']);
  select * into s from app_private.talk_spaces where id=app_private.gg_uuid(p->'spaceId');
  if not found or not app_private.talk_reads_space(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  v_name:=app_private.talk_text(p->'name',120);
  if jsonb_typeof(p->'mime') is distinct from 'string' or v_name is null or v_name ~ '[/\\]' then raise exception 'TALK_INVALID' using errcode='22023';end if;
  v_mime:=p->>'mime';
  v_kind:=case when v_mime in ('image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif') then 'image'
   when v_mime in ('application/pdf','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation') then 'file' end;
  if v_kind is null then raise exception 'TALK_FILE_TYPE' using errcode='23514';end if;
  v_size:=app_private.gg_int(p->'size',1,15728640);
  if (select count(*) from app_private.talk_files where uploader_id=a and created_at>clock_timestamp()-interval '1 day')>=60 then raise exception 'TALK_LIMIT' using errcode='23514';end if;
  v_id:=gen_random_uuid();
  insert into app_private.talk_files(id,space_id,uploader_id,object_name,file_name,mime,size_bytes,kind)
   values(v_id,s.id,a,s.id::text||'/'||v_id::text,v_name,v_mime,v_size,v_kind);
  result:=jsonb_build_object('ok',true,'id',v_id,'object',s.id::text||'/'||v_id::text);

 else
  raise exception 'TALK_INVALID' using errcode='22023';
 end if;

 insert into app_private.talk_audit(actor_id,operation,target_id) values(a,op,(result->>'id')::uuid);
 insert into app_private.talk_receipts(actor_id,request_id,command_digest,result) values(a,req,digest,result);
 return result;
end $$;

-- ---- Retention: replies go after 90 days like any message; a removed message goes once it has no replies ----
create or replace function app_private.talk_maintenance() returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare removed integer:=0;dropped integer;v_id uuid;begin
 for v_id in select id from app_private.talk_messages where deleted_at is null and not pinned and created_at<clock_timestamp()-interval '90 days' loop
  perform app_private.talk_clear_message(v_id,null);removed:=removed+1;
 end loop;
 delete from app_private.talk_mentions n using app_private.talk_messages m where m.id=n.message_id and m.deleted_at is not null;
 -- Removed messages older than 90 days leave nothing behind (replies first, then the message they answered).
 delete from app_private.talk_messages m where m.deleted_at is not null and m.created_at<clock_timestamp()-interval '90 days'
  and m.parent_id is not null and not exists(select 1 from app_private.talk_files f where f.message_id=m.id);
 delete from app_private.talk_messages m where m.deleted_at is not null and m.created_at<clock_timestamp()-interval '90 days'
  and not exists(select 1 from app_private.talk_files f where f.message_id=m.id)
  and not exists(select 1 from app_private.talk_messages r where r.parent_id=m.id);
 with gone as (delete from app_private.talk_files where message_id is null and created_at<clock_timestamp()-interval '1 day' returning object_name)
 insert into app_private.talk_file_trash(object_name) select object_name from gone on conflict do nothing;
 get diagnostics dropped=row_count;
 delete from app_private.talk_receipts where created_at<clock_timestamp()-interval '30 days';
 delete from app_private.talk_audit where created_at<clock_timestamp()-interval '400 days';
 insert into app_private.talk_audit(actor_id,operation,target_id) values(null,'maintenance',null);
 return jsonb_build_object('removedMessages',removed,'abandonedUploads',dropped,
  'trash',coalesce((select jsonb_agg(object_name order by queued_at) from (select object_name,queued_at from app_private.talk_file_trash order by queued_at limit 500) t),'[]'::jsonb));
end $$;

-- ---- Grants ----
create function public.talk_thread(p_message uuid) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.talk_thread(p_message)$$;
do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where (n.nspname='app_private' and p.proname like 'talk\_%') or (n.nspname='public' and p.proname like 'talk\_%') loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;
end $$;
grant execute on function app_private.talk_inbox(uuid),app_private.talk_unread(),app_private.talk_space(uuid,timestamptz),
 app_private.talk_file_open(uuid),app_private.talk_command(jsonb),app_private.talk_thread(uuid) to authenticated;
grant execute on function public.talk_inbox(uuid),public.talk_unread(),public.talk_space(uuid,timestamptz),
 public.talk_file_open(uuid),public.talk_command(jsonb),public.talk_can_listen(text),public.talk_thread(uuid) to authenticated;
grant execute on function app_private.talk_maintenance(),app_private.talk_trash_cleared(text[]) to service_role;
grant execute on function public.talk_maintenance(),public.talk_trash_cleared(text[]) to service_role;
commit;
