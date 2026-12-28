-- Upgrade Media Team to Media Department: viewable assets (uploads, Drive, inline docs/palettes/storyboards),
-- per-project Slack channel bindings, and @model AI dispatch queue.
begin;

-- 1. Rename display label to Media Department (preserve stable module_key and route_path).
update app_private.app_modules
set display_name = 'Media Department',
    short_name = 'Media Dept',
    description = 'Projects, tasks, viewable assets, Slack channels and AI workflows.'
where module_key = 'media-team';

-- 2. Add per-project Slack channel metadata to events/projects.
alter table app_private.media_team_events
  add column if not exists slack_channel_name text not null default ''
    check (slack_channel_name = '' or slack_channel_name ~ '^[a-z0-9][a-z0-9_-]{0,79}$'),
  add column if not exists slack_channel_id text not null default ''
    check (slack_channel_id = '' or slack_channel_id ~ '^[CG][A-Z0-9]{6,20}$'),
  add column if not exists slack_workspace_url text not null default ''
    check (slack_workspace_url = '' or slack_workspace_url ~ '^https://[a-z0-9-]+\.slack\.com$'),
  add column if not exists slack_sync_enabled boolean not null default false;

-- 3. Creative & production assets table (planning, outline, script/story, brand, color, storyboard, media, export).
create table if not exists app_private.media_team_assets (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references app_private.media_team_events(id) on delete cascade,
  category text not null check (category in ('planning','outline','script','brand','color','storyboard','media','export')),
  title text not null check (char_length(btrim(title)) between 1 and 140),
  source text not null check (source in ('upload','drive','inline')),
  media_kind text not null check (media_kind in ('image','video','document','palette','storyboard','folder')),
  storage_path text check (storage_path is null or (char_length(storage_path) between 3 and 320 and storage_path !~ '\.\.')),
  mime_type text not null default '' check (char_length(mime_type) <= 120),
  file_size bigint check (file_size is null or (file_size >= 0 and file_size <= 536870912)),
  drive_url text,
  body text not null default '' check (char_length(body) <= 20000),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 8000),
  sort_order integer not null default 0,
  created_by uuid not null references public.members(id),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check (
    (source = 'upload' and storage_path is not null)
    or (source = 'drive' and drive_url is not null)
    or (source = 'inline')
  )
);

create index if not exists media_team_assets_event_cat_idx
  on app_private.media_team_assets (event_id, category, sort_order, created_at desc);

-- 4. @model AI dispatch queue (triggered from project updates or linked Slack channels).
create table if not exists app_private.media_team_ai_jobs (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references app_private.media_team_events(id) on delete cascade,
  note_id uuid references app_private.media_team_notes(id) on delete set null,
  requested_by uuid references public.members(id),
  slack_event_id text unique check (slack_event_id is null or char_length(slack_event_id) between 1 and 128),
  source text not null default 'app' check (source in ('app','slack')),
  model_handle text not null check (model_handle in ('claude','codex','gemini','gpt','little','resolve')),
  prompt text not null check (char_length(btrim(prompt)) between 1 and 4000),
  status text not null default 'queued' check (status in ('queued','running','completed','failed','cancelled')),
  result_summary text not null default '' check (char_length(result_summary) <= 8000),
  result_asset_id uuid references app_private.media_team_assets(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  started_at timestamptz,
  completed_at timestamptz
);

create index if not exists media_team_ai_jobs_event_idx
  on app_private.media_team_ai_jobs (event_id, created_at desc);
create index if not exists media_team_ai_jobs_status_idx
  on app_private.media_team_ai_jobs (status, created_at asc)
  where status in ('queued', 'running');

-- Enforce RLS and revoke direct table access on new private tables.
do $$declare t text;begin
  foreach t in array array['media_team_assets','media_team_ai_jobs'] loop
    execute format('alter table app_private.%I enable row level security', t);
    execute format('revoke all on app_private.%I from public, anon, authenticated', t);
  end loop;
end$$;

-- Provision private Supabase Storage bucket when running on hosted Supabase (no-op in PGlite unit tests).
do $$begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('media-dept-assets', 'media-dept-assets', false, 262144000)
    on conflict (id) do nothing;
  end if;
end$$;

-- 5. Update media_team_view_open to include assets, ai_jobs, and recent_notes (for hub Updates tab).
create or replace function app_private.media_team_view_open(p_event uuid default null) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a uuid := app_private.current_member_id();
  r text := app_private.media_team_role(a);
  is_owner boolean := app_private.is_owner(a);
  result jsonb;
begin
  if r is null or (p_event is not null and not app_private.media_team_can_read(a, p_event)) then
    raise exception 'Not authorized.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'actor', a,
    'role', r,
    'owner', is_owner,
    'roster', case when r = 'manager' then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.display_name, 'role', rr.role, 'enabled', coalesce(rr.enabled, false)
      ) order by m.display_name)
      from public.members m
      left join app_private.media_team_roster rr on rr.member_id = m.id
      where m.status = 'active' and (is_owner or rr.enabled)
    ), '[]'::jsonb) else '[]'::jsonb end,
    'events', coalesce((
      select jsonb_agg(
        to_jsonb(e) || jsonb_build_object(
          'asset_count', (select count(*)::integer from app_private.media_team_assets ast where ast.event_id = e.id),
          'open_ai_jobs', (select count(*)::integer from app_private.media_team_ai_jobs j where j.event_id = e.id and j.status in ('queued','running'))
        )
        order by e.call_at, e.id
      )
      from app_private.media_team_events e
      where app_private.media_team_can_read(a, e.id) and (p_event is null or e.id = p_event)
    ), '[]'::jsonb),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('event_id', p.event_id, 'id', m.id, 'name', m.display_name) order by m.display_name)
      from app_private.media_team_project_people p
      join public.members m on m.id = p.member_id
      where app_private.media_team_can_read(a, p.event_id) and (p_event is null or p.event_id = p_event)
    ), '[]'::jsonb),
    'tasks', coalesce((
      select jsonb_agg(to_jsonb(t) order by t.due_at, t.id)
      from app_private.media_team_tasks t
      where app_private.media_team_can_read(a, t.event_id) and (p_event is null or t.event_id = p_event)
    ), '[]'::jsonb),
    'versions', coalesce((
      select jsonb_agg(to_jsonb(v) order by v.task_id, v.version)
      from app_private.media_team_versions v
      join app_private.media_team_tasks t on t.id = v.task_id
      where p_event = t.event_id and app_private.media_team_can_read(a, t.event_id)
    ), '[]'::jsonb),
    'notes', coalesce((
      select jsonb_agg(to_jsonb(n) order by n.created_at, n.id) from (
        select n.*, m.display_name as author_name
        from app_private.media_team_notes n
        join public.members m on m.id = n.author_id
        where (p_event is not null and n.event_id = p_event and app_private.media_team_can_read(a, n.event_id) and n.kind = 'decision')
        union all
        (select n.*, m.display_name as author_name
         from app_private.media_team_notes n
         join public.members m on m.id = n.author_id
         where p_event is not null and n.event_id = p_event and app_private.media_team_can_read(a, n.event_id) and n.kind = 'discussion'
         order by n.created_at desc, n.id desc limit 100)
        union all
        (select n.*, m.display_name as author_name
         from app_private.media_team_notes n
         join public.members m on m.id = n.author_id
         where p_event is null and app_private.media_team_can_read(a, n.event_id)
         order by n.created_at desc, n.id desc limit 30)
      ) n
    ), '[]'::jsonb),
    'assets', coalesce((
      select jsonb_agg(
        to_jsonb(ast) || jsonb_build_object('author_name', m.display_name)
        order by ast.sort_order asc, ast.created_at desc, ast.id
      )
      from app_private.media_team_assets ast
      join public.members m on m.id = ast.created_by
      where p_event is not null and ast.event_id = p_event and app_private.media_team_can_read(a, ast.event_id)
    ), '[]'::jsonb),
    'ai_jobs', coalesce((
      select jsonb_agg(
        to_jsonb(j) || jsonb_build_object('requester_name', coalesce(m.display_name, 'Slack'))
        order by j.created_at desc, j.id
      )
      from app_private.media_team_ai_jobs j
      left join public.members m on m.id = j.requested_by
      where app_private.media_team_can_read(a, j.event_id) and (p_event is null or j.event_id = p_event)
      limit 50
    ), '[]'::jsonb)
  ) into result;

  return result;
end$$;

-- 6. Update media_team_command_open to support assets, Slack channel config, and @model AI jobs.
create or replace function app_private.media_team_command_open(p_action text, p jsonb, p_request uuid) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  a uuid := app_private.current_member_id();
  r text := app_private.media_team_role(a);
  o boolean := app_private.is_owner(a);
  e uuid;
  person uuid;
  backup uuid;
  t app_private.media_team_tasks;
  v app_private.media_team_versions;
  k text;
  receipt app_private.media_team_commands;
  fingerprint text;
  drive text;
  note_id uuid;
  asset_id uuid;
  job_id uuid;
  src text;
  cat text;
  mkind text;
  spath text;
  meta jsonb;
  s_name text;
  s_id text;
  s_url text;
  m_handle text;
  m_match text[];
  note_body text;
begin
  if r is null then raise exception 'Not authorized.' using errcode = '42501'; end if;
  if p_request is null or p_action is null or jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 28000 then
    raise exception 'Invalid command.' using errcode = '22023';
  end if;

  e := nullif(p->>'event', '')::uuid;
  if p_action not in ('roster', 'create') and (e is null or not app_private.media_team_can_read(a, e)) then
    raise exception 'Not authorized.' using errcode = '42501';
  end if;
  if (p_action = 'roster' and not o)
     or (p_action in ('create','edit','person','remove-person','task','edit-task','decide','deliver','decision','slack','delete-asset','ai-job-cancel') and r <> 'manager') then
    raise exception 'Not authorized.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(a::text || p_request::text, 0));
  fingerprint := md5(p_action || p::text);
  select * into receipt from app_private.media_team_commands where actor = a and request_id = p_request;
  if found then
    if receipt.command_hash <> fingerprint or (receipt.event_id is not null and not app_private.media_team_can_read(a, receipt.event_id)) then
      raise exception 'Invalid retry.' using errcode = '22023';
    end if;
    return jsonb_build_object('event', receipt.event_id);
  end if;

  if p_action = 'roster' then
    person := (p->>'person')::uuid;
    k := p->>'role';
    if not exists(select 1 from public.members where id = person and status = 'active') or k is null or k not in ('manager','participant','disabled') then
      raise exception 'Invalid roster entry.' using errcode = '22023';
    end if;
    insert into app_private.media_team_roster(member_id, role, enabled)
    values (person, case when k = 'disabled' then 'participant' else k end, k <> 'disabled')
    on conflict (member_id) do update set role = excluded.role, enabled = excluded.enabled;
    e := null;

  elsif p_action in ('create', 'edit') then
    drive := app_private.media_team_drive(p->>'drive');
    s_name := lower(regexp_replace(coalesce(btrim(p->>'slackChannelName'), ''), '^#', ''));
    if p_action = 'create' then
      insert into app_private.media_team_events(title, brief, location, call_at, drive_url, slack_channel_name, created_by)
      values (btrim(p->>'title'), coalesce(p->>'brief', ''), coalesce(p->>'location', ''), (p->>'callAt')::timestamptz, drive, s_name, a)
      returning id into e;
      insert into app_private.media_team_project_people values (e, a);
    else
      update app_private.media_team_events
      set title = btrim(p->>'title'),
          brief = coalesce(p->>'brief', ''),
          location = coalesce(p->>'location', ''),
          call_at = (p->>'callAt')::timestamptz,
          drive_url = drive,
          slack_channel_name = case when p ? 'slackChannelName' then s_name else slack_channel_name end
      where id = e;
    end if;

  elsif p_action = 'slack' then
    s_name := lower(regexp_replace(coalesce(btrim(p->>'channelName'), ''), '^#', ''));
    s_id := upper(coalesce(btrim(p->>'channelId'), ''));
    s_url := regexp_replace(coalesce(btrim(p->>'workspaceUrl'), ''), '/+$', '');
    update app_private.media_team_events
    set slack_channel_name = s_name,
        slack_channel_id = s_id,
        slack_workspace_url = s_url,
        slack_sync_enabled = coalesce((p->>'syncEnabled')::boolean, false)
    where id = e;

  elsif p_action = 'person' then
    person := (p->>'person')::uuid;
    if app_private.media_team_role(person) is null then
      raise exception 'Choose an active Media Department member.' using errcode = '22023';
    end if;
    insert into app_private.media_team_project_people values (e, person) on conflict do nothing;

  elsif p_action = 'remove-person' then
    person := (p->>'person')::uuid;
    if person = a then raise exception 'A coordinator cannot remove their own project access.' using errcode = '22023'; end if;
    delete from app_private.media_team_project_people where event_id = e and member_id = person;

  elsif p_action in ('task', 'edit-task') then
    person := (p->>'owner')::uuid;
    backup := nullif(p->>'backup', '')::uuid;
    if not coalesce(app_private.media_team_can_read(person, e), false)
       or (backup is not null and not coalesce(app_private.media_team_can_read(backup, e), false)) then
      raise exception 'Choose assigned project participants.' using errcode = '22023';
    end if;
    if p_action = 'task' then
      insert into app_private.media_team_tasks(event_id, title, owner_id, backup_id, due_at, kind)
      values (e, btrim(p->>'title'), person, backup, (p->>'dueAt')::timestamptz, coalesce(p->>'kind', 'deliverable'));
    else
      update app_private.media_team_tasks
      set title = btrim(p->>'title'), owner_id = person, backup_id = backup, due_at = (p->>'dueAt')::timestamptz
      where event_id = e and id = (p->>'task')::uuid and state in ('todo', 'progress');
      if not found then raise exception 'Only work not in review can be reassigned.' using errcode = '22023'; end if;
    end if;

  elsif p_action in ('discussion', 'decision') then
    note_body := btrim(p->>'body');
    insert into app_private.media_team_notes(event_id, author_id, kind, body)
    values (e, a, p_action, note_body)
    returning id into note_id;

    -- Automatically queue an AI dispatch job when a discussion post mentions @claude, @codex, @gemini, @gpt, @little, or @resolve.
    if p_action = 'discussion' then
      m_match := regexp_match(note_body, '(^|[[:space:]])@(claude|codex|gemini|gpt|little|resolve)\y', 'i');
      if m_match is not null then
        m_handle := lower(m_match[2]);
        insert into app_private.media_team_ai_jobs(event_id, note_id, requested_by, source, model_handle, prompt, status)
        values (e, note_id, a, 'app', m_handle, note_body, 'queued')
        returning id into job_id;
      end if;
    end if;

  elsif p_action in ('asset', 'edit-asset') then
    cat := coalesce(p->>'category', 'media');
    src := coalesce(p->>'source', 'inline');
    mkind := coalesce(p->>'mediaKind', 'document');
    drive := case when src = 'drive' then app_private.media_team_drive(p->>'drive') else null end;
    spath := case when src = 'upload' then nullif(btrim(coalesce(p->>'storagePath', '')), '') else null end;
    if src = 'upload' and (spath is null or spath not like e::text || '/%') then
      raise exception 'Invalid uploaded asset path.' using errcode = '22023';
    end if;
    meta := case when jsonb_typeof(p->'metadata') = 'object' then p->'metadata' else '{}'::jsonb end;
    if p_action = 'asset' then
      insert into app_private.media_team_assets(
        event_id, category, title, source, media_kind, storage_path, mime_type, file_size, drive_url, body, metadata, sort_order, created_by
      ) values (
        e, cat, btrim(p->>'title'), src, mkind, spath,
        coalesce(btrim(p->>'mimeType'), ''),
        nullif(p->>'fileSize', '')::bigint,
        drive,
        coalesce(p->>'body', ''),
        meta,
        coalesce(nullif(p->>'sortOrder', '')::integer, 0),
        a
      ) returning id into asset_id;
    else
      asset_id := (p->>'asset')::uuid;
      update app_private.media_team_assets
      set category = cat,
          title = btrim(p->>'title'),
          body = coalesce(p->>'body', ''),
          drive_url = case when source = 'drive' then app_private.media_team_drive(p->>'drive') else drive_url end,
          metadata = meta,
          updated_at = clock_timestamp()
      where id = asset_id and event_id = e and (r = 'manager' or created_by = a);
      if not found then raise exception 'Not authorized.' using errcode = '42501'; end if;
    end if;

  elsif p_action = 'delete-asset' then
    delete from app_private.media_team_assets where id = (p->>'asset')::uuid and event_id = e;
    if not found then raise exception 'Asset not found.' using errcode = '22023'; end if;

  elsif p_action = 'ai-job' then
    m_handle := lower(coalesce(btrim(p->>'model'), ''));
    insert into app_private.media_team_ai_jobs(event_id, requested_by, source, model_handle, prompt, status)
    values (e, a, 'app', m_handle, btrim(p->>'prompt'), 'queued')
    returning id into job_id;

  elsif p_action = 'ai-job-cancel' then
    update app_private.media_team_ai_jobs
    set status = 'cancelled', completed_at = clock_timestamp()
    where id = (p->>'job')::uuid and event_id = e and status in ('queued', 'running');
    if not found then raise exception 'Only active AI jobs can be cancelled.' using errcode = '22023'; end if;

  elsif p_action in ('start', 'submit', 'complete', 'decide', 'deliver') then
    select * into t from app_private.media_team_tasks where id = (p->>'task')::uuid and event_id = e for update;
    if not found then raise exception 'Not authorized.' using errcode = '42501'; end if;
    if p_action in ('start', 'submit', 'complete') and a is distinct from t.owner_id and a is distinct from t.backup_id then
      raise exception 'Not authorized.' using errcode = '42501';
    end if;
    if p_action = 'start' and t.state = 'todo' then
      update app_private.media_team_tasks set state = 'progress' where id = t.id;
    elsif p_action = 'complete' and t.kind = 'checklist' and t.state in ('todo', 'progress') then
      update app_private.media_team_tasks set state = 'delivered' where id = t.id;
    elsif p_action = 'submit' and t.kind = 'deliverable' and t.state in ('todo', 'progress') then
      drive := app_private.media_team_drive(p->>'drive');
      if drive is null then raise exception 'Add a Drive cut.' using errcode = '22023'; end if;
      insert into app_private.media_team_versions(task_id, version, drive_url, submitted_by)
      select t.id, coalesce(max(version), 0) + 1, drive, a from app_private.media_team_versions where task_id = t.id;
      update app_private.media_team_tasks set state = 'review' where id = t.id;
    elsif p_action = 'decide' and t.state = 'review' then
      select * into v from app_private.media_team_versions where task_id = t.id order by version desc limit 1;
      k := p->>'decision';
      if not found or v.version is distinct from (p->>'version')::integer or v.decision is not null
         or k is null or k not in ('changes', 'approved')
         or (k = 'changes' and coalesce(btrim(p->>'note'), '') = '') then
        raise exception 'Refresh or add a note for requested changes.' using errcode = '22023';
      end if;
      if v.submitted_by = a then raise exception 'A different coordinator must review this cut.' using errcode = '42501'; end if;
      update app_private.media_team_versions
      set decision = k, note = btrim(coalesce(p->>'note', '')), decided_by = a, decided_at = clock_timestamp()
      where task_id = t.id and version = v.version;
      update app_private.media_team_tasks
      set state = case k when 'approved' then 'approved' else 'progress' end
      where id = t.id;
    elsif p_action = 'deliver' and t.state = 'approved' then
      update app_private.media_team_tasks set state = 'delivered' where id = t.id;
    else
      raise exception 'Invalid stage change.' using errcode = '22023';
    end if;
  else
    raise exception 'Unknown command.' using errcode = '22023';
  end if;

  insert into app_private.media_team_commands(actor, request_id, command_hash, event_id)
  values (a, p_request, fingerprint, e);

  return jsonb_build_object(
    'event', e,
    'asset', asset_id,
    'job', job_id
  );
end$$;

-- 7. Gated helpers for authenticated asset upload & signed download authorization.
create or replace function app_private.media_team_asset_access(p_asset uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  actor_id uuid := app_private.current_member_id();
  rec app_private.media_team_assets;
begin
  if not app_private.module_allowed(actor_id, (
    select id from app_private.app_modules where module_key = 'media-team'
  )) then
    raise exception 'Media Department is unavailable.' using errcode = '42501';
  end if;
  select * into rec from app_private.media_team_assets where id = p_asset;
  if not found or not app_private.media_team_can_read(actor_id, rec.event_id) then
    raise exception 'Not authorized.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'id', rec.id,
    'event_id', rec.event_id,
    'source', rec.source,
    'storage_path', rec.storage_path,
    'mime_type', rec.mime_type,
    'title', rec.title
  );
end$$;

create or replace function public.media_team_asset_access(p_asset uuid) returns jsonb
  language sql stable security invoker set search_path = '' as $$
  select app_private.media_team_asset_access(p_asset)
$$;

-- 8. Service-role helpers for inbound Slack @model mentions and AI worker job completion.
create or replace function app_private.media_team_slack_enqueue(p_channel_id text, p_model text, p_prompt text, p_slack_event_id text) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  ev_id uuid;
  ev_title text;
  job_id uuid;
begin
  if p_slack_event_id is null or char_length(p_slack_event_id) not between 1 and 128 then
    raise exception 'Invalid Slack event.' using errcode = '22023';
  end if;
  select id, title into ev_id, ev_title
  from app_private.media_team_events
  where slack_channel_id = upper(btrim(p_channel_id)) and slack_sync_enabled = true
  limit 1;
  if not found then
    return jsonb_build_object('matched', false);
  end if;
  insert into app_private.media_team_ai_jobs(event_id, source, model_handle, prompt, status, slack_event_id)
  values (ev_id, 'slack', lower(btrim(p_model)), left(btrim(p_prompt), 4000), 'queued', p_slack_event_id)
  on conflict (slack_event_id) do nothing
  returning id into job_id;
  return jsonb_build_object('matched', true, 'queued', job_id is not null, 'event', ev_id, 'title', ev_title, 'job', job_id);
end$$;

create or replace function app_private.media_team_ai_job_finish(p_job uuid, p_status text, p_summary text) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_status is null or p_status not in ('running', 'completed', 'failed') then
    raise exception 'Invalid AI job status.' using errcode = '22023';
  end if;
  update app_private.media_team_ai_jobs
  set status = p_status,
      started_at = case when p_status = 'running' then coalesce(started_at, clock_timestamp()) else started_at end,
      completed_at = case when p_status in ('completed', 'failed') then clock_timestamp() else completed_at end,
      result_summary = case when p_summary is not null then left(p_summary, 8000) else result_summary end
  where id = p_job
    and ((p_status = 'running' and status = 'queued')
      or (p_status in ('completed', 'failed') and status = 'running'));
  return found;
end$$;

create or replace function public.media_team_slack_enqueue(p_channel_id text, p_model text, p_prompt text, p_slack_event_id text) returns jsonb
  language sql volatile security invoker set search_path = '' as $$
  select app_private.media_team_slack_enqueue(p_channel_id, p_model, p_prompt, p_slack_event_id)
$$;

create or replace function public.media_team_ai_job_finish(p_job uuid, p_status text, p_summary text) returns boolean
  language sql volatile security invoker set search_path = '' as $$
  select app_private.media_team_ai_job_finish(p_job, p_status, p_summary)
$$;

-- Re-assert strict privileges on private open functions and new helpers.
revoke all on function app_private.media_team_view_open(uuid),
  app_private.media_team_command_open(text, jsonb, uuid) from public, anon, authenticated, service_role;
revoke all on function app_private.media_team_asset_access(uuid),
  public.media_team_asset_access(uuid) from public, anon, authenticated, service_role;
grant execute on function app_private.media_team_asset_access(uuid),
  public.media_team_asset_access(uuid) to authenticated;
revoke all on function app_private.media_team_slack_enqueue(text, text, text, text),
  public.media_team_slack_enqueue(text, text, text, text),
  app_private.media_team_ai_job_finish(uuid, text, text),
  public.media_team_ai_job_finish(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function app_private.media_team_slack_enqueue(text, text, text, text),
  public.media_team_slack_enqueue(text, text, text, text),
  app_private.media_team_ai_job_finish(uuid, text, text),
  public.media_team_ai_job_finish(uuid, text, text) to service_role;

commit;
