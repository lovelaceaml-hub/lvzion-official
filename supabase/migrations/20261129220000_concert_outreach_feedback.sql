begin;

-- Scheduled concert outreach (reminder, inviter nudge, thank-you) and the
-- post-concert experience survey. One row per inbox per kind keeps every
-- message idempotent; the payload is captured when the message is queued.
create table app_private.concert_outreach (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references app_private.concert_events,
  kind text not null check (kind in ('reminder','nudge','thank_you')),
  recipient text not null check (recipient = lower(btrim(recipient)) and recipient like '%_@_%'),
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed')),
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, kind, recipient)
);

create table app_private.concert_feedback (
  ticket_id uuid primary key references app_private.concert_tickets,
  event_id uuid not null references app_private.concert_events,
  rating smallint not null check (rating between 1 and 5),
  highlight text check (highlight in ('Messages','Music','Performances','Welcome and atmosphere')),
  comment text check (char_length(comment) <= 1000),
  future_updates boolean not null,
  email text check (email is null or email like '%_@_%'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table app_private.concert_outreach enable row level security;
alter table app_private.concert_feedback enable row level security;

-- A party lead is a ticket that carries the receipt email. Guests are parties
-- with no member link and no member intake.
create function app_private.concert_outreach_queue(p_event_id uuid, p_kind text) returns integer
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
  elsif p_kind = 'nudge' then
    insert into app_private.concert_outreach(event_id, kind, recipient, payload)
    select p_event_id, 'nudge', lower(btrim(i.sender_email)), jsonb_build_object(
      'name', (array_agg(i.sender_name order by i.created_at desc))[1],
      'invitations', jsonb_agg(jsonb_build_object('id', i.id, 'name', i.guest_name) order by i.created_at, i.id))
    from app_private.concert_named_invites i
    left join app_private.concert_tickets t on t.id = i.ticket_id and t.status = 'active'
    where i.event_id = p_event_id and i.withdrawn_at is null and t.id is null and i.sender_email ~ '.+@.+'
    group by lower(btrim(i.sender_email))
    on conflict (event_id, kind, recipient) do nothing;
  elsif p_kind = 'thank_you' then
    insert into app_private.concert_outreach(event_id, kind, recipient, payload)
    select p_event_id, 'thank_you', lower(btrim(lead.email)), jsonb_build_object(
      'name', (array_agg(lead.guest_name order by lead.created_at, lead.id))[1],
      'ticket', (array_agg(lead.id order by lead.created_at, lead.id))[1])
    from app_private.concert_tickets lead
    left join app_private.concert_registration_intake intake on intake.ticket_id = lead.id
    where lead.event_id = p_event_id and lead.status = 'active' and lead.email ~ '.+@.+'
      and lead.member_id is null and intake.ticket_id is null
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

-- Claim a batch for delivery. Failed rows are retried up to three attempts;
-- rows stuck in sending for ten minutes are treated as failed attempts.
create function app_private.concert_outreach_claim(p_event_id uuid, p_kind text, p_limit integer) returns jsonb
language sql security definer set search_path = '' as $$
  with picked as (
    select o.id from app_private.concert_outreach o
    where o.event_id = p_event_id and o.kind = p_kind and o.attempts < 3
      and (o.status in ('pending','failed') or (o.status = 'sending' and o.updated_at < now() - interval '10 minutes'))
    order by o.created_at, o.id
    limit least(greatest(p_limit, 1), 50)
    for update skip locked
  ), claimed as (
    update app_private.concert_outreach o set status = 'sending', attempts = o.attempts + 1, updated_at = now()
    from picked where o.id = picked.id
    returning o.id, o.recipient, o.payload, o.attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', recipient, 'payload', payload, 'attempt', attempts)), '[]'::jsonb)
  from claimed
$$;

create function app_private.concert_outreach_finish(p_id uuid, p_attempt integer, p_sent boolean) returns void
language sql security definer set search_path = '' as $$
  update app_private.concert_outreach set status = case when p_sent then 'sent' else 'failed' end, updated_at = now()
  where id = p_id and attempts = p_attempt and status = 'sending'
$$;

create function app_private.concert_feedback_view(p_ticket_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', t.guest_name, 'eventId', t.event_id,
    'event', jsonb_build_object('id', e.id, 'title', e.title, 'date', e.event_date, 'startTime', e.start_time,
                                'doorsTime', e.doors_time, 'venue', e.venue),
    'response', (select jsonb_build_object('rating', f.rating, 'highlight', f.highlight, 'comment', f.comment,
                                           'futureUpdates', f.future_updates)
                 from app_private.concert_feedback f where f.ticket_id = t.id))
  from app_private.concert_tickets t join app_private.concert_events e on e.id = t.event_id
  where t.id = p_ticket_id and t.status = 'active'
$$;

create function app_private.concert_feedback_save(p jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_ticket app_private.concert_tickets;
  v_comment text := nullif(btrim(coalesce(p->>'comment', '')), '');
begin
  select * into v_ticket from app_private.concert_tickets where id = (p->>'ticketId')::uuid and status = 'active';
  if not found then return false; end if;
  insert into app_private.concert_feedback as f(ticket_id, event_id, rating, highlight, comment, future_updates, email)
  values (v_ticket.id, v_ticket.event_id, (p->>'rating')::smallint, nullif(p->>'highlight', ''), v_comment,
          (p->>'futureUpdates')::boolean,
          case when (p->>'futureUpdates')::boolean then lower(btrim(v_ticket.email)) end)
  on conflict (ticket_id) do update set rating = excluded.rating, highlight = excluded.highlight,
    comment = excluded.comment, future_updates = excluded.future_updates, email = excluded.email, updated_at = now();
  return true;
end $$;

-- Sheet workbook gains the survey responses. Emails appear only for people
-- who asked to hear about future events.
create or replace function app_private.concert_sheet_feedback(p_event_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'name', t.guest_name,
    'rating', f.rating::text,
    'highlight', coalesce(f.highlight, ''),
    'comment', coalesce(f.comment, ''),
    'future_updates', case when f.future_updates then 'Yes' else 'No' end,
    'email', coalesce(f.email, ''),
    'submitted', to_char(f.updated_at at time zone 'America/Los_Angeles', 'YYYY-MM-DD HH24:MI:SS')
  ) order by f.updated_at desc), '[]'::jsonb)
  from app_private.concert_feedback f join app_private.concert_tickets t on t.id = f.ticket_id
  where f.event_id = p_event_id
$$;

create function public.concert_outreach_queue(p_event_id uuid, p_kind text) returns integer
language sql security invoker set search_path = '' as $$ select app_private.concert_outreach_queue(p_event_id, p_kind) $$;
create function public.concert_outreach_claim(p_event_id uuid, p_kind text, p_limit integer) returns jsonb
language sql security invoker set search_path = '' as $$ select app_private.concert_outreach_claim(p_event_id, p_kind, p_limit) $$;
create function public.concert_outreach_finish(p_id uuid, p_attempt integer, p_sent boolean) returns void
language sql security invoker set search_path = '' as $$ select app_private.concert_outreach_finish(p_id, p_attempt, p_sent) $$;
create function public.concert_feedback_view(p_ticket_id uuid) returns jsonb
language sql security invoker set search_path = '' as $$ select app_private.concert_feedback_view(p_ticket_id) $$;
create function public.concert_feedback_save(p jsonb) returns boolean
language sql security invoker set search_path = '' as $$ select app_private.concert_feedback_save(p) $$;
create function public.concert_sheet_feedback(p_event_id uuid) returns jsonb
language sql security invoker set search_path = '' as $$ select app_private.concert_sheet_feedback(p_event_id) $$;

do $$
declare fn text;
begin
  foreach fn in array array[
    'app_private.concert_outreach_queue(uuid,text)', 'public.concert_outreach_queue(uuid,text)',
    'app_private.concert_outreach_claim(uuid,text,integer)', 'public.concert_outreach_claim(uuid,text,integer)',
    'app_private.concert_outreach_finish(uuid,integer,boolean)', 'public.concert_outreach_finish(uuid,integer,boolean)',
    'app_private.concert_feedback_view(uuid)', 'public.concert_feedback_view(uuid)',
    'app_private.concert_feedback_save(jsonb)', 'public.concert_feedback_save(jsonb)',
    'app_private.concert_sheet_feedback(uuid)', 'public.concert_sheet_feedback(uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
