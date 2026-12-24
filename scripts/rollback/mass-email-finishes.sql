-- Undo for supabase/migrations/20261225090000_mass_email_finishes.sql. Redeploy the earlier app build first.
-- Puts back the once-a-day sender's functions. It keeps every record: rows marked 'closed' or 'cancelled' stay that way,
-- and the earlier functions never claim them, so the old concert reminders still cannot go out.
begin;
do $outer$
begin
  if exists (select 1 from pg_catalog.pg_namespace where nspname = 'cron') then
    execute $c$ select cron.unschedule(jobid) from cron.job where jobname = 'lvz-concert-outreach' $c$;
  end if;
end $outer$;
drop function if exists app_private.concert_outreach_wake();
drop function public.concert_outreach_summary(), public.concert_outreach_close(), public.concert_outreach_due(uuid), public.lvz_mail_sent();
drop function app_private.concert_outreach_summary(), app_private.concert_outreach_close(), app_private.concert_outreach_needs_run();

create or replace function app_private.concert_outreach_queue(p_event_id uuid, p_kind text) returns integer
language plpgsql security definer set search_path = '' as $$
declare inserted integer := 0;
begin
  if p_kind = 'reminder' then
    insert into app_private.concert_outreach(event_id, kind, recipient, payload)
    select p_event_id, 'reminder', lower(btrim(t.email)), jsonb_build_object(
      'name', (array_agg(t.guest_name order by t.created_at, t.id))[1],
      'tickets', jsonb_agg(jsonb_build_object('id', t.id, 'name', t.guest_name) order by t.created_at, t.id))
    from app_private.concert_tickets t
    where t.event_id = p_event_id and t.status = 'active' and t.email ~ '.+@.+'
    group by lower(btrim(t.email))
    on conflict (event_id, kind, recipient) do nothing;
  elsif p_kind in ('nudge', 'second_nudge') then
    insert into app_private.concert_outreach(event_id, kind, recipient, payload)
    select p_event_id, p_kind, lower(btrim(i.sender_email)), jsonb_build_object(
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
    group by lower(btrim(i.sender_email))
    on conflict (event_id, kind, recipient) do nothing;
  elsif p_kind = 'thank_you' then
    insert into app_private.concert_outreach(event_id, kind, recipient, payload)
    select p_event_id, 'thank_you', lower(btrim(lead.email)), jsonb_build_object(
      'name', (array_agg(lead.guest_name order by lead.created_at, lead.id))[1],
      'ticket', (array_agg(lead.id order by lead.created_at, lead.id))[1])
    from app_private.concert_tickets lead
    where lead.event_id = p_event_id and lead.status = 'active' and lead.email ~ '.+@.+'
      and exists (select 1 from app_private.concert_tickets t
                  where t.event_id = p_event_id and t.status = 'active' and t.checked_in_at is not null
                    and (t.id = lead.id or t.registration_id = lead.id))
    group by lower(btrim(lead.email))
    on conflict (event_id, kind, recipient) do nothing;
  else
    raise exception 'Unknown outreach kind' using errcode = '22023';
  end if;
  get diagnostics inserted = row_count;
  return inserted;
end $$;

create or replace function app_private.concert_outreach_claim(p_event_id uuid, p_kind text, p_limit integer) returns jsonb
language sql security definer set search_path = '' as $$
  with picked as (
    select o.id from app_private.concert_outreach o
    where o.event_id = p_event_id and o.kind = p_kind and o.attempts < 3
      and (o.status = 'pending'
           or (o.status = 'failed' and o.safe_retry and o.updated_at < now() - interval '1 hour'))
    order by o.created_at, o.id
    limit least(greatest(p_limit, 1), 50)
    for update skip locked
  ), claimed as (
    update app_private.concert_outreach o set status = 'sending', attempts = o.attempts + 1, safe_retry = false, updated_at = now()
    from picked where o.id = picked.id
    returning o.id, o.recipient, o.payload, o.attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', recipient, 'payload', payload, 'attempt', attempts)), '[]'::jsonb)
  from claimed
$$;

create or replace function app_private.concert_outreach_resolve(p_id uuid, p_attempt integer, p_outcome text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_outcome is null or p_outcome not in ('accepted','transient_rejection','terminal_failure') then
    raise exception 'Unknown outreach outcome' using errcode = '22023';
  end if;
  update app_private.concert_outreach
  set status = case when p_outcome = 'accepted' then 'sent' else 'failed' end,
      safe_retry = p_outcome = 'transient_rejection', updated_at = now()
  where id = p_id and attempts = p_attempt and status = 'sending';
  return found;
end;
$$;

create or replace function app_private.concert_outreach_waiting(p_event_id uuid, p_kind text) returns integer
language sql security definer set search_path = '' as $$
  select count(*)::integer from app_private.concert_outreach
  where event_id = p_event_id and kind = p_kind and status in ('pending','sending','failed')
$$;

drop function app_private.concert_outreach_paused(), app_private.concert_outreach_due(uuid),
  app_private.concert_outreach_window(uuid,text), app_private.concert_outreach_people(uuid,text),
  app_private.mail_bulk_room(), app_private.mail_sent(), app_private.concert_outreach_now();
drop table app_private.mail_days, app_private.mail_limits;
notify pgrst, 'reload schema';
commit;
