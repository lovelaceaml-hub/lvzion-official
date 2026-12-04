begin;

-- Registration, invitation and check-in projection for the organizer's sheet.
-- Returns one JSON value so PostgREST's row cap cannot truncate a workbook.
create function app_private.concert_sheet_workbook(p_event_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with pt as (select 'America/Los_Angeles'::text zone, 'YYYY-MM-DD HH24:MI:SS'::text fmt)
  select jsonb_build_object(
    'attendees', coalesce((
      select jsonb_agg(jsonb_build_object(
        'attendee', t.guest_name,
        'type', case when lead.member_id is not null or intake.ticket_id is not null then 'Member' else 'Guest' end,
        'party', coalesce(t.party_position, 1)::text || ' of ' || greatest(coalesce(lead.party_size, 1), coalesce(t.party_position, 1))::text,
        'invited_by', coalesce(lead.guest_inviter_name, invite.sender_name, inviter.display_name, ''),
        'group_leader', coalesce(intake.leader_name, ''),
        'invitation', case when invite.id is not null then 'Personal invitation' else 'Shared invitation' end,
        'registered', to_char(t.created_at at time zone pt.zone, pt.fmt),
        'attendance', case when t.checked_in_at is null then 'Registered' else 'Checked in' end,
        'checked_in', coalesce(to_char(t.checked_in_at at time zone pt.zone, pt.fmt), '')
      ) order by lead.created_at, lead.id, coalesce(t.party_position, 1), t.id)
      from app_private.concert_tickets t
      cross join pt
      join app_private.concert_tickets lead on lead.id = coalesce(t.registration_id, t.id) and lead.event_id = t.event_id
      left join app_private.concert_registration_intake intake on intake.ticket_id = lead.id
      left join app_private.concert_named_invites invite on invite.ticket_id = lead.id
      left join public.members inviter on inviter.id = lead.invited_by
      where t.event_id = e.id and t.status = 'active'
    ), '[]'::jsonb),
    'invitations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'guest', i.guest_name,
        'invited_by', i.sender_name,
        'relationship', i.relationship,
        'first_visit', case when i.first_visit then 'Yes' else 'No' end,
        'vip', coalesce(nullif(concat_ws(' · ', i.vip->>'title', i.vip->>'organization', i.vip->>'category'), ''), ''),
        'created', to_char(i.created_at at time zone pt.zone, pt.fmt),
        'delivery', case
          when i.guest_email is null then 'Personal link'
          when mail.status = 'sent' then 'Emailed'
          when mail.status = 'failed' then 'Email failed'
          else 'Sending' end,
        'registration', case
          when i.withdrawn_at is not null then 'Withdrawn'
          when ticket.status = 'active' then 'Registered'
          else 'Not registered' end,
        'attendance', case when ticket.status = 'active' and ticket.checked_in_at is not null then 'Checked in' else '' end,
        'checked_in', case when ticket.status = 'active' then coalesce(to_char(ticket.checked_in_at at time zone pt.zone, pt.fmt), '') else '' end
      ) order by i.created_at, i.id)
      from app_private.concert_named_invites i
      cross join pt
      left join app_private.concert_tickets ticket on ticket.id = i.ticket_id
      left join lateral (
        select m.status from app_private.concert_mail m
        where m.kind = 'invitation' and m.reference_id = i.id order by m.updated_at desc limit 1
      ) mail on true
      where i.event_id = e.id
    ), '[]'::jsonb)
  )
  from app_private.concert_events e where e.id = p_event_id
$$;

create function public.concert_sheet_workbook(p_event_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select app_private.concert_sheet_workbook(p_event_id)
$$;

revoke all on function public.concert_sheet_workbook(uuid), app_private.concert_sheet_workbook(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.concert_sheet_workbook(uuid), app_private.concert_sheet_workbook(uuid)
  to service_role;

notify pgrst, 'reload schema';
commit;
