-- Concert emails keep going until their list is finished (project risk r120, 2026-12-24).
--
-- Why: the daily run stops after 45 seconds, about 60 emails, and each message had only two runs. On December 5 and 6
-- that sent 120 of 220 reminders. Nothing said the other 100 were never sent.
--
-- What the mail plan really allows (Resend free plan): 100 emails a UTC day and 3,000 a month, for everything the app
-- sends. Resend warns at 100 and refuses everything, sign-in links included, at 200 (its notice of 2026-12-07).
--
-- 1. mail_limits and mail_days: the plan's numbers in one row, and how many emails went out each UTC day.
--    Mass email stops at 80 a day so sign-in links and tickets keep their share.
-- 2. concert_outreach_window(): when each message may go out, 9 AM to 8 PM in Las Vegas. The reminder starts earlier
--    than the day before when the list is too long for two days. concert_outreach_claim() itself refuses outside the
--    window, over the day's share, and for an hour after mail trouble.
-- 3. A pending row whose window has passed becomes 'closed' for good. It is kept and never sent. This closes the
--    leftover December reminders. A row whose person no longer needs the message becomes 'cancelled'.
-- 4. concert_outreach_wake(): every 5 minutes, calls the sender only while someone is waiting and there is room.
-- 5. concert_outreach_summary(): sent, waiting and not sent for each message, for concert managers.
-- Applying this sends nothing. Undo: scripts/rollback/mass-email-finishes.sql.
begin;

create table app_private.mail_limits (
  only_row boolean primary key default true check (only_row),
  daily integer not null check (daily > 0),
  daily_reserved integer not null check (daily_reserved >= 0 and daily_reserved < daily),
  monthly integer not null check (monthly > 0),
  monthly_reserved integer not null check (monthly_reserved >= 0 and monthly_reserved < monthly)
);
comment on table app_private.mail_limits is 'The mail plan (Resend free: 100 a UTC day, 3,000 a month) and the part mass email must leave for sign-in links and tickets. Change this row when the plan changes.';
insert into app_private.mail_limits(daily, daily_reserved, monthly, monthly_reserved) values (100, 20, 3000, 300);

create table app_private.mail_days (
  day date primary key,
  sent integer not null default 0 check (sent >= 0),
  bulk_stopped boolean not null default false
);
comment on table app_private.mail_days is 'Emails per UTC day, a count only. bulk_stopped: the provider said the day''s quota is used up.';
alter table app_private.mail_limits enable row level security;
alter table app_private.mail_days enable row level security;
revoke all on app_private.mail_limits, app_private.mail_days from public, anon, authenticated, service_role;

-- What the records show for earlier days, so this month's total starts close to the truth. Sign-in emails were not counted.
insert into app_private.mail_days(day, sent)
select (updated_at at time zone 'utc')::date, count(*) from (
  select updated_at from app_private.concert_mail where status = 'sent'
  union all select updated_at from app_private.concert_outreach where status = 'sent') m
group by 1;

-- The one clock for everything below, so tests can set the time.
create function app_private.concert_outreach_now() returns timestamptz
language sql stable set search_path = '' as $$ select now() $$;

-- Counts one email that the mail service accepted (everything except mass email, which concert_outreach_claim counts).
create function app_private.mail_sent() returns void
language sql security definer set search_path = '' as $$
  insert into app_private.mail_days as d(day, sent) values ((app_private.concert_outreach_now() at time zone 'utc')::date, 1)
  on conflict (day) do update set sent = d.sent + 1
$$;
create function public.lvz_mail_sent() returns void
language sql security invoker set search_path = '' as $$ select app_private.mail_sent() $$;

-- How many more mass emails may go out now.
create function app_private.mail_bulk_room() returns integer
language sql stable security definer set search_path = '' as $$
  with t as (select (app_private.concert_outreach_now() at time zone 'utc')::date as today)
  select case when coalesce((select d.bulk_stopped from app_private.mail_days d where d.day = t.today), false) then 0
    else greatest(0, least(
      l.daily - l.daily_reserved - coalesce((select d.sent from app_private.mail_days d where d.day = t.today), 0),
      l.monthly - l.monthly_reserved - coalesce((select sum(d.sent) from app_private.mail_days d
        where d.day >= date_trunc('month', t.today)::date and d.day <= t.today), 0)))::integer end
  from app_private.mail_limits l, t
$$;

alter table app_private.concert_outreach drop constraint concert_outreach_status_check;
alter table app_private.concert_outreach add constraint concert_outreach_status_check
  check (status in ('pending','sending','sent','failed','closed','cancelled'));

-- Who gets a message, one row per inbox. The same rules as before, moved out of concert_outreach_queue().
create function app_private.concert_outreach_people(p_event_id uuid, p_kind text)
returns table (recipient text, payload jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_kind = 'reminder' then
    return query select lower(btrim(t.email)), jsonb_build_object(
      'name', (array_agg(t.guest_name order by t.created_at, t.id))[1],
      'tickets', jsonb_agg(jsonb_build_object('id', t.id, 'name', t.guest_name) order by t.created_at, t.id))
    from app_private.concert_tickets t
    where t.event_id = p_event_id and t.status = 'active' and t.email ~ '.+@.+'
    group by lower(btrim(t.email));
  elsif p_kind in ('nudge', 'second_nudge') then
    return query select lower(btrim(i.sender_email)), jsonb_build_object(
      'name', (array_agg(i.sender_name order by i.created_at desc))[1],
      'invitations', jsonb_agg(jsonb_build_object('id', i.id, 'name', i.guest_name) order by i.created_at, i.id))
    from app_private.concert_named_invites i
    left join app_private.concert_tickets t on t.id = i.ticket_id and t.status = 'active'
    where i.event_id = p_event_id and i.withdrawn_at is null and t.id is null and i.sender_email ~ '.+@.+'
      and (p_kind = 'nudge' or not exists (
        select 1 from app_private.concert_tickets r
        where r.event_id = p_event_id and r.status = 'active'
          and (lower(regexp_replace(btrim(r.guest_name), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(i.guest_name), '\s+', ' ', 'g'))
               or (i.guest_email ~ '.+@.+' and lower(btrim(r.email)) = lower(btrim(i.guest_email))))))
    group by lower(btrim(i.sender_email));
  elsif p_kind = 'thank_you' then
    return query select lower(btrim(lead.email)), jsonb_build_object(
      'name', (array_agg(lead.guest_name order by lead.created_at, lead.id))[1],
      'ticket', (array_agg(lead.id order by lead.created_at, lead.id))[1])
    from app_private.concert_tickets lead
    where lead.event_id = p_event_id and lead.status = 'active' and lead.email ~ '.+@.+'
      and exists (select 1 from app_private.concert_tickets t
                  where t.event_id = p_event_id and t.status = 'active' and t.checked_in_at is not null
                    and (t.id = lead.id or t.registration_id = lead.id))
    group by lower(btrim(lead.email));
  else
    raise exception 'Unknown outreach kind' using errcode = '22023';
  end if;
end $$;

-- When a message may go out. The first inviter message, the second one (its own day only, Anthony 2026-12-03) and the
-- reminder's usual day are unchanged. The reminder starts earlier, by up to six days, when the list needs more days at
-- three quarters of the daily share. The thank-you has a week.
create function app_private.concert_outreach_window(p_event_id uuid, p_kind text, out opens timestamptz, out closes timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare e app_private.concert_events; first_day date; last_moment timestamp; people integer; share numeric;
begin
  select * into e from app_private.concert_events where id = p_event_id;
  if not found then return; end if;
  if p_kind = 'nudge' then first_day := e.event_date - 4; last_moment := (e.event_date - 3) + time '20:00';
  elsif p_kind = 'second_nudge' then first_day := e.event_date - 2; last_moment := (e.event_date - 2) + time '20:00';
  elsif p_kind = 'reminder' then
    select count(*) into people from app_private.concert_outreach_people(p_event_id, 'reminder');
    select (daily - daily_reserved) * 0.75 into share from app_private.mail_limits;
    first_day := e.event_date - least(6, greatest(1, ceil(people / share)::integer - 1));
    last_moment := e.event_date + least(e.start_time, time '20:00');
  elsif p_kind = 'thank_you' then first_day := e.event_date + 1; last_moment := (e.event_date + 7) + time '20:00';
  else raise exception 'Unknown outreach kind' using errcode = '22023';
  end if;
  opens := (first_day + time '09:00') at time zone 'America/Los_Angeles';
  closes := last_moment at time zone 'America/Los_Angeles';
end $$;

-- The messages that may go out right now, the one that ends soonest first.
create function app_private.concert_outreach_due(p_event_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(k.kind order by w.closes), '[]'::jsonb)
  from app_private.concert_events e
  cross join unnest(array['nudge','second_nudge','reminder','thank_you']) as k(kind)
  cross join lateral app_private.concert_outreach_window(e.id, k.kind) w
  where e.id = p_event_id and e.status = 'active'
    and app_private.concert_outreach_now() >= w.opens and app_private.concert_outreach_now() < w.closes
    and (app_private.concert_outreach_now() at time zone 'America/Los_Angeles')::time >= time '09:00'
    and (app_private.concert_outreach_now() at time zone 'America/Los_Angeles')::time < time '20:00'
$$;

-- Mail trouble in the last hour: three refusals, or a send that never got an answer. Sending rests until the hour is over.
create function app_private.concert_outreach_paused() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select count(*) >= 3 from app_private.concert_outreach
          where status = 'failed' and updated_at > app_private.concert_outreach_now() - interval '1 hour')
      or exists (select 1 from app_private.concert_outreach where status = 'sending'
          and updated_at > app_private.concert_outreach_now() - interval '1 hour'
          and updated_at < app_private.concert_outreach_now() - interval '2 minutes')
$$;

-- Adds people who became due and refreshes the ones still waiting. A row that was sent, tried or closed never changes.
-- New people join in the morning only (until 11 AM), so someone who just got their ticket is not reminded an hour later.
create or replace function app_private.concert_outreach_queue(p_event_id uuid, p_kind text) returns integer
language plpgsql security definer set search_path = '' as $$
declare inserted integer := 0;
begin
  if p_kind is null or p_kind not in ('nudge','second_nudge','reminder','thank_you') then
    raise exception 'Unknown outreach kind' using errcode = '22023';
  end if;
  if not app_private.concert_outreach_due(p_event_id) ? p_kind then return 0; end if;
  perform pg_advisory_xact_lock(hashtextextended('concert_outreach_queue', 0)); -- One list at a time.
  update app_private.concert_outreach o set status = 'cancelled', updated_at = app_private.concert_outreach_now()
  where o.event_id = p_event_id and o.kind = p_kind and o.status = 'pending' and o.attempts = 0
    and not exists (select 1 from app_private.concert_outreach_people(p_event_id, p_kind) p where p.recipient = o.recipient);
  with added as (
    insert into app_private.concert_outreach as o(event_id, kind, recipient, payload, created_at, updated_at)
    select p_event_id, p_kind, p.recipient, p.payload, app_private.concert_outreach_now(), app_private.concert_outreach_now()
    from app_private.concert_outreach_people(p_event_id, p_kind) p
    where (app_private.concert_outreach_now() at time zone 'America/Los_Angeles')::time < time '11:00'
      or exists (select 1 from app_private.concert_outreach x where x.event_id = p_event_id and x.kind = p_kind and x.recipient = p.recipient)
    on conflict (event_id, kind, recipient) do update set payload = excluded.payload, status = 'pending'
      where o.attempts = 0 and (o.status = 'cancelled' or (o.status = 'pending' and o.payload is distinct from excluded.payload))
    returning (xmax = 0) as new_row)
  select count(*) filter (where new_row) into inserted from added;
  return inserted;
end $$;

-- Claims rows for sending. Every claim counts against the day's share before the email goes out, one run at a time.
create or replace function app_private.concert_outreach_claim(p_event_id uuid, p_kind text, p_limit integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := app_private.concert_outreach_now(); v_day date := (v_now at time zone 'utc')::date; v_rows jsonb; v_count integer;
begin
  if not app_private.concert_outreach_due(p_event_id) ? p_kind then return '[]'::jsonb; end if;
  insert into app_private.mail_days(day) values (v_day) on conflict (day) do nothing;
  perform 1 from app_private.mail_days where day = v_day for update;
  if app_private.concert_outreach_paused() then return '[]'::jsonb; end if;
  with picked as (
    select o.id from app_private.concert_outreach o
    where o.event_id = p_event_id and o.kind = p_kind and o.attempts < 3
      and (o.status = 'pending' or (o.status = 'failed' and o.safe_retry and o.updated_at < v_now - interval '1 hour'))
    order by o.created_at, o.id
    limit least(greatest(p_limit, 1), 50, coalesce(app_private.mail_bulk_room(), 0))
    for update skip locked
  ), claimed as (
    update app_private.concert_outreach o set status = 'sending', attempts = o.attempts + 1, safe_retry = false, updated_at = v_now
    from picked where o.id = picked.id
    returning o.id, o.recipient, o.payload, o.attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', recipient, 'payload', payload, 'attempt', attempts)), '[]'::jsonb), count(*)
  into v_rows, v_count from claimed;
  update app_private.mail_days set sent = sent + v_count where day = v_day and v_count > 0;
  return v_rows;
end $$;

-- 'quota': the provider refused because the plan is used up. The person goes back in line, the try does not count, and
-- mass email rests until the next UTC day.
create or replace function app_private.concert_outreach_resolve(p_id uuid, p_attempt integer, p_outcome text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := app_private.concert_outreach_now();
begin
  if p_outcome is null or p_outcome not in ('accepted','transient_rejection','terminal_failure','quota') then
    raise exception 'Unknown outreach outcome' using errcode = '22023';
  end if;
  update app_private.concert_outreach
  set status = case p_outcome when 'accepted' then 'sent' when 'quota' then 'pending' else 'failed' end,
      attempts = attempts - (p_outcome = 'quota')::integer,
      safe_retry = p_outcome = 'transient_rejection', updated_at = v_now
  where id = p_id and attempts = p_attempt and status = 'sending';
  if not found then return false; end if;
  if p_outcome = 'quota' then
    insert into app_private.mail_days(day, bulk_stopped) values ((v_now at time zone 'utc')::date, true)
    on conflict (day) do update set bulk_stopped = true;
  end if;
  return true;
end $$;

create or replace function app_private.concert_outreach_waiting(p_event_id uuid, p_kind text) returns integer
language sql security definer set search_path = '' as $$
  select count(*)::integer from app_private.concert_outreach
  where event_id = p_event_id and kind = p_kind and status in ('pending','sending','failed')
$$;

-- Ends, for good, what can no longer be sent: a day after the window, or when its concert is closed. Records stay.
create function app_private.concert_outreach_close() returns integer
language plpgsql security definer set search_path = '' as $$
declare closed integer;
begin
  -- The window is worked out once for each message, not for each person.
  with lists as materialized (select distinct event_id, kind from app_private.concert_outreach where status = 'pending'),
  over as materialized (
    select l.event_id, l.kind from lists l join app_private.concert_events e on e.id = l.event_id
    cross join lateral app_private.concert_outreach_window(l.event_id, l.kind) w
    where e.status <> 'active' or w.closes + interval '1 day' < app_private.concert_outreach_now())
  update app_private.concert_outreach o set status = 'closed', updated_at = app_private.concert_outreach_now()
  from over where o.status = 'pending' and o.event_id = over.event_id and o.kind = over.kind;
  get diagnostics closed = row_count;
  return closed;
end $$;

-- Whether the sender should run now: someone is waiting and may be sent to, or it is 9 or 10 AM, when new people
-- join, in case the daily run was missed.
create function app_private.concert_outreach_needs_run() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_now timestamptz := app_private.concert_outreach_now(); v_event uuid; v_kinds jsonb;
begin
  if not app_private.concert_module_open() then return false; end if;
  select id into v_event from app_private.concert_events where status = 'active' and public_rsvp;
  if v_event is null then return false; end if;
  v_kinds := app_private.concert_outreach_due(v_event);
  if v_kinds = '[]'::jsonb or coalesce(app_private.mail_bulk_room(), 0) = 0 or app_private.concert_outreach_paused() then return false; end if;
  return (extract(minute from v_now) < 5 and (v_now at time zone 'America/Los_Angeles')::time < time '11:00')
    or exists (select 1 from app_private.concert_outreach o
      where o.event_id = v_event and v_kinds ? o.kind and o.attempts < 3
        and (o.status = 'pending' or (o.status = 'failed' and o.safe_retry and o.updated_at < v_now - interval '1 hour')));
end $$;

-- Counts for concert managers. "unsent" is final: the time passed or the mail service refused. "unconfirmed": the mail
-- service never answered, so it may or may not have arrived, and it is not sent again.
create function app_private.concert_outreach_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := app_private.current_member_id();
begin
  if auth.uid() is null or actor is null or not coalesce(app_private.module_manager(actor, app_private.concert_module_id()), false) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return coalesce((
    with lists as materialized (
      select distinct o.event_id, o.kind from app_private.concert_outreach o
      join app_private.concert_events e on e.id = o.event_id and e.status = 'active'),
    times as materialized (
      select l.event_id, l.kind, w.closes from lists l cross join lateral app_private.concert_outreach_window(l.event_id, l.kind) w)
    select jsonb_agg(jsonb_build_object('kind', s.kind, 'sent', s.sent, 'waiting', s.waiting,
      'unconfirmed', s.unconfirmed, 'unsent', s.total - s.sent - s.waiting - s.unconfirmed)
      order by array_position(array['nudge','second_nudge','reminder','thank_you'], s.kind))
    from (
      select o.kind, count(*) as total, count(*) filter (where o.status = 'sent') as sent,
        count(*) filter (where o.status = 'sending') as unconfirmed,
        count(*) filter (where app_private.concert_outreach_now() < w.closes and (o.status = 'pending'
          or (o.status = 'failed' and o.safe_retry and o.attempts < 3))) as waiting
      from app_private.concert_outreach o
      join times w on w.event_id = o.event_id and w.kind = o.kind
      where o.status <> 'cancelled'
      group by o.kind) s), '[]'::jsonb);
end $$;

create function public.concert_outreach_due(p_event_id uuid) returns jsonb
language sql security invoker set search_path = '' as $$ select app_private.concert_outreach_due(p_event_id) $$;
create function public.concert_outreach_close() returns integer
language sql security invoker set search_path = '' as $$ select app_private.concert_outreach_close() $$;
create function public.concert_outreach_summary() returns jsonb
language sql stable security invoker set search_path = '' as $$ select app_private.concert_outreach_summary() $$;

do $$
declare fn text;
begin
  foreach fn in array array[
    'app_private.concert_outreach_now()', 'app_private.mail_bulk_room()', 'app_private.concert_outreach_people(uuid,text)',
    'app_private.concert_outreach_window(uuid,text)', 'app_private.concert_outreach_paused()', 'app_private.concert_outreach_needs_run()',
    'app_private.mail_sent()', 'public.lvz_mail_sent()', 'app_private.concert_outreach_due(uuid)', 'public.concert_outreach_due(uuid)',
    'app_private.concert_outreach_close()', 'public.concert_outreach_close()',
    'app_private.concert_outreach_summary()', 'public.concert_outreach_summary()'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', fn);
  end loop;
end $$;
grant execute on function app_private.mail_sent(), public.lvz_mail_sent(), app_private.concert_outreach_due(uuid),
  public.concert_outreach_due(uuid), app_private.concert_outreach_close(), public.concert_outreach_close() to service_role;
grant execute on function app_private.concert_outreach_summary(), public.concert_outreach_summary() to authenticated;

-- The leftover reminders of the December 6 concert end here. They are kept as 'closed' and can never be claimed.
select app_private.concert_outreach_close();

-- The database wakes the sender, with the phone sender's Vault secrets (the same CRON_SECRET). Without them, or without
-- pg_cron and pg_net (the PGlite test database), nothing is set up and the daily run still works.
do $outer$
begin
  if (select count(*) from pg_available_extensions where name in ('pg_cron','pg_net')) < 2 then
    raise notice 'pg_cron or pg_net is not available; the concert email schedule was not set up';
    return;
  end if;
  execute $f$
    create function app_private.concert_outreach_wake() returns void language plpgsql security definer set search_path = '' as $b$
    declare target text; secret text;
    begin
      if not app_private.concert_outreach_needs_run() then return; end if;
      select decrypted_secret into target from vault.decrypted_secrets where name = 'lvz_push_dispatch_url';
      select decrypted_secret into secret from vault.decrypted_secrets where name = 'lvz_push_dispatch_secret';
      if target is null or secret is null or target !~ '^https://[^/]+/api/' then return; end if;
      perform net.http_get(url := regexp_replace(target, '^(https://[^/]+)/.*$', '\1/api/concert/outreach'),
        headers := jsonb_build_object('Authorization', 'Bearer ' || secret), timeout_milliseconds := 60000);
    end $b$
  $f$;
  execute 'revoke all on function app_private.concert_outreach_wake() from public, anon, authenticated, service_role';
  perform cron.schedule('lvz-concert-outreach', '*/5 * * * *', 'select app_private.concert_outreach_wake()');
end $outer$;

notify pgrst, 'reload schema';
commit;
