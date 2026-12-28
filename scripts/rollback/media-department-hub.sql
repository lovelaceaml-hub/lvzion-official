-- Undo for 20261228123000_media_department_hub.sql.
-- Read-only copy first if any records were created:
--   select * from app_private.media_team_assets;
--   select * from app_private.media_team_ai_jobs;
-- Dropping the new tables and Slack columns deletes any saved assets, AI jobs, or Slack bindings,
-- so it needs the owner's yes once used. The private storage bucket 'media-dept-assets' is left intact.
begin;

drop function if exists public.media_team_ai_job_finish(uuid, text, text);
drop function if exists app_private.media_team_ai_job_finish(uuid, text, text);
drop function if exists public.media_team_slack_enqueue(text, text, text, text);
drop function if exists app_private.media_team_slack_enqueue(text, text, text, text);
drop function if exists public.media_team_asset_access(uuid);
drop function if exists app_private.media_team_asset_access(uuid);

create or replace function app_private.media_team_view_open(p_event uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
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

create or replace function app_private.media_team_command_open(p_action text,p jsonb,p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id(); r text:=app_private.media_team_role(a); o boolean:=app_private.is_owner(a);
 e uuid; person uuid; backup uuid; t app_private.media_team_tasks; v app_private.media_team_versions; k text;
 receipt app_private.media_team_commands; fingerprint text; drive text;
begin
 if r is null then raise exception 'Not authorized.' using errcode='42501'; end if;
 if p_request is null or p_action is null or jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>9000 then
  raise exception 'Invalid command.' using errcode='22023';
 end if;
 e:=nullif(p->>'event','')::uuid;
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

revoke all on function app_private.media_team_view_open(uuid),
  app_private.media_team_command_open(text, jsonb, uuid) from public, anon, authenticated, service_role;

drop table if exists app_private.media_team_ai_jobs;
drop table if exists app_private.media_team_assets;

alter table app_private.media_team_events
  drop column if exists slack_sync_enabled,
  drop column if exists slack_workspace_url,
  drop column if exists slack_channel_id,
  drop column if exists slack_channel_name;

update app_private.app_modules
set display_name = 'Media Team',
    short_name = 'Media Team',
    description = 'Plan coverage, track deliverables and review edits.'
where module_key = 'media-team';

commit;
