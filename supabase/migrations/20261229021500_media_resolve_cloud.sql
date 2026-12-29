-- Connect DaVinci Resolve & Blackmagic Cloud project server metadata to Media Department projects.
begin;

alter table app_private.media_team_events
  add column if not exists resolve_server_type text not null default ''
    check (resolve_server_type in ('', 'blackmagic_cloud', 'project_server', 'local')),
  add column if not exists resolve_cloud_url text not null default ''
    check (resolve_cloud_url = '' or resolve_cloud_url ~ '^https://([a-z0-9-]+\.)?blackmagicdesign\.com(/[^\s]*)?$'),
  add column if not exists resolve_library_name text not null default ''
    check (char_length(resolve_library_name) <= 100),
  add column if not exists resolve_project_name text not null default ''
    check (char_length(resolve_project_name) <= 120),
  add column if not exists resolve_proxy_mode text not null default 'proxy_only'
    check (resolve_proxy_mode in ('proxy_only', 'originals', 'mixed')),
  add column if not exists resolve_resolution text not null default ''
    check (char_length(resolve_resolution) <= 40),
  add column if not exists resolve_frame_rate text not null default ''
    check (char_length(resolve_frame_rate) <= 24),
  add column if not exists resolve_drp_url text,
  add column if not exists resolve_sync_notes text not null default ''
    check (char_length(resolve_sync_notes) <= 600);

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
  r_type text;
  r_url text;
  r_lib text;
  r_proj text;
  r_proxy text;
  r_res text;
  r_fps text;
  r_drp text;
  r_notes text;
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
     or (p_action in ('create','edit','person','remove-person','task','edit-task','decide','deliver','decision','slack','resolve','delete-asset','ai-job-cancel') and r <> 'manager') then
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

  elsif p_action = 'resolve' then
    r_type := lower(coalesce(btrim(p->>'serverType'), ''));
    r_url := regexp_replace(coalesce(btrim(p->>'cloudUrl'), ''), '/+$', '');
    r_lib := btrim(coalesce(p->>'libraryName', ''));
    r_proj := btrim(coalesce(p->>'projectName', ''));
    r_proxy := lower(coalesce(nullif(btrim(p->>'proxyMode'), ''), 'proxy_only'));
    r_res := btrim(coalesce(p->>'resolution', ''));
    r_fps := btrim(coalesce(p->>'frameRate', ''));
    r_drp := app_private.media_team_drive(p->>'drpUrl');
    r_notes := btrim(coalesce(p->>'syncNotes', ''));
    update app_private.media_team_events
    set resolve_server_type = r_type,
        resolve_cloud_url = r_url,
        resolve_library_name = r_lib,
        resolve_project_name = r_proj,
        resolve_proxy_mode = r_proxy,
        resolve_resolution = r_res,
        resolve_frame_rate = r_fps,
        resolve_drp_url = r_drp,
        resolve_sync_notes = r_notes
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

revoke all on function app_private.media_team_command_open(text, jsonb, uuid) from public, anon, authenticated, service_role;

commit;
