-- Bound delivery lifetime and make repeated or delayed reports safe.
begin;

-- Also callable by database maintenance while dispatch is disabled. No job is installed here.
create function app_private.push_purge_expired() returns integer language plpgsql volatile set search_path='' as $$
declare removed integer;
begin
 delete from app_private.push_outbox where coalesce(sent_at,failed_at,created_at+interval '1 day')<now()-interval '7 days';
 get diagnostics removed=row_count;
 return removed;
end $$;
revoke all on function app_private.push_purge_expired() from public,anon,authenticated,service_role;

create or replace function app_private.push_claim(p_limit integer default 50) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare result jsonb;
begin
 if p_limit is null or p_limit<1 or p_limit>200 then raise exception 'Invalid limit' using errcode='22023';end if;
 perform app_private.push_queue_reminders();
 perform app_private.push_purge_expired();
 -- Recheck again in the claim statement so changes after cleanup are also respected.
 update app_private.push_outbox o set failed_at=now() where o.sent_at is null and o.failed_at is null
  and (o.claimed_until is null or o.claimed_until<now())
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
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'attempt',c.attempts,'kind',c.kind,
  'expiresAt',floor(extract(epoch from least(c.created_at+interval '1 day',case when c.kind='reminders' then
   ((now() at time zone 'America/Los_Angeles')::date+1)::timestamp at time zone 'America/Los_Angeles' end))*1000)::bigint,
  'title',case when c.reference like 'talk:%' then 'Talk' else c.title end,
  'body',case when c.reference like 'talk:%' then 'You have an update in Talk.'
   when c.detail is not null and coalesce(s.show_details,true) then c.detail else c.body end,'url',c.url,
  'subscriptions',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'endpoint',p.endpoint,'p256dh',p.p256dh,'auth',p.auth)),'[]'::jsonb)
   from app_private.push_subscriptions p where p.member_id=c.member_id and not p.id=any(c.delivered))) order by c.created_at,c.id),'[]'::jsonb)
 into result from claimed c left join app_private.member_notification_settings s on s.member_id=c.member_id;
 return result;
end $$;

create or replace function app_private.push_report(p_results jsonb) returns integer language plpgsql volatile security definer set search_path='' as $$
declare r jsonb; item app_private.push_outbox; done integer:=0;
begin
 if jsonb_typeof(p_results) is distinct from 'array' or jsonb_array_length(p_results)>200 then
  raise exception 'Invalid report' using errcode='22023';
 end if;
 for r in select * from jsonb_array_elements(p_results) loop
  -- A delayed report may finish its own lease until another claim takes it. A replay or an older attempt
  -- must not release the current lease, count another device failure, or delete a device.
  select * into item from app_private.push_outbox o where o.id::text=r->>'id'
   and to_jsonb(o.attempts)=r->'attempt' and o.claimed_until is not null and o.sent_at is null and o.failed_at is null
   for update;
  if not found then continue;end if;

  delete from app_private.push_subscriptions p where p.member_id=item.member_id
   and p.id::text in (select jsonb_array_elements_text(coalesce(r->'gone','[]'::jsonb)));
  update app_private.push_subscriptions p set failures=p.failures+1 where p.member_id=item.member_id
   and not p.id=any(item.delivered) and p.id::text in (select jsonb_array_elements_text(coalesce(r->'failed','[]'::jsonb)));
  delete from app_private.push_subscriptions p where p.member_id=item.member_id and p.failures>=10;
  update app_private.push_subscriptions p set last_sent_at=now(),failures=0 where p.member_id=item.member_id
   and p.id::text in (select jsonb_array_elements_text(coalesce(r->'sent','[]'::jsonb)));

  update app_private.push_outbox o set
   delivered=array(select distinct x from unnest(item.delivered||array(
    select p.id from app_private.push_subscriptions p where p.member_id=item.member_id
     and p.id::text in (select jsonb_array_elements_text(coalesce(r->'sent','[]'::jsonb))))) x),
   claimed_until=null,
   failed_at=case when r->'expired'='true'::jsonb then now() end,
   sent_at=case when r->'expired' is distinct from 'true'::jsonb
    and jsonb_array_length(coalesce(r->'failed','[]'::jsonb))=0 then now() end
  where o.id=item.id;
  done:=done+1;
 end loop;
 if done>0 then insert into app_private.notification_audit(member_id,operation) values(null,'dispatch');end if;
 return done;
end $$;

commit;
