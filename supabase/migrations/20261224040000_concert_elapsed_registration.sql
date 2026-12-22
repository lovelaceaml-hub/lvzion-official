begin;

-- Match the public RSVP cutoff. The entire event day remains open in Las Vegas.
create function app_private.concert_event_elapsed(p_event_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from app_private.concert_events e
    where e.id = p_event_id
      and e.event_date < (statement_timestamp() at time zone 'America/Los_Angeles')::date
  )
$$;

create function app_private.concert_reject_elapsed_registration() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if app_private.concert_event_elapsed(new.event_id) then
    raise exception 'Registration closed' using errcode = '23514';
  end if;
  return new;
end
$$;

create trigger concert_tickets_elapsed_registration
before insert on app_private.concert_tickets
for each row execute function app_private.concert_reject_elapsed_registration();

create trigger concert_named_invites_elapsed_registration
before insert on app_private.concert_named_invites
for each row execute function app_private.concert_reject_elapsed_registration();

-- Accepting a new invitation by binding a previously issued ticket is also registration.
-- A retry that merely opens an already bound ticket still works.
create trigger concert_named_invites_elapsed_acceptance
before update of ticket_id on app_private.concert_named_invites
for each row when (new.ticket_id is not null and new.ticket_id is distinct from old.ticket_id)
execute function app_private.concert_reject_elapsed_registration();

-- Keep historical delivery states and allow an in-flight send to record its outcome.
-- Skip automatic queueing, replay and claim attempts for an elapsed event.
create function app_private.concert_hold_elapsed_mail() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_event_id uuid;
begin
  if new.kind in ('tickets', 'host_party') then
    select t.event_id into v_event_id from app_private.concert_tickets t where t.id = new.reference_id;
  else
    select i.event_id into v_event_id from app_private.concert_named_invites i where i.id = new.reference_id;
  end if;
  if app_private.concert_event_elapsed(v_event_id) then return null; end if;
  return new;
end
$$;

create trigger concert_mail_hold_elapsed
before insert or update of status on app_private.concert_mail
for each row when (new.status in ('pending', 'sending'))
execute function app_private.concert_hold_elapsed_mail();

revoke all on function app_private.concert_event_elapsed(uuid),
  app_private.concert_reject_elapsed_registration(), app_private.concert_hold_elapsed_mail()
from public, anon, authenticated, service_role;

-- A skipped UPDATE from the mail trigger is an ordinary no-claim result.
create or replace function app_private.concert_delivery(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  delivery app_private.concert_mail;
  invitation app_private.concert_named_invites;
  key uuid := (p->>'id')::uuid;
  reference uuid := (p->>'reference')::uuid;
  action text := p->>'action';
  v_kind text := p->>'kind';
  email text;
begin
  if action='finish' then
    update app_private.concert_mail m set status=case when p->>'sent'='true' then 'sent' else 'failed' end,updated_at=clock_timestamp()
      where m.id=key and m.status='sending' and m.attempts=(p->>'attempt')::integer;
    return null;
  end if;
  select * into delivery from app_private.concert_mail m
    where m.reference_id=reference and m.kind=v_kind for update;
  if not found or delivery.status='sent' or
    (delivery.status='sending' and delivery.updated_at>now()-interval '2 minutes') then return null; end if;
  if delivery.kind='tickets' then
    select t.email into email from app_private.concert_tickets t where t.id=reference and
      (t.status='active' or exists(select 1 from app_private.concert_tickets child where child.registration_id=t.id and child.status='active'));
  elsif delivery.kind in ('host_receipt','host_party') then
    email:=app_private.concert_host_context(jsonb_build_object('reference',reference,'source',
      case when delivery.kind='host_party' then 'member' else 'named' end))->>'email';
  else
    select * into invitation from app_private.concert_named_invites i where i.id=reference and i.withdrawn_at is null;
    if delivery.kind='invitation' and invitation.ticket_id is null then email:=invitation.guest_email; end if;
    if delivery.kind='registered' and invitation.ticket_id is not null then email:=invitation.sender_email; end if;
  end if;
  if email is null then return null; end if;
  update app_private.concert_mail m set status='sending',attempts=m.attempts+1,updated_at=clock_timestamp()
    where m.id=delivery.id returning * into delivery;
  if not found then return null; end if;
  return jsonb_build_object('id',delivery.id,'attempt',delivery.attempts,'email',email,
    'name',invitation.guest_name,'sender',invitation.sender_name,'eventId',invitation.event_id,
    'tickets',case when delivery.kind='tickets' then app_private.concert_registration_records(reference) end);
end $$;

commit;
