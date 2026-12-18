-- Recheck queued phone notifications against their current audience before delivery.
begin;

create or replace function app_private.push_reminder_current(p_member uuid,p_reference text,p_now timestamptz default now()) returns boolean language plpgsql stable security definer set search_path='' as $$
declare parts text[]:=string_to_array(p_reference,':'); ok boolean;
 uuid_pattern constant text:='^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
begin
 if parts[1] is distinct from 'reminder' then return false;end if;
 if parts[2]='prayer' then
  if to_regclass('mpg_private.occurrences') is null or not coalesce(parts[3] ~ uuid_pattern and parts[4] ~ '^[0-9]{1,12}$',false) then return false;end if;
  if not app_private.push_reminder_on_time(parts[4]::bigint,p_now) then return false;end if;
  execute 'select exists(select 1 from mpg_private.occurrences o join mpg_private.series r on r.id=o.series_id and r.enabled
    where o.id=$1::uuid and o.host_id=$2 and o.kind=''gathering'' and extract(epoch from o.starts_at)::bigint=$3::bigint
    and app_private.module_allowed($2,r.module_id))'
   into ok using parts[3],p_member,parts[4];
  return ok;
 end if;
 if not coalesce(parts[2] ~ uuid_pattern and parts[3] ~ '^[0-9]{1,12}$',false) then return false;end if;
 if not app_private.push_reminder_on_time(parts[3]::bigint,p_now) then return false;end if;
 return exists(select 1 from app_private.module_activities a where a.id=parts[2]::uuid and a.recipient_member_id=p_member
  and app_private.module_allowed(p_member,a.module_id) and a.status='scheduled' and extract(epoch from a.begins_at)::bigint=parts[3]::bigint and left(md5(a.title),8)=parts[4]);
end $$;

-- Check the producer's current audience using its source record and existing permissions.
create function app_private.push_notice_current(p_member uuid,p_notice uuid,p_kind text)
returns boolean language plpgsql stable set search_path='' as $$
declare n app_private.module_notices; source_id uuid;
 uuid_pattern constant text:='^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
begin
 select * into n from app_private.module_notices where id=p_notice and recipient_member_id=p_member;
 if not found or not app_private.module_allowed(p_member,n.module_id) then return false;end if;
 if coalesce(n.kind,case when n.requires_action then 'asks' else 'changes' end)<>p_kind then return false;end if;

 -- The monthly summary is restricted to the same reviewers as the waiting notice.
 if n.module_id=app_private.ml_module_id() and (p_kind='reviews' or n.external_reference like 'ml-month:%') then
  return app_private.ml_reviewer(p_member);
 end if;
 if p_kind<>'reviews' then return true;end if;

 if n.module_id=app_private.worship_module_id() then
  if coalesce(split_part(n.external_reference,':',2) ~ uuid_pattern,false) then
   source_id:=split_part(n.external_reference,':',2)::uuid;
  end if;
  if n.external_reference like 'swap-accepted:%' then
   return exists(select 1 from app_private.worship_swaps s where s.id=source_id
    and app_private.worship_can_manage(p_member,s.duty_id)
    and (s.return_duty_id is null or app_private.worship_can_manage(p_member,s.return_duty_id)));
  elsif n.external_reference like 'cover-end:%' then
   return exists(select 1 from app_private.worship_cover_asks a where a.id=source_id
    and a.created_by=p_member and app_private.worship_can_manage(p_member,a.duty_id));
  end if;
 elsif n.module_id=app_private.preach_module_id() and n.external_reference like 'preach:review:%' then
  if not coalesce(split_part(n.external_reference,':',3) ~ uuid_pattern,false) then return false;end if;
  return app_private.preach_leads_session(p_member,split_part(n.external_reference,':',3)::uuid);
 end if;
 return app_private.module_manager(p_member,n.module_id);
end $$;

create function app_private.push_can_claim(o app_private.push_outbox)
returns boolean language plpgsql stable set search_path='' as $$
declare source_id uuid;
 uuid_pattern constant text:='^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
begin
 if o.created_at<now()-interval '1 day' or o.attempts>=5 or not app_private.has_member_account(o.member_id)
  or not exists(select 1 from app_private.push_subscriptions p where p.member_id=o.member_id)
  or not app_private.push_kind_on((select s from app_private.member_notification_settings s where s.member_id=o.member_id),o.kind)
 then return false;end if;
 if o.kind='test' then return o.reference like 'test:%';end if;
 if o.reference like 'reminder:%' then
  return o.kind='reminders' and app_private.push_reminder_current(o.member_id,o.reference);
 end if;
 if not coalesce(split_part(o.reference,':',2) ~ uuid_pattern,false) then return false;end if;
 source_id:=split_part(o.reference,':',2)::uuid;
 case split_part(o.reference,':',1)
  when 'notice' then
   return app_private.push_notice_current(o.member_id,source_id,o.kind);
  when 'talk' then
   -- Reserved for a separately reviewed Talk producer. Resolve the current space from the message.
   return app_private.gg_has_access(o.member_id) and exists(
    select 1 from app_private.talk_messages m join app_private.talk_spaces s on s.id=m.space_id
    where m.id=source_id and m.deleted_at is null and app_private.talk_reads_space(o.member_id,s));
  else return false;
 end case;
end $$;

revoke all on function app_private.push_notice_current(uuid,uuid,text),
 app_private.push_can_claim(app_private.push_outbox) from public,anon,authenticated,service_role;

create or replace function app_private.push_claim(p_limit integer default 50) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare result jsonb;
begin
 if p_limit is null or p_limit<1 or p_limit>200 then raise exception 'Invalid limit' using errcode='22023';end if;
 perform app_private.push_queue_reminders();
 -- Text is kept 7 days after it was sent or given up, then deleted.
 delete from app_private.push_outbox where coalesce(sent_at,failed_at)<now()-interval '7 days';
 -- Recheck again in the claim statement so changes after cleanup are also respected.
 update app_private.push_outbox o set failed_at=now() where o.sent_at is null and o.failed_at is null
  and not app_private.push_can_claim(o);
 with picked as (
  select o.id from app_private.push_outbox o
  where o.sent_at is null and o.failed_at is null and (o.claimed_until is null or o.claimed_until<now())
   and app_private.push_can_claim(o)
  order by o.created_at,o.id limit p_limit for update skip locked
 ), claimed as (
  update app_private.push_outbox o set claimed_until=now()+interval '2 minutes',attempts=o.attempts+1
  from picked where o.id=picked.id returning o.*
 )
-- Show details is read now, at sending, so turning it off also covers what is already queued.
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'kind',c.kind,'title',c.title,
  'body',case when c.detail is not null and coalesce(s.show_details,true) then c.detail else c.body end,'url',c.url,
  'subscriptions',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'endpoint',p.endpoint,'p256dh',p.p256dh,'auth',p.auth)),'[]'::jsonb)
   from app_private.push_subscriptions p where p.member_id=c.member_id and not p.id=any(c.delivered))) order by c.created_at,c.id),'[]'::jsonb)
 into result from claimed c left join app_private.member_notification_settings s on s.member_id=c.member_id;
 return result;
end $$;

commit;
