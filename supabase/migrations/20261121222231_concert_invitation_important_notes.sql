begin;

alter table app_private.concert_named_invites
  add column important_notes text check (char_length(important_notes) <= 2000);

create or replace function app_private.concert_named_invitation(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  event app_private.concert_events;
  invitation app_private.concert_named_invites;
  recipient jsonb;
  batch uuid := (p->>'batch')::uuid;
  event_key uuid := (p->>'eventId')::uuid;
  invite_key uuid := (p->>'id')::uuid;
  sender text := p->>'sender';
  action text := p->>'action';
begin
  if action='view' then
    select i.* into invitation from app_private.concert_named_invites i
      join app_private.concert_events e on e.id=i.event_id and e.status='active' and e.public_rsvp
      where i.token_digest=p->>'digest' and i.withdrawn_at is null and app_private.concert_module_open();
    if not found then return null; end if;
    select * into event from app_private.concert_events e where e.id=invitation.event_id;
    return jsonb_build_object('id',invitation.id,'name',invitation.guest_name,'email',invitation.guest_email,
      'senderName',invitation.sender_name,'accepted',invitation.ticket_id is not null,
      'confirmedTicket',case when invitation.party_confirmed then invitation.ticket_id end,'available',event.rsvp_open,'event',app_private.concert_event_json(event)-'version'-'capacity'-'seatsTaken'-'publicRsvp');
  end if;

  select * into event from app_private.concert_events e where e.id=event_key and e.status='active'
    and e.public_rsvp and app_private.concert_module_open() for update;
  if not found or sender is null then raise exception 'Registration closed' using errcode='23514'; end if;
  if action='create' then
    if not exists(select 1 from app_private.concert_named_invites i where i.batch_id=batch and i.event_id=event.id and i.sender_email=sender) then
      if not event.rsvp_open or not app_private.concert_has_room(event.id,1) then
        raise exception 'Registration closed or full' using errcode='23514';
      end if;
      for recipient in select value from jsonb_array_elements(p->'recipients') loop
        insert into app_private.concert_named_invites
          (id,batch_id,event_id,token_digest,sender_email,sender_name,sender_group_leader,guest_name,guest_email,relationship,first_visit,vip,important_notes)
        values ((recipient->>'id')::uuid,batch,event.id,recipient->>'digest',sender,p->>'name',p->>'groupLeader',recipient->>'name',
          recipient->>'email',recipient->>'relationship',(recipient->>'firstVisit')::boolean,nullif(recipient->'vip','null'::jsonb),recipient->>'notes');
        if recipient->>'email' is not null then
          insert into app_private.concert_mail(kind,reference_id) values ('invitation',(recipient->>'id')::uuid);
        end if;
      end loop;
    end if;
  elsif action in ('withdraw','resend') then
    select * into invitation from app_private.concert_named_invites i
      where i.id=invite_key and i.event_id=event.id and i.sender_email=sender for update;
    if not found or invitation.ticket_id is not null or invitation.withdrawn_at is not null then
      raise exception 'Invitation is unavailable' using errcode='42501';
    end if;
    if action='withdraw' then
      update app_private.concert_named_invites set withdrawn_at=now() where id=invite_key;
    elsif event.rsvp_open and invitation.guest_email is not null then
      update app_private.concert_mail set status='pending',updated_at=now()
        where kind='invitation' and reference_id=invite_key and status in ('failed','sent');
    end if;
  elsif action<>'list' then
    raise exception 'Invalid invitation action' using errcode='22023';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.guest_name,'vip',i.vip is not null,
    'hasEmail',i.guest_email is not null,'accepted',i.ticket_id is not null,'withdrawn',i.withdrawn_at is not null,
    'delivery',m.status,'notification',notice.status) order by i.created_at desc,i.guest_name)
    from app_private.concert_named_invites i left join app_private.concert_mail m on m.kind='invitation' and m.reference_id=i.id
    left join app_private.concert_mail notice on notice.kind='registered' and notice.reference_id=i.id
    where i.event_id=event.id and i.sender_email=sender and (batch is null or i.batch_id=batch)),'[]'::jsonb);
end $$;

create or replace function app_private.concert_registration_report() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'invitationCount',(select count(*) from app_private.concert_named_invites i where i.event_id=e.id and i.withdrawn_at is null),
    'invitations',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.guest_name,'details',i.vip,
      'sender',i.sender_name,'relationship',i.relationship,'firstVisit',i.first_visit,'notes',i.important_notes,'registered',i.ticket_id is not null)
      order by (i.vip is not null) desc,i.guest_name)
      from app_private.concert_named_invites i where i.event_id=e.id and i.withdrawn_at is null),'[]'::jsonb),
    'intake',coalesce((select jsonb_agg(jsonb_build_object('id',i.ticket_id,'name',t.guest_name,'title',i.church_title,
      'location',i.zion_location,'leader',i.leader_name,'memberId',i.enrolled_member) order by t.guest_name)
      from app_private.concert_registration_intake i join app_private.concert_tickets t on t.id=i.ticket_id
      where t.event_id=e.id and t.status='active'),'[]'::jsonb))
  from app_private.concert_events e where e.status='active'
    and app_private.module_manager(app_private.current_member_id(),app_private.concert_module_id())
$$;

commit;
