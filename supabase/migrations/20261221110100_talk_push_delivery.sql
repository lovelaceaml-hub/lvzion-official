-- Recheck Talk recipients at dispatch. Talk delivery and ordinary previews both start off.
begin;

-- Talk has its own space-level settings. The shared Announcements kind is for the Announcements app.
alter table app_private.push_outbox drop constraint push_outbox_kind_check,
 add constraint push_outbox_kind_check check(kind in ('reminders','asks','changes','announcements','reviews','test','talk'));

-- Only a reviewed server-side producer may classify a source message. Ordinary text must be
-- explicitly classified for its current revision. Exposing a new message kind does not classify it.
create table app_private.talk_push_contexts (
 message_id uuid primary key references app_private.talk_messages on delete cascade,
 context text not null check(context in ('ordinary','prayer','care','student','review')),
 edited_at timestamptz
);
alter table app_private.talk_push_contexts enable row level security;
revoke all on app_private.talk_push_contexts from public,anon,authenticated,service_role;

create function app_private.talk_push_message_id(p_reference text) returns uuid
language sql immutable set search_path='' as $$
 select substring(p_reference from '^talk:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$')::uuid
$$;

create function app_private.talk_push_recipient(p_member uuid,p_message uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT app_private.gg_has_access(p_member) AND EXISTS (
  SELECT 1 FROM app_private.talk_messages m
  JOIN app_private.talk_spaces s ON s.id=m.space_id
  JOIN app_private.talk_messages root ON root.id=coalesce(m.parent_id,m.id)
   AND root.space_id=m.space_id AND root.deleted_at IS NULL
  LEFT JOIN app_private.talk_space_preferences pref ON pref.member_id=p_member AND pref.space_id=s.id
  WHERE m.id=p_message AND m.deleted_at IS NULL
   AND m.author_id IS DISTINCT FROM p_member AND app_private.talk_reads_space(p_member,s)
   AND pref.level IS DISTINCT FROM 'muted'
   AND NOT EXISTS(SELECT 1 FROM app_private.talk_thread_mutes mute
    WHERE mute.member_id=p_member AND mute.message_id=root.id)
   AND (pref.level='everything' OR app_private.talk_names(p_member,m,s)
    OR (m.parent_id IS NOT NULL AND app_private.talk_follows(p_member,root.id)))
 );
$$;

create function app_private.talk_push_quiet_at(p_member uuid,p_at timestamptz) returns boolean
language plpgsql stable set search_path='' as $$
declare quiet boolean; from_time text; until_time text; wall_clock time;
begin
 if to_regclass('app_private.talk_alert_preferences') is null then return false;end if;
 execute 'select enabled,start_time,end_time from app_private.talk_alert_preferences where member_id=$1'
  into quiet,from_time,until_time using p_member;
 if quiet is distinct from true then return false;end if;
 if not coalesce(from_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  and until_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and from_time<>until_time,false) then return true;end if;
 wall_clock:=(p_at at time zone 'America/Los_Angeles')::time;
 if from_time<until_time then
  return wall_clock>=from_time::time and wall_clock<until_time::time;
 end if;
 return wall_clock>=from_time::time or wall_clock<until_time::time;
end $$;

create function app_private.push_talk_current(o app_private.push_outbox) returns boolean
language sql stable set search_path='' as $$
 select case when o.reference like 'talk:%' then
  app_private.talk_push_recipient(o.member_id,app_private.talk_push_message_id(o.reference))
  and not app_private.talk_push_quiet_at(o.member_id,o.created_at)
  and not app_private.talk_push_quiet_at(o.member_id,now())
  else true end
$$;

create function app_private.push_delivery_current(o app_private.push_outbox) returns boolean
language sql stable set search_path='' as $$
 select app_private.push_talk_current(o) and case when o.kind='talk' then
  o.reference like 'talk:%' and o.created_at>=now()-interval '1 day' and o.attempts<5
  and app_private.has_member_account(o.member_id)
  and exists(select 1 from app_private.push_subscriptions p where p.member_id=o.member_id)
  else app_private.push_can_claim(o) end
$$;

create function app_private.talk_push_preview_allowed(p_member uuid) returns boolean
language plpgsql stable set search_path='' as $$
declare allowed boolean;
begin
 if not exists(select 1 from app_private.member_notification_settings where member_id=p_member and show_details is true) then return false;end if;
 if to_regclass('app_private.talk_alert_preferences') is null then return false;end if;
 execute 'select ordinary_text is true from app_private.talk_alert_preferences where member_id=$1'
  into allowed using p_member;
 return allowed is true;
end $$;

create function app_private.talk_push_ordinary_context(p_message uuid) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from app_private.talk_messages m
 join app_private.talk_messages root on root.id=coalesce(m.parent_id,m.id) and root.space_id=m.space_id
 join app_private.talk_spaces space on space.id=m.space_id
 where space.kind in ('group','unit','department') and m.id=p_message and m.deleted_at is null and root.deleted_at is null
  and m.kind='message' and root.kind='message'
  and exists(select 1 from app_private.talk_push_contexts x where x.message_id=m.id and x.context='ordinary'
   and x.edited_at is not distinct from m.edited_at)
  and exists(select 1 from app_private.talk_push_contexts x where x.message_id=root.id and x.context='ordinary'
   and x.edited_at is not distinct from root.edited_at)
  and not exists(select 1 from app_private.talk_cards x where x.message_id in (m.id,root.id))
  and not exists(select 1 from app_private.talk_polls x where x.message_id in (m.id,root.id))
  and not exists(select 1 from app_private.talk_forwards x where x.message_id in (m.id,root.id))
  and not exists(select 1 from app_private.talk_files x where x.message_id in (m.id,root.id)))
$$;

create function app_private.talk_push_ordinary_text(p_message uuid) returns text
language sql stable set search_path='' as $$
 select left(m.body,180) from app_private.talk_messages m
 where m.id=p_message and app_private.talk_push_ordinary_context(m.id)
$$;

-- Offline producer entry point for a reviewed caller. No trigger, route, schedule or browser grant calls it.
create function app_private.talk_queue_ordinary(p_message uuid) returns integer
language plpgsql volatile set search_path='' as $$
declare added integer;
begin
 insert into app_private.push_outbox(member_id,kind,title,body,url,reference,created_at)
 select recipient.id,'talk','Talk','You have an update in Talk.','/talk','talk:'||m.id,m.created_at
 from app_private.talk_messages m join app_private.talk_spaces s on s.id=m.space_id
 cross join lateral app_private.talk_people(s) recipient(id)
 where m.id=p_message and m.created_at between now()-interval '1 day' and now()
  and app_private.talk_push_ordinary_context(m.id)
  and app_private.has_member_account(recipient.id)
  and app_private.talk_push_recipient(recipient.id,m.id)
  and not app_private.talk_push_quiet_at(recipient.id,m.created_at)
  and not app_private.talk_push_quiet_at(recipient.id,now())
  and exists(select 1 from app_private.push_subscriptions p where p.member_id=recipient.id)
 on conflict(member_id,reference) do nothing;
 get diagnostics added=row_count;
 return added;
end $$;

-- Match the exact lease and recheck recipient eligibility and both settings immediately before submission.
create function app_private.push_talk_payload(p_id uuid,p_attempt integer) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare item app_private.push_outbox; preview text;
begin
 select * into item from app_private.push_outbox o
 where o.id=p_id and o.attempts=p_attempt and o.reference like 'talk:%'
  and o.sent_at is null and o.failed_at is null and o.claimed_until>now()
 for update;
 if not found then return null;end if;

 if item.created_at<now()-interval '1 day' or not app_private.has_member_account(item.member_id)
  or not app_private.push_talk_current(item)
  or (item.kind<>'talk' and not app_private.push_kind_on((select s from app_private.member_notification_settings s where s.member_id=item.member_id),item.kind))
 then
  update app_private.push_outbox set failed_at=now(),claimed_until=null where id=item.id;
  return null;
 end if;
 if item.kind in ('talk','announcements','changes','asks') and app_private.talk_push_preview_allowed(item.member_id) then
  preview:=app_private.talk_push_ordinary_text(app_private.talk_push_message_id(item.reference));
 end if;
 return jsonb_build_object('body',coalesce(preview,'You have an update in Talk.'),
  'subscriptions',(select coalesce(jsonb_agg(p.id),'[]'::jsonb) from app_private.push_subscriptions p
   where p.member_id=item.member_id and not p.id=any(item.delivered)));

end $$;

create function app_private.push_claim_for_delivery(p_limit integer,p_talk_enabled boolean) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare result jsonb;
begin
 p_talk_enabled:=coalesce(p_talk_enabled,false);
 if p_limit is null or p_limit<1 or p_limit>200 then raise exception 'Invalid limit' using errcode='22023';end if;
 perform app_private.push_queue_reminders();
 perform app_private.push_purge_expired();
 -- Recheck again in the claim statement so changes after cleanup are also respected.
 update app_private.push_outbox o set failed_at=now() where o.sent_at is null and o.failed_at is null
  and (o.claimed_until is null or o.claimed_until<now())
  and (p_talk_enabled or o.reference not like 'talk:%')
  and not app_private.push_delivery_current(o);
 with picked as (
  select o.id from app_private.push_outbox o
  where o.sent_at is null and o.failed_at is null and (o.claimed_until is null or o.claimed_until<now())
   and (p_talk_enabled or o.reference not like 'talk:%')
   and app_private.push_delivery_current(o)
  order by o.created_at,o.id limit p_limit for update skip locked
 ), claimed as (
  update app_private.push_outbox o set claimed_until=now()+interval '2 minutes',attempts=o.attempts+1
  from picked where o.id=picked.id returning o.*
 )
-- Show details is read now, at sending, so turning it off also covers what is already queued.
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'attempt',c.attempts,'kind',c.kind,'talk',c.reference like 'talk:%',
  'expiresAt',floor(extract(epoch from least(c.created_at+interval '1 day',case when c.kind='reminders' then
   ((now() at time zone 'America/Los_Angeles')::date+1)::timestamp at time zone 'America/Los_Angeles' end))*1000)::bigint,
  'title',case when c.reference like 'talk:%' then 'Talk' else c.title end,
  'body',case when c.reference like 'talk:%' then 'You have an update in Talk.'
   when c.detail is not null and coalesce(s.show_details,true) then c.detail else c.body end,
  'url',case when c.reference like 'talk:%' then '/talk' else c.url end,
  'subscriptions',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'endpoint',p.endpoint,'p256dh',p.p256dh,'auth',p.auth)),'[]'::jsonb)
   from app_private.push_subscriptions p where p.member_id=c.member_id and not p.id=any(c.delivered))) order by c.created_at,c.id),'[]'::jsonb)
 into result from claimed c left join app_private.member_notification_settings s on s.member_id=c.member_id;
 return result;
end $$;


-- The earlier RPC remains compatible with callers that do not have a Talk delivery gate.
create or replace function app_private.push_claim(p_limit integer default 50) returns jsonb
language sql volatile security definer set search_path='' as $$
 select app_private.push_claim_for_delivery(p_limit,false)
$$;

create function public.push_claim_for_delivery(p_limit integer,p_talk_enabled boolean) returns jsonb
language sql volatile security invoker set search_path='' as $$
 select app_private.push_claim_for_delivery(p_limit,p_talk_enabled)
$$;
create function public.push_talk_payload(p_id uuid,p_attempt integer) returns jsonb
language sql volatile security invoker set search_path='' as $$
 select app_private.push_talk_payload(p_id,p_attempt)
$$;

revoke all on function app_private.talk_push_message_id(text),app_private.talk_push_recipient(uuid,uuid),
 app_private.talk_push_quiet_at(uuid,timestamptz),app_private.push_talk_current(app_private.push_outbox),
 app_private.push_delivery_current(app_private.push_outbox),app_private.talk_push_preview_allowed(uuid),
 app_private.talk_push_ordinary_context(uuid),app_private.talk_queue_ordinary(uuid),
 app_private.talk_push_ordinary_text(uuid),app_private.push_talk_payload(uuid,integer),
 app_private.push_claim_for_delivery(integer,boolean),public.push_talk_payload(uuid,integer),
 public.push_claim_for_delivery(integer,boolean) from public,anon,authenticated,service_role;

grant execute on function app_private.push_talk_payload(uuid,integer),app_private.push_claim_for_delivery(integer,boolean),
 public.push_talk_payload(uuid,integer),public.push_claim_for_delivery(integer,boolean) to service_role;

commit;
