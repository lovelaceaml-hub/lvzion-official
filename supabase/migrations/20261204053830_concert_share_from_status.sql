begin;

create or replace function app_private.concert_sender_status(p jsonb) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg((jsonb_build_object('name',name,'status',status,'partySize',party) ||
    case when invitation_id is null then '{}'::jsonb else jsonb_build_object('invitationId',invitation_id) end) order by created_at desc,name),'[]'::jsonb)
  from (
    select i.guest_name name, i.created_at,jsonb_array_length(app_private.concert_registration_records(t.id)) party,case when i.withdrawn_at is not null then 'Withdrawn'
      when t.status='active' then 'Confirmed' when t.id is not null then 'Cancelled'
      when m.status='sent' then 'Invitation emailed' when m.status='failed' then 'Email delivery failed'
      when i.guest_email is null then 'Invitation link created' else 'Email pending' end status,
      case when i.withdrawn_at is null and i.ticket_id is null then i.id end invitation_id
    from app_private.concert_named_invites i left join app_private.concert_tickets t on t.id=i.ticket_id
    left join app_private.concert_mail m on m.kind='invitation' and m.reference_id=i.id
    where i.event_id=(p->>'eventId')::uuid and i.sender_email=p->>'email'
    union all
    select t.guest_name,t.created_at,jsonb_array_length(app_private.concert_registration_records(t.id)),case when t.status='active' then 'Confirmed' else 'Cancelled' end, null::uuid
    from app_private.concert_tickets t join app_private.account_links l on l.member_id=t.invited_by and l.enabled
    join auth.users u on u.id=l.auth_user_id and lower(u.email)=p->>'email' and u.email_confirmed_at is not null
    where t.event_id=(p->>'eventId')::uuid and t.member_id is null
  ) invitations
$$;

commit;
