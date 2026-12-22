begin;
create table app_private.media_team_roster (
 member_id uuid primary key references public.members,
 role text not null check (role in ('manager','participant')),
 enabled boolean not null default true
);
create table app_private.media_team_events (
 id uuid primary key default gen_random_uuid(), title text not null check(char_length(btrim(title)) between 1 and 100),
 brief text not null check(char_length(brief)<=4000), location text not null check(char_length(location)<=200),
 call_at timestamptz not null check(isfinite(call_at)), drive_url text,
 created_by uuid not null references public.members, created_at timestamptz not null default now()
);
create table app_private.media_team_project_people (
 event_id uuid not null references app_private.media_team_events,
 member_id uuid not null references public.members,
 primary key(event_id,member_id)
);
create table app_private.media_team_tasks (
 id uuid primary key default gen_random_uuid(), event_id uuid not null,
 title text not null check(char_length(btrim(title)) between 1 and 120),
 owner_id uuid not null, backup_id uuid, due_at timestamptz not null check(isfinite(due_at)),
 kind text not null default 'deliverable' check(kind in ('checklist','deliverable')),
 state text not null default 'todo' check(state in ('todo','progress','review','approved','delivered')),
 foreign key(event_id,owner_id) references app_private.media_team_project_people(event_id,member_id),
 foreign key(event_id,backup_id) references app_private.media_team_project_people(event_id,member_id),
 check(owner_id is distinct from backup_id)
);
create index media_team_task_event on app_private.media_team_tasks(event_id,due_at);
create table app_private.media_team_versions (
 task_id uuid not null references app_private.media_team_tasks, version integer not null check(version>0),
 drive_url text not null, submitted_by uuid not null references public.members,
 submitted_at timestamptz not null default now(), decision text check(decision in ('changes','approved')),
 note text not null default '' check(char_length(note)<=1000), decided_by uuid references public.members,
 decided_at timestamptz, primary key(task_id,version)
);
create table app_private.media_team_notes (
 id uuid primary key default gen_random_uuid(), event_id uuid not null references app_private.media_team_events,
 author_id uuid not null references public.members, kind text not null check(kind in ('discussion','decision')),
 body text not null check(char_length(btrim(body)) between 1 and 2000), created_at timestamptz not null default clock_timestamp()
);
create index media_team_notes_event on app_private.media_team_notes(event_id,kind,created_at desc);
create table app_private.media_team_commands (
 actor uuid not null references public.members, request_id uuid not null,
 command_hash text not null, event_id uuid, created_at timestamptz not null default clock_timestamp(), primary key(actor,request_id)
);
do $$declare t text;begin
 foreach t in array array['media_team_roster','media_team_events','media_team_project_people','media_team_tasks','media_team_versions','media_team_notes','media_team_commands'] loop
  execute format('alter table app_private.%I enable row level security',t);
  execute format('revoke all on app_private.%I from public,anon,authenticated',t);
 end loop;
end$$;

create function app_private.media_team_role(a uuid) returns text language sql stable set search_path='' as $$
 select case when app_private.is_owner(a) then 'manager' when app_private.has_member_account(a) then
 (select role from app_private.media_team_roster where member_id=a and enabled) end
$$;
create function app_private.media_team_can_read(a uuid,e uuid) returns boolean language sql stable set search_path='' as $$
 select app_private.media_team_role(a) is not null and exists(select 1 from app_private.media_team_events where id=e)
 and (app_private.is_owner(a) or exists(select 1 from app_private.media_team_project_people where event_id=e and member_id=a))
$$;
create function app_private.media_team_drive(u text) returns text language plpgsql immutable set search_path='' as $$
begin
 if coalesce(u,'')='' then return null; end if;
 if char_length(u)>320 or u !~ '^https://drive[.]google[.]com/(drive/folders/[A-Za-z0-9_-]{8,150}|file/d/[A-Za-z0-9_-]{8,150}(/view)?)$' then
  raise exception 'Use a Google Drive folder or file link without query parameters.' using errcode='22023';
 end if;
 return u;
end$$;

-- Keep every existing module rule intact; only the new tile uses the private media roster.
create or replace function app_private.module_allowed(p_member uuid,p_module uuid)
returns boolean language sql stable set search_path='' as $$
 select p_member is not null and exists(
  select 1 from app_private.app_modules m
  where m.id=p_module and m.status='approved' and m.approved_at is not null
    and case when m.module_key='media-team' then app_private.media_team_role(p_member) is not null else (
     app_private.has_member_account(p_member)
     or exists(select 1 from app_private.module_access_grants g
            where g.module_id=m.id and g.member_id=p_member and g.ended_at is null and g.granted_at<=now())
     or (m.id='91000000-0000-4000-8000-000000000001' and app_private.study_leader_access(p_member))
    ) end
 )
$$;
insert into app_private.app_modules (module_key,display_name,short_name,description,accent,route_path,status,approved_at)
values ('media-team','Media Team','Media Team','Plan coverage, track deliverables and review edits.','#576680','/modules/media-team','approved',clock_timestamp());

create function app_private.media_team_view(p_event uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id(); r text:=app_private.media_team_role(a); is_owner boolean:=app_private.is_owner(a); result jsonb;
begin
 if r is null or (p_event is not null and not app_private.media_team_can_read(a,p_event)) then raise exception 'Not authorized.' using errcode='42501';end if;
 select jsonb_build_object('actor',a,'role',r,'owner',is_owner,
  'roster',case when r='manager' then coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.display_name,'role',rr.role,'enabled',coalesce(rr.enabled,false)) order by m.display_name)
   from public.members m left join app_private.media_team_roster rr on rr.member_id=m.id where m.status='active' and (is_owner or rr.enabled)), '[]'::jsonb) else '[]'::jsonb end,
  'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.call_at,e.id) from app_private.media_team_events e
   where app_private.media_team_can_read(a,e.id) and (p_event is null or e.id=p_event)), '[]'::jsonb),
  'people',coalesce((select jsonb_agg(jsonb_build_object('event_id',p.event_id,'id',m.id,'name',m.display_name) order by m.display_name)
   from app_private.media_team_project_people p join public.members m on m.id=p.member_id
   where app_private.media_team_can_read(a,p.event_id) and (p_event is null or p.event_id=p_event)), '[]'::jsonb),
  'tasks',coalesce((select jsonb_agg(to_jsonb(t) order by t.due_at,t.id) from app_private.media_team_tasks t
   where app_private.media_team_can_read(a,t.event_id) and (p_event is null or t.event_id=p_event)), '[]'::jsonb),
  'versions',coalesce((select jsonb_agg(to_jsonb(v) order by v.task_id,v.version) from app_private.media_team_versions v
   join app_private.media_team_tasks t on t.id=v.task_id where p_event=t.event_id and app_private.media_team_can_read(a,t.event_id)), '[]'::jsonb),
  'notes',coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at,n.id) from (
   select n.*,m.display_name as author_name from app_private.media_team_notes n join public.members m on m.id=n.author_id
   where n.event_id=p_event and app_private.media_team_can_read(a,n.event_id) and n.kind='decision'
   union all
   (select n.*,m.display_name as author_name from app_private.media_team_notes n join public.members m on m.id=n.author_id
   where n.event_id=p_event and app_private.media_team_can_read(a,n.event_id) and n.kind='discussion' order by n.created_at desc,n.id desc limit 100)
  ) n), '[]'::jsonb)) into result;
 return result;
end$$;

create function app_private.media_team_command(p_action text,p jsonb,p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id(); r text:=app_private.media_team_role(a); o boolean:=app_private.is_owner(a);
 e uuid; person uuid; backup uuid; t app_private.media_team_tasks; v app_private.media_team_versions; k text;
 receipt app_private.media_team_commands; fingerprint text; drive text;
begin
 if r is null then raise exception 'Not authorized.' using errcode='42501'; end if;
 if p_request is null or p_action is null or jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>9000 then
  raise exception 'Invalid command.' using errcode='22023';
 end if;
 e:=nullif(p->>'event','')::uuid;
 -- Scope checks precede return of any saved command receipt.
 if p_action not in ('roster','create') and (e is null or not app_private.media_team_can_read(a,e)) then
  raise exception 'Not authorized.' using errcode='42501';
 end if;
 if (p_action='roster' and not o) or (p_action in ('create','edit','person','remove-person','task','edit-task','decide','deliver','decision') and r<>'manager') then
  raise exception 'Not authorized.' using errcode='42501';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(a::text||p_request::text,0));
 fingerprint:=md5(p_action||p::text);
 select * into receipt from app_private.media_team_commands where actor=a and request_id=p_request;
 if found then
  if receipt.command_hash<>fingerprint or (receipt.event_id is not null and not app_private.media_team_can_read(a,receipt.event_id)) then
   raise exception 'Invalid retry.' using errcode='22023';
  end if;
  return jsonb_build_object('event',receipt.event_id);
 end if;
 if p_action='roster' then
  person:=(p->>'person')::uuid; k:=p->>'role';
  if not exists(select 1 from public.members where id=person and status='active') or k is null or k not in ('manager','participant','disabled') then
   raise exception 'Invalid roster entry.' using errcode='22023';
  end if;
  insert into app_private.media_team_roster(member_id,role,enabled) values(person,case when k='disabled' then 'participant' else k end,k<>'disabled')
  on conflict(member_id) do update set role=excluded.role,enabled=excluded.enabled;
  e:=null;
 elsif p_action in ('create','edit') then
  drive:=app_private.media_team_drive(p->>'drive');
  if p_action='create' then
   insert into app_private.media_team_events(title,brief,location,call_at,drive_url,created_by)
    values(btrim(p->>'title'),coalesce(p->>'brief',''),coalesce(p->>'location',''),(p->>'callAt')::timestamptz,drive,a) returning id into e;
   insert into app_private.media_team_project_people values(e,a);
  else update app_private.media_team_events set title=btrim(p->>'title'),brief=coalesce(p->>'brief',''),location=coalesce(p->>'location',''),
    call_at=(p->>'callAt')::timestamptz,drive_url=drive where id=e;
  end if;
 elsif p_action='person' then
  person:=(p->>'person')::uuid;
  if app_private.media_team_role(person) is null then raise exception 'Choose an active Media Team member.' using errcode='22023';end if;
  insert into app_private.media_team_project_people values(e,person) on conflict do nothing;
 elsif p_action='remove-person' then
  person:=(p->>'person')::uuid;
  if person=a then raise exception 'A coordinator cannot remove their own project access.' using errcode='22023';end if;
  delete from app_private.media_team_project_people where event_id=e and member_id=person;
 elsif p_action in ('task','edit-task') then
  person:=(p->>'owner')::uuid;backup:=nullif(p->>'backup','')::uuid;
  if not coalesce(app_private.media_team_can_read(person,e),false) or
   (backup is not null and not coalesce(app_private.media_team_can_read(backup,e),false)) then
   raise exception 'Choose assigned project participants.' using errcode='22023';
  end if;
  if p_action='task' then
   insert into app_private.media_team_tasks(event_id,title,owner_id,backup_id,due_at,kind)
    values(e,btrim(p->>'title'),person,backup,(p->>'dueAt')::timestamptz,coalesce(p->>'kind','deliverable'));
  else
   update app_private.media_team_tasks set title=btrim(p->>'title'),owner_id=person,backup_id=backup,due_at=(p->>'dueAt')::timestamptz
    where event_id=e and id=(p->>'task')::uuid and state in ('todo','progress');
   if not found then raise exception 'Only work not in review can be reassigned.' using errcode='22023';end if;
  end if;
 elsif p_action in ('discussion','decision') then
  insert into app_private.media_team_notes(event_id,author_id,kind,body) values(e,a,p_action,btrim(p->>'body'));
 elsif p_action in ('start','submit','complete','decide','deliver') then
  select * into t from app_private.media_team_tasks where id=(p->>'task')::uuid and event_id=e for update;
  if not found then raise exception 'Not authorized.' using errcode='42501'; end if;
  if p_action in ('start','submit','complete') and a is distinct from t.owner_id and a is distinct from t.backup_id then
   raise exception 'Not authorized.' using errcode='42501';
  end if;
  if p_action='start' and t.state='todo' then
   update app_private.media_team_tasks set state='progress' where id=t.id;
  elsif p_action='complete' and t.kind='checklist' and t.state in ('todo','progress') then
   update app_private.media_team_tasks set state='delivered' where id=t.id;
  elsif p_action='submit' and t.kind='deliverable' and t.state in ('todo','progress') then
   drive:=app_private.media_team_drive(p->>'drive');
   if drive is null then raise exception 'Add a Drive cut.' using errcode='22023';end if;
   insert into app_private.media_team_versions(task_id,version,drive_url,submitted_by)
   select t.id,coalesce(max(version),0)+1,drive,a from app_private.media_team_versions where task_id=t.id;
   update app_private.media_team_tasks set state='review' where id=t.id;
  elsif p_action='decide' and t.state='review' then
   select * into v from app_private.media_team_versions where task_id=t.id order by version desc limit 1;
   k:=p->>'decision';
   if not found or v.version is distinct from (p->>'version')::integer or v.decision is not null or
     k is null or k not in ('changes','approved') or (k='changes' and coalesce(btrim(p->>'note'),'')='') then
    raise exception 'Refresh or add a note for requested changes.' using errcode='22023';
   end if;
   if v.submitted_by=a then raise exception 'A different coordinator must review this cut.' using errcode='42501';end if;
   update app_private.media_team_versions set decision=k,note=btrim(coalesce(p->>'note','')),decided_by=a,decided_at=clock_timestamp()
    where task_id=t.id and version=v.version;
   update app_private.media_team_tasks set state=case k when 'approved' then 'approved' else 'progress' end where id=t.id;
  elsif p_action='deliver' and t.state='approved' then
   update app_private.media_team_tasks set state='delivered' where id=t.id;
  else raise exception 'Invalid stage change.' using errcode='22023';end if;
 else raise exception 'Unknown command.' using errcode='22023';
 end if;
 insert into app_private.media_team_commands(actor,request_id,command_hash,event_id) values (a,p_request,fingerprint,e);
 return jsonb_build_object('event',e);
end$$;

create function public.media_team_view(p_event uuid default null) returns jsonb language sql stable security invoker set search_path='' as $$
 select app_private.media_team_view(p_event)
$$;
create function public.media_team_command(p_action text,p jsonb,p_request uuid) returns jsonb language sql volatile security invoker set search_path='' as $$
 select app_private.media_team_command(p_action,p,p_request)
$$;
revoke all on function app_private.media_team_role(uuid),app_private.media_team_can_read(uuid,uuid),app_private.media_team_drive(text) from public,anon,authenticated;
revoke all on function public.media_team_view(uuid),app_private.media_team_view(uuid),public.media_team_command(text,jsonb,uuid),app_private.media_team_command(text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.media_team_view(uuid),app_private.media_team_view(uuid),public.media_team_command(text,jsonb,uuid),app_private.media_team_command(text,jsonb,uuid) to authenticated;
commit;
