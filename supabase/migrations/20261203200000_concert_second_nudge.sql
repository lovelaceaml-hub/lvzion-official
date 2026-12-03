begin;

-- Anthony, 2026-12-03: a second inviter nudge on Friday, two days before the concert,
-- for members whose personal-invitation guests still have not registered.
-- It differs from the first nudge in one way: a guest who already registered through the
-- shared link under the same name (or with the invitation's email) counts as registered,
-- so their inviter is not nudged about them. Same signature, so existing grants stay.
alter table app_private.concert_outreach drop constraint concert_outreach_kind_check;
alter table app_private.concert_outreach add constraint concert_outreach_kind_check
  check (kind in ('reminder','nudge','second_nudge','thank_you'));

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

commit;
