-- Talk: one conversation engine for lvz.app (Slack study build plan, Slice 0 and Slice 1, steps pl-05 to pl-10).
-- Requested by Anthony on 2026-12-17 ("also add "slack" to lvz.app"); his Talk choices of 2026-12-18 apply:
-- a header button opens Talk (tk-d03 c), any emoji as a reaction (tk-d08 c), messages kept 90 days (tk-d15 b),
-- pictures and files from the start (tk-d18 b), no private one to one messages (tk-d05, his answer "No private
-- messages"). Notes: docs/talk/README.md.
--
-- What this adds
-- 1. Spaces that follow the organization: one for every group (its board) and one for every unit (its chat).
--    Nobody creates or deletes spaces; new groups and units get theirs automatically (tk-d04 a).
-- 2. Messages, reactions (any emoji), read positions, pictures and files, all in app_private with no browser
--    grants. Every change goes through public.talk_command; reads through talk_inbox, talk_space, talk_unread.
-- 3. Our Group's board and unit chats move onto Talk. Existing posts and their Heart and Amen reactions are
--    carried across with the same ids (Heart becomes the red heart emoji, Amen the folded hands emoji), then the old
--    board rows are removed so no second copy of the text is kept. Goal celebrations post into the group's space.
-- 4. Live updates: a text free signal ("something changed") on the private Realtime topic talk:<space id>.
--    Only members who can read the space may listen (policy on realtime.messages). Nobody can send on it.
-- 5. Retention: ordinary messages older than 90 days are removed by public.talk_maintenance (run nightly by
--    the server). Pinned messages stay while pinned. Removed files are queued so the server deletes the stored
--    object as well.
-- The retry log (talk_receipts) keeps only a SHA-256 fingerprint of each command, never the typed text.
-- Hosted: apply only with Anthony's yes. It does not depend on 20261218010000_our_group_receipt_digest; that
-- migration's own checks still find their text after this one, in either order.
-- Rollback (only while no real Talk messages exist): drop the public and app_private talk_* functions, the
-- realtime policy talk_members_listen, the talk_* tables and triggers, the talk-files bucket row, and restore
-- group_goals_workspace, group_goals_command and gg_celebrate from 20261202180000 (plus the digest patch).
begin;

-- ---- Storage ----
create table app_private.talk_spaces(
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('group','unit')),
 group_id uuid references public.church_groups on delete restrict,
 unit_id uuid references public.church_units on delete restrict,
 created_at timestamptz not null default clock_timestamp(),
 check((kind='group' and group_id is not null and unit_id is null) or (kind='unit' and unit_id is not null and group_id is null))
);
create unique index talk_spaces_group_idx on app_private.talk_spaces(group_id) where kind='group';
create unique index talk_spaces_unit_idx on app_private.talk_spaces(unit_id) where kind='unit';

create table app_private.talk_messages(
 id uuid primary key default gen_random_uuid(),
 space_id uuid not null references app_private.talk_spaces on delete restrict,
 author_id uuid references public.members on delete restrict,
 kind text not null check(kind in ('message','milestone')),
 body text check(body is null or length(btrim(body)) between 1 and 2000),
 pinned boolean not null default false,
 goal_id uuid references app_private.gg_goals on delete restrict,
 period_start date,
 created_at timestamptz not null default clock_timestamp(),
 edited_at timestamptz,
 deleted_at timestamptz,
 deleted_by uuid references public.members on delete restrict,
 check((kind='message' and author_id is not null and goal_id is null) or (kind='milestone' and goal_id is not null and period_start is not null and not pinned)),
 -- A removed message keeps no text; a live one has text or files (checked when it is posted).
 check(deleted_at is null or (body is null and not pinned))
);
create index talk_messages_space_idx on app_private.talk_messages(space_id,created_at desc) where deleted_at is null;
create index talk_messages_age_idx on app_private.talk_messages(created_at) where not pinned;

-- One celebration per goal and period, kept apart from the messages so retention never lets one repeat.
create table app_private.talk_milestones(
 goal_id uuid not null references app_private.gg_goals on delete restrict,
 period_start date not null,
 primary key(goal_id,period_start)
);

create table app_private.talk_reactions(
 message_id uuid not null references app_private.talk_messages on delete cascade,
 member_id uuid not null references public.members on delete restrict,
 -- Any emoji (tk-d08 c). The server checks it is an emoji; here: short, and no plain letters or controls.
 emoji text not null check(length(emoji) between 1 and 16 and emoji !~ '[\x00-\x7f]'),
 created_at timestamptz not null default clock_timestamp(),
 primary key(message_id,member_id,emoji)
);
create index talk_reactions_member_idx on app_private.talk_reactions(member_id);

create table app_private.talk_reads(
 member_id uuid not null references public.members on delete cascade,
 space_id uuid not null references app_private.talk_spaces on delete cascade,
 read_at timestamptz not null,
 primary key(member_id,space_id)
);

-- Pictures and files (tk-d18 b). A row starts unattached when the upload begins and joins a message when it is sent.
create table app_private.talk_files(
 id uuid primary key default gen_random_uuid(),
 space_id uuid not null references app_private.talk_spaces on delete restrict,
 message_id uuid references app_private.talk_messages on delete cascade,
 uploader_id uuid not null references public.members on delete restrict,
 object_name text not null unique check(object_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'),
 file_name text not null check(length(file_name) between 1 and 120 and file_name !~ '[[:cntrl:]/\\]'),
 mime text not null,
 size_bytes integer not null check(size_bytes between 1 and 15728640),
 kind text not null check(kind in ('image','file')),
 created_at timestamptz not null default clock_timestamp()
);
create index talk_files_message_idx on app_private.talk_files(message_id);
create index talk_files_pending_idx on app_private.talk_files(created_at) where message_id is null;
-- Stored objects to delete. The database cannot delete stored objects itself; the server does, then clears the row.
create table app_private.talk_file_trash(
 object_name text primary key,
 queued_at timestamptz not null default clock_timestamp()
);

create table app_private.talk_receipts(
 actor_id uuid not null references public.members on delete restrict,request_id uuid not null,
 command_digest text not null check(command_digest ~ '^[0-9a-f]{64}$'),result jsonb not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key(actor_id,request_id)
);
-- History keeps who did what and when; never message text or file names.
create table app_private.talk_audit(
 id uuid primary key default gen_random_uuid(),actor_id uuid references public.members on delete restrict,
 operation text not null,target_id uuid,created_at timestamptz not null default clock_timestamp()
);
create index talk_audit_actor_idx on app_private.talk_audit(actor_id,created_at);

do $$ declare t text;begin
 foreach t in array array['talk_spaces','talk_messages','talk_milestones','talk_reactions','talk_reads','talk_files','talk_file_trash','talk_receipts','talk_audit'] loop
  execute format('alter table app_private.%I enable row level security',t);
  execute format('revoke all on app_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- Private bucket. No storage.objects policy: the server signs short links only after the database allows it.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('talk-files','talk-files',false,15728640,array['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif',
 'application/pdf','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation'])
on conflict(id) do nothing;

-- ---- Spaces follow the organization ----
insert into app_private.talk_spaces(kind,group_id) select 'group',g.id from public.church_groups g
 where not exists(select 1 from app_private.talk_spaces s where s.kind='group' and s.group_id=g.id);
insert into app_private.talk_spaces(kind,unit_id) select 'unit',u.id from public.church_units u
 where not exists(select 1 from app_private.talk_spaces s where s.kind='unit' and s.unit_id=u.id);
create function app_private.talk_space_follow() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='church_groups' then
  insert into app_private.talk_spaces(kind,group_id) values('group',new.id) on conflict do nothing;
 else
  insert into app_private.talk_spaces(kind,unit_id) values('unit',new.id) on conflict do nothing;
 end if;
 return new;
end $$;
create trigger talk_space_follow after insert on public.church_groups for each row execute function app_private.talk_space_follow();
create trigger talk_space_follow after insert on public.church_units for each row execute function app_private.talk_space_follow();

-- ---- Who can read, post and look after a space ----
-- Same circles as Our Group (20261202180000): a group's board is for members placed in the group and its group
-- leader; a unit's chat is for the unit, its unit leader and the group leader.
create function app_private.talk_group_of(s app_private.talk_spaces) returns uuid language sql stable set search_path='' as $$
 select case s.kind when 'group' then s.group_id else (select u.group_id from public.church_units u where u.id=s.unit_id) end $$;
create function app_private.talk_space_open(s app_private.talk_spaces) returns boolean language sql stable set search_path='' as $$
 select case s.kind when 'group' then exists(select 1 from public.church_groups g where g.id=s.group_id and g.is_active)
  else exists(select 1 from public.church_units u join public.church_groups g on g.id=u.group_id where u.id=s.unit_id and u.is_active and g.is_active) end $$;
create function app_private.talk_reads_space(p_member uuid,s app_private.talk_spaces) returns boolean language sql stable set search_path='' as $$
 select coalesce(p_member is not null and app_private.talk_space_open(s) and case s.kind
  when 'group' then app_private.gg_sees_group(p_member,s.group_id)
  else app_private.gg_sees_unit(p_member,app_private.talk_group_of(s),s.unit_id) end,false) $$;
create function app_private.talk_moderates(p_member uuid,s app_private.talk_spaces) returns boolean language sql stable set search_path='' as $$
 select coalesce(app_private.gg_group_leader(p_member,app_private.talk_group_of(s))
  or (s.kind='unit' and app_private.gg_unit_leader(p_member,s.unit_id)),false) $$;
-- Talk opens for every member who may use Our Group (open to every signed-in member, October 24, 2026).
create function app_private.talk_actor() returns uuid language plpgsql stable set search_path='' as $$
declare a uuid:=app_private.current_member_id();begin
 if auth.uid() is null or a is null or not app_private.gg_has_access(a) then raise exception 'TALK_DENIED' using errcode='42501';end if;
 return a;
end $$;
create function app_private.talk_space_name(s app_private.talk_spaces) returns text language sql stable set search_path='' as $$
 select case s.kind when 'group' then (select name from public.church_groups where id=s.group_id)
  else (select name from public.church_units where id=s.unit_id) end $$;
create function app_private.talk_unread_count(p_member uuid,s app_private.talk_spaces) returns integer language sql stable set search_path='' as $$
 select count(*)::int from app_private.talk_messages m
 where m.space_id=s.id and m.deleted_at is null and m.author_id is distinct from p_member
  and m.created_at>coalesce((select r.read_at from app_private.talk_reads r where r.member_id=p_member and r.space_id=s.id),'-infinity'::timestamptz) $$;
-- Every space the member can read: their own group's board and unit chat, and what they lead.
create function app_private.talk_my_spaces(p_member uuid) returns setof app_private.talk_spaces language sql stable set search_path='' as $$
 select s.* from app_private.talk_spaces s
 where app_private.talk_reads_space(p_member,s)
  and (s.kind='group' and (s.group_id=(app_private.gg_placement(p_member)).group_id or app_private.gg_group_leader(p_member,s.group_id))
   or s.kind='unit' and exists(select 1 from public.church_units u where u.id=s.unit_id
    and (u.id=(app_private.gg_placement(p_member)).unit_id or app_private.gg_unit_leader(p_member,u.id) or app_private.gg_group_leader(p_member,u.group_id)))) $$;

create function app_private.talk_reactions_json(p_message uuid,p_actor uuid) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('emoji',x.emoji,'count',x.n,'mine',x.mine) order by x.first_at,x.emoji),'[]'::jsonb)
 from (select emoji,count(*)::int n,bool_or(member_id=p_actor) mine,min(created_at) first_at
  from app_private.talk_reactions where message_id=p_message group by emoji) x $$;
create function app_private.talk_files_json(p_message uuid) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.file_name,'mime',f.mime,'size',f.size_bytes,'kind',f.kind) order by f.created_at,f.id),'[]'::jsonb)
 from app_private.talk_files f where f.message_id=p_message $$;
create function app_private.talk_message_json(m app_private.talk_messages,s app_private.talk_spaces,p_actor uuid,p_moderates boolean) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',m.id,'spaceId',m.space_id,'kind',m.kind,'body',m.body,'pinned',m.pinned,
  'authorId',m.author_id,'authorName',(select display_name from public.members where id=m.author_id),
  'createdAt',m.created_at,'edited',m.edited_at is not null,'mine',m.author_id=p_actor,
  'canEdit',m.author_id=p_actor and m.kind='message',
  'canRemove',m.author_id=p_actor or p_moderates,
  'canPin',m.kind='message' and p_moderates,
  'files',app_private.talk_files_json(m.id),
  'reactions',app_private.talk_reactions_json(m.id,p_actor)) $$;

-- ---- Reads ----
-- The member's spaces, busiest first, with unread counts. p_group narrows to one group's spaces (Our Group's tab).
create function app_private.talk_inbox(p_group uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.talk_actor();begin
 return jsonb_build_object('spaces',coalesce((select jsonb_agg(x.j order by x.g_own desc,x.gname,x.kind_order,x.sname,x.id) from (
  select s.id,coalesce(app_private.talk_group_of(s)=(app_private.gg_placement(a)).group_id,false) g_own,
   (select name from public.church_groups where id=app_private.talk_group_of(s)) gname,
   case s.kind when 'group' then 0 else 1 end kind_order,app_private.talk_space_name(s) sname,
   jsonb_build_object('id',s.id,'kind',s.kind,'name',app_private.talk_space_name(s),
    'groupId',app_private.talk_group_of(s),'groupName',(select name from public.church_groups where id=app_private.talk_group_of(s)),
    'unitId',s.unit_id,'unread',app_private.talk_unread_count(a,s),
    'lastAt',(select max(m.created_at) from app_private.talk_messages m where m.space_id=s.id and m.deleted_at is null),
    'leader',app_private.talk_moderates(a,s)) j
  from app_private.talk_my_spaces(a) s where p_group is null or app_private.talk_group_of(s)=p_group) x),'[]'::jsonb));
end $$;

-- How many of the member's spaces have something new (for the header button). Cheap: no message bodies.
create function app_private.talk_unread() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.talk_actor();begin
 return jsonb_build_object('spaces',(select count(*)::int from app_private.talk_my_spaces(a) s where app_private.talk_unread_count(a,s)>0));
end $$;

-- One space: the newest 60 messages (or 60 before p_before), oldest first, pinned messages, and where the member
-- had read up to before opening it (for the New line). Opening does not mark it read; the page sends talk.read.
create function app_private.talk_space(p_space uuid,p_before timestamptz) returns jsonb language plpgsql stable security definer set search_path='' as $$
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
   where m.space_id=s.id and m.deleted_at is null and (p_before is null or m.created_at<p_before)
   order by m.created_at desc,m.id desc limit 60) x),'[]'::jsonb),
  'more',exists(select 1 from (select m.created_at from app_private.talk_messages m where m.space_id=s.id and m.deleted_at is null
   and (p_before is null or m.created_at<p_before) order by m.created_at desc offset 60 limit 1) y),
  'pinned',coalesce((select jsonb_agg(app_private.talk_message_json(m,s,a,moderates) order by m.created_at desc,m.id)
   from app_private.talk_messages m where m.space_id=s.id and m.deleted_at is null and m.pinned),'[]'::jsonb));
end $$;

-- A stored file the member may open: its object name for the server to sign, and how to show it.
create function app_private.talk_file_open(p_file uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.talk_actor();f app_private.talk_files;s app_private.talk_spaces;begin
 select * into f from app_private.talk_files where id=p_file;
 if not found then raise exception 'TALK_DENIED' using errcode='42501';end if;
 select * into s from app_private.talk_spaces where id=f.space_id;
 if not app_private.talk_reads_space(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
 -- Unsent uploads are only for the member who started them; sent files only while their message is live.
 if f.message_id is null then
  if f.uploader_id<>a then raise exception 'TALK_DENIED' using errcode='42501';end if;
 elsif not exists(select 1 from app_private.talk_messages m where m.id=f.message_id and m.deleted_at is null) then
  raise exception 'TALK_DENIED' using errcode='42501';
 end if;
 return jsonb_build_object('object',f.object_name,'name',f.file_name,'mime',f.mime,'kind',f.kind);
end $$;

-- ---- Commands ----
create function app_private.talk_text(p jsonb,max_length integer) returns text language plpgsql set search_path='' as $$
declare v text;begin
 if p is null or p='null'::jsonb then return null;end if;
 if jsonb_typeof(p) is distinct from 'string' then raise exception 'TALK_INVALID' using errcode='22023';end if;
 v:=btrim(p#>>'{}');
 if length(v)>max_length or v ~ '[\x01-\x09\x0b-\x1f\x7f]' then raise exception 'TALK_INVALID' using errcode='22023';end if;
 return nullif(v,'');
end $$;
create function app_private.talk_load_message(p_id uuid,p_actor uuid) returns app_private.talk_messages language plpgsql set search_path='' as $$
declare m app_private.talk_messages;s app_private.talk_spaces;begin
 select * into m from app_private.talk_messages where id=p_id and deleted_at is null for update;
 if not found then raise exception 'TALK_DENIED' using errcode='42501';end if;
 select * into s from app_private.talk_spaces where id=m.space_id;
 if not app_private.talk_reads_space(p_actor,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
 return m;
end $$;
-- Removes a message's text, pin, reactions and files; the files' stored objects are queued for the server.
create function app_private.talk_clear_message(p_id uuid,p_actor uuid) returns void language plpgsql set search_path='' as $$
begin
 insert into app_private.talk_file_trash(object_name) select object_name from app_private.talk_files where message_id=p_id on conflict do nothing;
 delete from app_private.talk_files where message_id=p_id;
 delete from app_private.talk_reactions where message_id=p_id;
 update app_private.talk_messages set body=null,pinned=false,deleted_at=clock_timestamp(),deleted_by=p_actor where id=p_id;
end $$;

create function app_private.talk_command(p_command jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.talk_actor();op text;req uuid;rc app_private.talk_receipts;digest text;p jsonb:=p_command;
 s app_private.talk_spaces;m app_private.talk_messages;v_id uuid;v_text text;v_bool boolean;v_files uuid[];v_emoji text;v_at timestamptz;
 v_mime text;v_size integer;v_name text;v_kind text;result jsonb;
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
  perform app_private.gg_keys(p,array['op','requestId','spaceId','body','fileIds','pinned']);
  select * into s from app_private.talk_spaces where id=app_private.gg_uuid(p->'spaceId');
  if not found or not app_private.talk_reads_space(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  if jsonb_typeof(p->'pinned') is distinct from 'boolean' or jsonb_typeof(p->'fileIds') is distinct from 'array' or jsonb_array_length(p->'fileIds')>6
   then raise exception 'TALK_INVALID' using errcode='22023';end if;
  v_bool:=(p->>'pinned')::boolean;
  if v_bool and not app_private.talk_moderates(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  select coalesce(array_agg(distinct app_private.gg_uuid(e)),'{}') into v_files from jsonb_array_elements(p->'fileIds') e;
  v_text:=app_private.talk_text(p->'body',2000);
  if v_text is null and cardinality(v_files)=0 then raise exception 'TALK_EMPTY' using errcode='23514';end if;
  -- Each file must be the member's own unsent upload in this space.
  if (select count(*) from app_private.talk_files f where f.id=any(v_files) and f.space_id=s.id and f.uploader_id=a and f.message_id is null)<>cardinality(v_files)
   then raise exception 'TALK_FILE' using errcode='23514';end if;
  if (select count(*) from app_private.talk_messages where author_id=a and created_at>clock_timestamp()-interval '1 day')>=200 then raise exception 'TALK_LIMIT' using errcode='23514';end if;
  insert into app_private.talk_messages(space_id,author_id,kind,body,pinned) values(s.id,a,'message',v_text,v_bool) returning * into m;
  update app_private.talk_files set message_id=m.id where id=any(v_files);
  -- Writing in a space means you have read it.
  insert into app_private.talk_reads(member_id,space_id,read_at) values(a,s.id,m.created_at)
   on conflict(member_id,space_id) do update set read_at=greatest(app_private.talk_reads.read_at,excluded.read_at);
  result:=jsonb_build_object('ok',true,'id',m.id);

 elsif op='message.edit' then
  perform app_private.gg_keys(p,array['op','requestId','messageId','body']);
  m:=app_private.talk_load_message(app_private.gg_uuid(p->'messageId'),a);select * into s from app_private.talk_spaces where id=m.space_id;
  if m.author_id is distinct from a or m.kind<>'message' then raise exception 'TALK_DENIED' using errcode='42501';end if;
  v_text:=app_private.talk_text(p->'body',2000);
  if v_text is null and not exists(select 1 from app_private.talk_files where message_id=m.id) then raise exception 'TALK_EMPTY' using errcode='23514';end if;
  update app_private.talk_messages set body=v_text,edited_at=clock_timestamp() where id=m.id;
  result:=jsonb_build_object('ok',true,'id',m.id);

 elsif op='message.remove' then
  perform app_private.gg_keys(p,array['op','requestId','messageId']);
  m:=app_private.talk_load_message(app_private.gg_uuid(p->'messageId'),a);select * into s from app_private.talk_spaces where id=m.space_id;
  if m.author_id is distinct from a and not app_private.talk_moderates(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  perform app_private.talk_clear_message(m.id,a);
  result:=jsonb_build_object('ok',true,'id',m.id);

 elsif op='message.pin' then
  perform app_private.gg_keys(p,array['op','requestId','messageId','pinned']);
  if jsonb_typeof(p->'pinned') is distinct from 'boolean' then raise exception 'TALK_INVALID' using errcode='22023';end if;
  m:=app_private.talk_load_message(app_private.gg_uuid(p->'messageId'),a);select * into s from app_private.talk_spaces where id=m.space_id;
  if m.kind<>'message' or not app_private.talk_moderates(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  update app_private.talk_messages set pinned=(p->>'pinned')::boolean where id=m.id;
  result:=jsonb_build_object('ok',true,'id',m.id);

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
  -- Read positions are not kept in the retry log; repeating one is harmless.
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

-- ---- Live updates ----
-- A text free signal on the space's private topic. A failure here never blocks a save.
create function app_private.talk_signal(p_space uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform realtime.send(jsonb_build_object('space',p_space),'changed','talk:'||p_space::text,true);
exception when others then null;
end $$;
create function app_private.talk_signal_message() returns trigger language plpgsql security definer set search_path='' as $$
begin perform app_private.talk_signal(coalesce(new.space_id,old.space_id));return null;end $$;
create function app_private.talk_signal_reaction() returns trigger language plpgsql security definer set search_path='' as $$
begin perform app_private.talk_signal((select space_id from app_private.talk_messages where id=coalesce(new.message_id,old.message_id)));return null;end $$;
create trigger talk_signal after insert or update on app_private.talk_messages for each row execute function app_private.talk_signal_message();
create trigger talk_signal after insert or delete on app_private.talk_reactions for each row execute function app_private.talk_signal_reaction();

-- Who may listen on a topic. Called by the Realtime policy with the listener's own session.
create function public.talk_can_listen(p_topic text) returns boolean language plpgsql stable security definer set search_path='' as $$
declare a uuid;s app_private.talk_spaces;begin
 if p_topic is null or p_topic !~* '^talk:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false;end if;
 a:=app_private.current_member_id();
 if auth.uid() is null or a is null or not app_private.gg_has_access(a) then return false;end if;
 select * into s from app_private.talk_spaces where id=substr(p_topic,6)::uuid;
 return found and app_private.talk_reads_space(a,s);
end $$;
create policy talk_members_listen on realtime.messages for select to authenticated
 using (realtime.messages.extension='broadcast' and public.talk_can_listen((select realtime.topic())));

-- ---- Retention (tk-d15 b: 90 days) and file clean up, run nightly by the server ----
create function app_private.talk_maintenance() returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare removed integer:=0;dropped integer;v_id uuid;begin
 for v_id in select id from app_private.talk_messages where deleted_at is null and not pinned and created_at<clock_timestamp()-interval '90 days' loop
  perform app_private.talk_clear_message(v_id,null);removed:=removed+1;
 end loop;
 -- Removed messages older than 90 days leave nothing behind.
 delete from app_private.talk_messages m where m.deleted_at is not null and m.created_at<clock_timestamp()-interval '90 days'
  and not exists(select 1 from app_private.talk_files f where f.message_id=m.id);
 -- Uploads never sent within a day.
 with gone as (delete from app_private.talk_files where message_id is null and created_at<clock_timestamp()-interval '1 day' returning object_name)
 insert into app_private.talk_file_trash(object_name) select object_name from gone on conflict do nothing;
 get diagnostics dropped=row_count;
 delete from app_private.talk_receipts where created_at<clock_timestamp()-interval '30 days';
 delete from app_private.talk_audit where created_at<clock_timestamp()-interval '400 days';
 insert into app_private.talk_audit(actor_id,operation,target_id) values(null,'maintenance',null);
 return jsonb_build_object('removedMessages',removed,'abandonedUploads',dropped,
  'trash',coalesce((select jsonb_agg(object_name order by queued_at) from (select object_name,queued_at from app_private.talk_file_trash order by queued_at limit 500) t),'[]'::jsonb));
end $$;
create function app_private.talk_trash_cleared(p_objects text[]) returns integer language plpgsql volatile security definer set search_path='' as $$
declare n integer;begin
 delete from app_private.talk_file_trash where object_name=any(p_objects);
 get diagnostics n=row_count;return n;
end $$;

-- ---- Our Group moves onto Talk ----
-- Carry the board across with the same ids, then remove the old rows so only one copy of the text exists.
insert into app_private.talk_messages(id,space_id,author_id,kind,body,pinned,goal_id,period_start,created_at,edited_at,deleted_at,deleted_by)
select p.id,s.id,p.author_id,p.kind,case when p.deleted_at is null then p.body end,p.pinned and p.deleted_at is null,p.goal_id,p.period_start,p.created_at,p.edited_at,p.deleted_at,p.deleted_by
from app_private.gg_posts p join app_private.talk_spaces s on (p.unit_id is null and s.kind='group' and s.group_id=p.group_id) or (p.unit_id is not null and s.kind='unit' and s.unit_id=p.unit_id);
insert into app_private.talk_milestones(goal_id,period_start) select goal_id,period_start from app_private.gg_posts where kind='milestone' on conflict do nothing;
insert into app_private.talk_reactions(message_id,member_id,emoji,created_at)
select r.target_id,r.member_id,case r.kind when 'heart' then '❤️' else '🙏' end,r.created_at
from app_private.gg_reactions r join app_private.talk_messages m on m.id=r.target_id and m.deleted_at is null where r.target_type='post'
on conflict do nothing;
do $$ begin
 if (select count(*) from app_private.gg_posts)<>(select count(*) from app_private.talk_messages where id in (select id from app_private.gg_posts)) then
  raise exception 'Talk carry over incomplete: a board post has no space';end if;
end $$;
delete from app_private.gg_reactions where target_type='post';
delete from app_private.gg_posts;

-- Goal celebrations post into the group's space, once per goal and period.
create or replace function app_private.gg_celebrate(p_group uuid,p_day date) returns void language plpgsql set search_path='' as $$
declare g app_private.gg_goals;pr record;v_space uuid;begin
 select id into v_space from app_private.talk_spaces where kind='group' and group_id=p_group;
 if v_space is null then return;end if;
 for g in select * from app_private.gg_goals where group_id=p_group and ended_at is null and starts_on<=p_day and (ends_on is null or ends_on>=p_day) loop
  select * into pr from app_private.gg_period(g,p_day);
  if app_private.gg_progress(g,pr.period_start,pr.period_end)>=g.target then
   insert into app_private.talk_milestones(goal_id,period_start) values(g.id,pr.period_start) on conflict do nothing;
   if found then
    insert into app_private.talk_messages(space_id,author_id,kind,body,goal_id,period_start)
     values(v_space,null,'milestone',
      case g.scope when 'group' then 'Our group reached its goal' when 'unit' then (select name from public.church_units where id=g.unit_id)||' reached its goal'
       else (select display_name from public.members where id=g.member_id)||' reached a personal goal' end
      ||': '||g.target||' '||case g.metric when 'preaching_times' then 'times preaching' when 'preaching_hours' then 'hours preaching'
       when 'people_preached' then 'people preached to' when 'studies' then 'Bible studies' else 'fruits' end||'!',g.id,pr.period_start);
   end if;
  end if;
 end loop;
end $$;

-- Our Group's workspace keeps its 'posts' list (the Overview shows pinned announcements) but reads it from Talk.
-- The old board commands are retired; the Talk tab now uses public.talk_command.
do $patch$
declare fn regprocedure;definition text;
 old_posts constant text:='select p.pinned pin,p.created_at c,app_private.gg_post_json(p,a) j from app_private.gg_posts p
   where cg is not null and p.group_id=cg and p.deleted_at is null and app_private.gg_reads_post(a,p)
    and (p.pinned or p.id in (select q.id from app_private.gg_posts q where q.group_id=cg and q.deleted_at is null
     and q.unit_id is not distinct from p.unit_id order by q.created_at desc limit 80))) x),''[]''::jsonb)';
 new_posts constant text:='select m.pinned pin,m.created_at c,app_private.talk_message_json(m,s,a,app_private.talk_moderates(a,s))||jsonb_build_object(''unitId'',s.unit_id) j
   from app_private.talk_messages m join app_private.talk_spaces s on s.id=m.space_id
   where cg is not null and app_private.talk_group_of(s)=cg and m.deleted_at is null and m.pinned and app_private.talk_reads_space(a,s)) x),''[]''::jsonb)';
 old_ops constant text:='elsif op=''post.create'' then';
 new_ops constant text:='elsif op in (''post.create'',''post.edit'',''post.delete'',''post.pin'') or (op=''react'' and p->>''targetType''=''post'') then
  raise exception ''GG_INVALID'' using errcode=''22023'';
 elsif op=''post.create.retired'' then';
 found_count integer;
begin
 fn:='app_private.group_goals_workspace(uuid)'::regprocedure;definition:=pg_get_functiondef(fn);
 found_count:=(length(definition)-length(replace(definition,old_posts,'')))/length(old_posts);
 if found_count<>1 then raise exception 'Our Group reviewed function changed; manual review required: %',fn;end if;
 execute replace(definition,old_posts,new_posts);
 fn:='app_private.group_goals_command(jsonb)'::regprocedure;definition:=pg_get_functiondef(fn);
 found_count:=(length(definition)-length(replace(definition,old_ops,'')))/length(old_ops);
 if found_count<>1 then raise exception 'Our Group reviewed function changed; manual review required: %',fn;end if;
 execute replace(definition,old_ops,new_ops);
end $patch$;

-- ---- Grants ----
create function public.talk_inbox(p_group uuid default null) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.talk_inbox(p_group)$$;
create function public.talk_unread() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.talk_unread()$$;
create function public.talk_space(p_space uuid,p_before timestamptz default null) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.talk_space(p_space,p_before)$$;
create function public.talk_file_open(p_file uuid) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.talk_file_open(p_file)$$;
create function public.talk_command(p_command jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.talk_command(p_command)$$;
create function public.talk_maintenance() returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.talk_maintenance()$$;
create function public.talk_trash_cleared(p_objects text[]) returns integer language sql volatile security invoker set search_path='' as $$select app_private.talk_trash_cleared(p_objects)$$;
do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where (n.nspname='app_private' and p.proname like 'talk\_%') or (n.nspname='public' and p.proname like 'talk\_%') loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;
end $$;
grant execute on function app_private.talk_inbox(uuid),app_private.talk_unread(),app_private.talk_space(uuid,timestamptz),
 app_private.talk_file_open(uuid),app_private.talk_command(jsonb) to authenticated;
grant execute on function public.talk_inbox(uuid),public.talk_unread(),public.talk_space(uuid,timestamptz),
 public.talk_file_open(uuid),public.talk_command(jsonb),public.talk_can_listen(text) to authenticated;
-- Retention runs with the server's service key only.
grant execute on function app_private.talk_maintenance(),app_private.talk_trash_cleared(text[]) to service_role;
grant execute on function public.talk_maintenance(),public.talk_trash_cleared(text[]) to service_role;
commit;
