-- Shared notifications (one app plan, shared-services ss-f06, ss-f07, ss-f09; build thread A3, 2026-12-18).
-- Privacy rules: docs/notifications/PRIVACY.md. Nothing here sends anything by itself: phone delivery needs a
-- registered phone, the server keys and the sender (app/api/notifications/dispatch), each switched on separately.
--
-- 1. module_notices gain a kind and an optional one-line summary about the recipient's OWN item. Producers that
--    do not set them keep today's generic text (kind follows requires_action).
-- 2. Members choose which kinds reach their phones, and whether the lock screen shows details (ov-d04: details
--    for their own things; asks and reviews are always generic).
-- 3. Phones register for Web Push; an outbox holds the composed text until the sender claims it.
-- 4. Reminders the evening before (6 PM Las Vegas) for the member's own activities and prayer hosting.
-- No email (ss-d02).
begin;

alter table app_private.module_notices
 add column kind text check(kind in ('asks','changes','announcements','reviews')),
 add column summary text check(summary is null or length(btrim(summary)) between 2 and 140);

create table app_private.member_notification_settings (
 member_id uuid primary key references public.members on delete restrict,
 reminders boolean not null default true,
 asks boolean not null default true,
 changes boolean not null default true,
 announcements boolean not null default true,
 reviews boolean not null default true,
 show_details boolean not null default true,
 version integer not null default 0 check(version>=0),
 updated_at timestamptz not null default clock_timestamp()
);

create table app_private.push_subscriptions (
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.members on delete restrict,
 -- Only the browsers' own push services (Google, Mozilla, Apple, Microsoft), never another address: the sender posts
 -- to this address, so anything else could point it at another server. Same list as lib/notifications/contract.ts.
 endpoint text not null unique check(endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]{1,63}\.notify\.windows\.com)/[!-~]+$' and length(endpoint)<=1000),
 p256dh text not null check(p256dh ~ '^[A-Za-z0-9_-]{80,100}={0,2}$'),
 auth text not null check(auth ~ '^[A-Za-z0-9_-]{16,32}={0,2}$'),
 device_label text not null default 'Phone' check(length(btrim(device_label)) between 1 and 40),
 created_at timestamptz not null default clock_timestamp(),
 last_sent_at timestamptz,
 failures integer not null default 0 check(failures>=0)
);
create index push_subscriptions_member on app_private.push_subscriptions(member_id);

create table app_private.push_outbox (
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.members on delete restrict,
 kind text not null check(kind in ('reminders','asks','changes','announcements','reviews','test')),
 title text not null check(length(btrim(title)) between 1 and 80),
 body text not null check(length(btrim(body)) between 1 and 180),
 -- The member's own line, shown instead of body only if Show details is on when it is sent.
 detail text check(detail is null or length(btrim(detail)) between 1 and 180),
 url text not null check(url ~ '^/[A-Za-z0-9/_?=&.-]*$' and length(url)<=200),
 reference text not null check(length(reference) between 3 and 160),
 created_at timestamptz not null default clock_timestamp(),
 claimed_until timestamptz,
 attempts integer not null default 0 check(attempts>=0),
 sent_at timestamptz,
 failed_at timestamptz,
 -- Phones that already have it, so a retry reaches only the ones that failed.
 delivered uuid[] not null default '{}',
 unique(member_id,reference)
);
create index push_outbox_due on app_private.push_outbox(created_at) where sent_at is null and failed_at is null;

-- Counts only: who changed their own settings or phones, and when. No endpoint, key or text.
create table app_private.notification_audit (
 id bigint generated always as identity primary key,
 member_id uuid references public.members on delete restrict,
 operation text not null check(operation in ('settings','subscribe','unsubscribe','test','dispatch')),
 at timestamptz not null default clock_timestamp()
);

-- Merging duplicate members (20261218171500): these rows stay on the old, now inactive record. Nothing is sent to it
-- or shown for it, because sending and the calendar feed need a working member account. Any module can mark its own
-- per-member settings or history the same way with a table comment, instead of editing the list below again.
comment on table app_private.member_notification_settings is 'merge: stays. Notification choices of one member.';
comment on table app_private.push_subscriptions is 'merge: stays. Phones of one member; unused once the account moves.';
comment on table app_private.push_outbox is 'merge: stays. Phone messages, deleted 7 days after sending.';
comment on table app_private.notification_audit is 'merge: stays. Operations only, no text.';
create or replace function app_private.merge_blockers(p_member uuid) returns text[]
 language plpgsql stable set search_path='' as $$
declare r record;hit boolean;out_list text[]:='{}';
begin
 for r in
  select distinct c.conrelid::regclass::text rel,a.attname col
  from pg_constraint c
  cross join lateral unnest(c.conkey,c.confkey) k(src,dst)
  join pg_attribute a on a.attrelid=c.conrelid and a.attnum=k.src
  join pg_attribute t on t.attrelid=c.confrelid and t.attnum=k.dst and t.attname='id'
  where c.contype='f' and c.confrelid='public.members'::regclass
   and c.conrelid::regclass::text not in ('app_private.audit_events','app_private.command_receipts','app_private.member_signup_names',
    'app_private.self_service_enrollments','app_private.invitations','app_private.account_links','app_private.member_private_contacts',
    'app_private.onboarding_matches','app_private.onboarding_match_approvals','app_private.member_merges',
    'public.member_placements','app_private.role_assignments','app_private.access_requests','app_private.transfer_requests',
    'app_private.concert_tickets','app_private.concert_invites','app_private.concert_registration_intake')
   -- A table whose comment starts with "merge: stays" is per-member history or settings that stay on the old record.
   and coalesce(obj_description(c.conrelid,'pg_class'),'') not like 'merge: stays%'
 loop
  execute format('select exists(select 1 from %s where %I=$1)',r.rel,r.col) into hit using p_member;
  if hit and not r.rel=any(out_list) then out_list:=out_list||r.rel;end if;
 end loop;
 return out_list;
end $$;
revoke all on function app_private.merge_blockers(uuid) from public,anon,authenticated,service_role;

do $$
declare t text;
begin
 foreach t in array array['member_notification_settings','push_subscriptions','push_outbox','notification_audit'] loop
  execute format('alter table app_private.%I enable row level security',t);
  execute format('revoke all on app_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- What the lock screen says. Own items (changes, announcements, reminders) may carry their line when the member
-- shows details; anything about others or a review queue is generic.
create function app_private.push_text(p_kind text,p_app text,p_summary text,p_details boolean)
returns text language sql immutable set search_path='' as $$
 select case
  when p_details and p_summary is not null and p_kind in ('changes','announcements','reminders') then p_summary
  when p_kind='asks' then 'Something in '||p_app||' needs you.'
  when p_kind='reviews' then 'An item waits for your review in '||p_app||'.'
  when p_kind='reminders' then 'You have something tomorrow in '||p_app||'.'
  else 'You have an update in '||p_app||'.' end
$$;

-- The member's own line, or null when the kind never carries one.
create function app_private.push_detail(p_kind text,p_summary text)
returns text language sql immutable set search_path='' as $$
 select case when p_kind in ('changes','announcements','reminders') and nullif(btrim(p_summary),'') is not null then left(p_summary,180) end
$$;

create function app_private.push_kind_on(s app_private.member_notification_settings,p_kind text)
returns boolean language sql immutable set search_path='' as $$
 select case p_kind when 'reminders' then coalesce(s.reminders,true) when 'asks' then coalesce(s.asks,true)
  when 'changes' then coalesce(s.changes,true) when 'announcements' then coalesce(s.announcements,true)
  when 'reviews' then coalesce(s.reviews,true) when 'test' then true else false end
$$;

-- Every notice a module writes reaches the member's phones as well, when they asked for that kind.
-- It never makes the module's own change fail.
create function app_private.notice_to_push() returns trigger language plpgsql security definer set search_path='' as $$
declare k text:=coalesce(new.kind,case when new.requires_action then 'asks' else 'changes' end);
 s app_private.member_notification_settings; app_name text; app_route text;
begin
 if not exists(select 1 from app_private.push_subscriptions p where p.member_id=new.recipient_member_id) then return new;end if;
 begin
  if not app_private.module_allowed(new.recipient_member_id,new.module_id) then return new;end if;
  select * into s from app_private.member_notification_settings where member_id=new.recipient_member_id;
  if not app_private.push_kind_on(s,k) then return new;end if;
  select m.display_name,m.route_path into app_name,app_route from app_private.app_modules m where m.id=new.module_id;
  insert into app_private.push_outbox(member_id,kind,title,body,detail,url,reference)
   values(new.recipient_member_id,k,left(app_name,80),left(app_private.push_text(k,app_name,null,false),180),app_private.push_detail(k,new.summary),app_route,'notice:'||new.id)
   on conflict(member_id,reference) do nothing;
 exception when others then
  return new;
 end;
 return new;
end $$;
create trigger module_notice_push after insert on app_private.module_notices
 for each row execute function app_private.notice_to_push();

-- The member's own view and commands.
create function app_private.notification_settings() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=app_private.current_member_id(); s app_private.member_notification_settings;
begin
 if actor is null then raise exception 'Not authorized' using errcode='42501';end if;
 select * into s from app_private.member_notification_settings where member_id=actor;
 return jsonb_build_object(
  'settings',jsonb_build_object('reminders',coalesce(s.reminders,true),'asks',coalesce(s.asks,true),'changes',coalesce(s.changes,true),
   'announcements',coalesce(s.announcements,true),'reviews',coalesce(s.reviews,true),'showDetails',coalesce(s.show_details,true),
   'version',coalesce(s.version,0)),
  'devices',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'label',p.device_label,'createdAt',p.created_at,'lastSentAt',p.last_sent_at,
   'key',left(encode(sha256(convert_to(p.endpoint,'UTF8')),'hex'),16)) order by p.created_at,p.id)
   from app_private.push_subscriptions p where p.member_id=actor),'[]'::jsonb),
  'manages',exists(select 1 from app_private.app_modules m where app_private.module_manager(actor,m.id))
 );
end $$;

create function app_private.notification_command(p_command jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=app_private.current_member_id(); op text:=p_command->>'op'; v integer; n integer;
 flag text; v_endpoint text; v_device text;
begin
 if actor is null then raise exception 'Not authorized' using errcode='42501';end if;
 if jsonb_typeof(p_command)<>'object' or op is null then raise exception 'Invalid command' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text,770431));
 if op='save' then
  if exists(select 1 from jsonb_object_keys(p_command) k where k not in ('op','expectedVersion','reminders','asks','changes','announcements','reviews','showDetails'))
  then raise exception 'Invalid command' using errcode='22023';end if;
  foreach flag in array array['reminders','asks','changes','announcements','reviews','showDetails'] loop
   if jsonb_typeof(p_command->flag)<>'boolean' then raise exception 'Invalid command' using errcode='22023';end if;
  end loop;
  if jsonb_typeof(p_command->'expectedVersion')<>'number' then raise exception 'Invalid command' using errcode='22023';end if;
  insert into app_private.member_notification_settings(member_id) values(actor) on conflict(member_id) do nothing;
  select version into v from app_private.member_notification_settings where member_id=actor for update;
  if v<>(p_command->>'expectedVersion')::integer then raise exception 'Changed on another device' using errcode='40001';end if;
  update app_private.member_notification_settings set reminders=(p_command->>'reminders')::boolean,asks=(p_command->>'asks')::boolean,
   changes=(p_command->>'changes')::boolean,announcements=(p_command->>'announcements')::boolean,reviews=(p_command->>'reviews')::boolean,
   show_details=(p_command->>'showDetails')::boolean,version=version+1,updated_at=clock_timestamp() where member_id=actor;
  insert into app_private.notification_audit(member_id,operation) values(actor,'settings');
 elsif op='subscribe' then
  v_endpoint:=p_command->>'endpoint';v_device:=coalesce(nullif(btrim(p_command->>'label'),''),'Phone');
  if exists(select 1 from jsonb_object_keys(p_command) k where k not in ('op','endpoint','p256dh','auth','label')) or v_endpoint is null
  then raise exception 'Invalid command' using errcode='22023';end if;
  -- The same phone signed in by someone else now belongs to the person signed in on it.
  delete from app_private.push_subscriptions p where p.endpoint=v_endpoint and p.member_id<>actor;
  select count(*) into n from app_private.push_subscriptions p where p.member_id=actor and p.endpoint<>v_endpoint;
  if n>=10 then raise exception 'Too many phones' using errcode='23514';end if;
  insert into app_private.push_subscriptions(member_id,endpoint,p256dh,auth,device_label)
   values(actor,v_endpoint,p_command->>'p256dh',p_command->>'auth',left(v_device,40))
   on conflict(endpoint) do update set p256dh=excluded.p256dh,auth=excluded.auth,device_label=excluded.device_label,failures=0;
  insert into app_private.notification_audit(member_id,operation) values(actor,'subscribe');
 elsif op='unsubscribe' then
  if exists(select 1 from jsonb_object_keys(p_command) k where k not in ('op','endpoint','id')) then raise exception 'Invalid command' using errcode='22023';end if;
  delete from app_private.push_subscriptions p where p.member_id=actor
   and (p.endpoint=p_command->>'endpoint' or p.id::text=p_command->>'id');
  insert into app_private.notification_audit(member_id,operation) values(actor,'unsubscribe');
 elsif op='test' then
  if not exists(select 1 from app_private.push_subscriptions p where p.member_id=actor) then raise exception 'No phone' using errcode='22023';end if;
  insert into app_private.push_outbox(member_id,kind,title,body,url,reference)
   values(actor,'test','LV Zion','Phone notifications are on for this account.','/settings/notifications','test:'||to_char(clock_timestamp(),'YYYYMMDDHH24MISS'))
   on conflict(member_id,reference) do nothing;
  insert into app_private.notification_audit(member_id,operation) values(actor,'test');
 else raise exception 'Invalid command' using errcode='22023';
 end if;
 return app_private.notification_settings();
end $$;

-- Reminders the evening before, for the member's own things. Called by the sender each run; the reference keeps
-- one reminder per item and day, so repeated runs add nothing.
create function app_private.push_queue_reminders(p_now timestamptz default now()) returns integer language plpgsql volatile security definer set search_path='' as $$
declare local_now timestamp:=p_now at time zone 'America/Los_Angeles'; tomorrow date; added integer:=0; c integer;
begin
 if local_now::time<time '18:00' then return 0;end if;
 tomorrow:=local_now::date+1;
 insert into app_private.push_outbox(member_id,kind,title,body,detail,url,reference)
  select a.recipient_member_id,'reminders',left(m.display_name,80),
   left(app_private.push_text('reminders',m.display_name,null,false),180),
   app_private.push_detail('reminders','Tomorrow '||trim(to_char(a.begins_at at time zone 'America/Los_Angeles','FMHH12:MI AM'))||': '||a.title),
   m.route_path,'reminder:'||a.id||':'||extract(epoch from a.begins_at)::bigint||':'||left(md5(a.title),8)
  from app_private.module_activities a
  join app_private.app_modules m on m.id=a.module_id
  left join app_private.member_notification_settings s on s.member_id=a.recipient_member_id
  where a.status='scheduled' and (a.begins_at at time zone 'America/Los_Angeles')::date=tomorrow
   and coalesce(s.reminders,true)
   and exists(select 1 from app_private.push_subscriptions p where p.member_id=a.recipient_member_id)
   and app_private.module_allowed(a.recipient_member_id,a.module_id)
  on conflict(member_id,reference) do nothing;
 get diagnostics added=row_count;
 if to_regclass('mpg_private.occurrences') is not null then
  insert into app_private.push_outbox(member_id,kind,title,body,detail,url,reference)
   select o.host_id,'reminders',left(m.display_name,80),
    left(app_private.push_text('reminders',m.display_name,null,false),180),
    app_private.push_detail('reminders','Tomorrow '||trim(to_char(o.starts_at at time zone 'America/Los_Angeles','FMHH12:MI AM'))||': you host morning prayer'),
    m.route_path,'reminder:prayer:'||o.id||':'||extract(epoch from o.starts_at)::bigint
   from mpg_private.occurrences o
   join mpg_private.series r on r.id=o.series_id and r.enabled
   join app_private.app_modules m on m.id=r.module_id
   left join app_private.member_notification_settings s on s.member_id=o.host_id
   where o.kind='gathering' and o.host_id is not null and o.local_date=tomorrow and coalesce(s.reminders,true)
    and exists(select 1 from app_private.push_subscriptions p where p.member_id=o.host_id)
    and app_private.module_allowed(o.host_id,r.module_id)
   on conflict(member_id,reference) do nothing;
  get diagnostics c=row_count;added:=added+c;
 end if;
 return added;
end $$;

-- A queued reminder still matches its source: the same item, still the member's, still scheduled, same start
-- (and same title). The reference carries those, so a cancelled or moved item is given up and, if it is still
-- tomorrow, queued again with its new time on the next run.
-- "Tomorrow ..." is only true on the evening before: a reminder not sent by local midnight is given up.
create function app_private.push_reminder_on_time(p_start_epoch bigint,p_now timestamptz default now()) returns boolean language sql stable set search_path='' as $$
 select (p_now at time zone 'America/Los_Angeles')::date=(to_timestamp(p_start_epoch) at time zone 'America/Los_Angeles')::date-1
$$;

create function app_private.push_reminder_current(p_member uuid,p_reference text,p_now timestamptz default now()) returns boolean language plpgsql stable security definer set search_path='' as $$
declare parts text[]:=string_to_array(p_reference,':'); ok boolean;
begin
 if parts[1]<>'reminder' then return true;end if;
 if parts[2]='prayer' then
  if to_regclass('mpg_private.occurrences') is null or parts[3] !~ '^[0-9a-f-]{36}$' or parts[4] !~ '^[0-9]+$' then return false;end if;
  if not app_private.push_reminder_on_time(parts[4]::bigint,p_now) then return false;end if;
  execute 'select exists(select 1 from mpg_private.occurrences o join mpg_private.series r on r.id=o.series_id and r.enabled
    where o.id=$1::uuid and o.host_id=$2 and o.kind=''gathering'' and extract(epoch from o.starts_at)::bigint=$3::bigint)'
   into ok using parts[3],p_member,parts[4];
  return ok;
 end if;
 if parts[2] !~ '^[0-9a-f-]{36}$' or parts[3] !~ '^[0-9]+$' then return false;end if;
 if not app_private.push_reminder_on_time(parts[3]::bigint,p_now) then return false;end if;
 return exists(select 1 from app_private.module_activities a where a.id=parts[2]::uuid and a.recipient_member_id=p_member
  and a.status='scheduled' and extract(epoch from a.begins_at)::bigint=parts[3]::bigint and left(md5(a.title),8)=parts[4]);
end $$;

-- The sender (server only): claim a batch with each member's phones, then report what happened.
create function app_private.push_claim(p_limit integer default 50) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare result jsonb;
begin
 if p_limit is null or p_limit<1 or p_limit>200 then raise exception 'Invalid limit' using errcode='22023';end if;
 perform app_private.push_queue_reminders();
 -- Text is kept 7 days after it was sent or given up, then deleted.
 delete from app_private.push_outbox where coalesce(sent_at,failed_at)<now()-interval '7 days';
 -- Stale or orphaned items are given up rather than sent late.
 update app_private.push_outbox o set failed_at=now() where o.sent_at is null and o.failed_at is null
  and (o.created_at<now()-interval '1 day' or o.attempts>=5 or not app_private.has_member_account(o.member_id)
   or not exists(select 1 from app_private.push_subscriptions p where p.member_id=o.member_id)
   -- The reminder's item was cancelled, moved or renamed after it was queued.
   or (o.kind='reminders' and not app_private.push_reminder_current(o.member_id,o.reference))
   -- The member turned this kind off after it was queued.
   or not app_private.push_kind_on((select s from app_private.member_notification_settings s where s.member_id=o.member_id),o.kind));
 with picked as (
  select o.id from app_private.push_outbox o
  where o.sent_at is null and o.failed_at is null and (o.claimed_until is null or o.claimed_until<now())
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

create function app_private.push_report(p_results jsonb) returns integer language plpgsql volatile security definer set search_path='' as $$
declare r jsonb; done integer:=0;
begin
 if jsonb_typeof(p_results)<>'array' or jsonb_array_length(p_results)>200 then raise exception 'Invalid report' using errcode='22023';end if;
 for r in select * from jsonb_array_elements(p_results) loop
  -- Phones the push service says are gone are forgotten; repeated failures too.
  delete from app_private.push_subscriptions where id::text in (select jsonb_array_elements_text(coalesce(r->'gone','[]'::jsonb)));
  update app_private.push_subscriptions set failures=failures+1 where id::text in (select jsonb_array_elements_text(coalesce(r->'failed','[]'::jsonb)));
  delete from app_private.push_subscriptions where failures>=10;
  update app_private.push_subscriptions set last_sent_at=now(),failures=0 where id::text in (select jsonb_array_elements_text(coalesce(r->'sent','[]'::jsonb)));
  -- Remember the phones that have it; the item is done once no phone failed, otherwise only the failed ones retry.
  update app_private.push_outbox o set delivered=array(select distinct x from unnest(o.delivered||array(
    select p.id from app_private.push_subscriptions p where p.id::text in (select jsonb_array_elements_text(coalesce(r->'sent','[]'::jsonb))))) x)
   where o.id::text=r->>'id' and o.sent_at is null;
  if jsonb_array_length(coalesce(r->'failed','[]'::jsonb))=0 then
   update app_private.push_outbox set sent_at=now(),claimed_until=null where id::text=r->>'id' and sent_at is null;
  else
   update app_private.push_outbox set claimed_until=null where id::text=r->>'id' and sent_at is null;
  end if;
  done:=done+1;
 end loop;
 insert into app_private.notification_audit(member_id,operation) values(null,'dispatch');
 return done;
end $$;

-- Notices in the app show the line too (the recipient's own item; generic text otherwise).
create or replace function app_private.member_module_home()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 actor uuid:=app_private.current_member_id();
 result_data jsonb;
begin
 if actor is null then raise exception 'Not authorized' using errcode='42501';end if;
 select jsonb_build_object(
 'modules',coalesce((
  select jsonb_agg(jsonb_build_object(
   'id',m.id,'name',m.display_name,'shortName',m.short_name,'description',m.description,
   'accent',m.accent,'route',m.route_path,'status','approved','canManage',app_private.module_manager(actor,m.id)
  ) order by m.display_name,m.id)
  from app_private.app_modules m
  where m.status='approved' and m.approved_at is not null and app_private.module_allowed(actor,m.id)
 ),'[]'::jsonb),
 'activities',coalesce((
  select jsonb_agg(jsonb_build_object(
   'id',a.id,'moduleId',a.module_id,'title',a.title,
   'date',to_char(a.begins_at at time zone 'America/Los_Angeles','YYYY-MM-DD'),
   'startTime',to_char(a.begins_at at time zone 'America/Los_Angeles','HH24:MI'),
   'endTime',to_char(a.ends_at at time zone 'America/Los_Angeles','HH24:MI'),
   'context',a.context,'location',a.location_label,'source','approved-module'
  ) order by a.begins_at,a.id)
  from (
    select * from app_private.module_activities a
    where a.recipient_member_id=actor and a.status='scheduled'
      and a.begins_at>=now()-interval '7 days'
      and a.begins_at<now()+interval '90 days'
      and app_private.module_allowed(actor,a.module_id)
    order by a.begins_at,a.id limit 80
  ) a
 ),'[]'::jsonb),
 'notifications',coalesce((
  select jsonb_agg(jsonb_build_object(
   'id',n.id,'moduleId',n.module_id,'title','Update available in '||m.display_name,
   'description',coalesce(case when coalesce(n.kind,case when n.requires_action then 'asks' else 'changes' end) in ('changes','announcements') then n.summary end,
                      case when n.requires_action then 'An action is available in your authorized application.'
                      else 'A new update is available in your authorized application.' end),
   'createdAt',n.created_at,'readAt',n.read_at,'requiresAction',n.requires_action,
   'route',m.route_path
  ) order by n.created_at desc,n.id)
  from (
    select * from app_private.module_notices n
    where n.recipient_member_id=actor and n.created_at>=now()-interval '30 days'
      and app_private.module_allowed(actor,n.module_id)
    order by n.created_at desc,n.id limit 40
  ) n join app_private.app_modules m on m.id=n.module_id
 ),'[]'::jsonb),
 'favorites',coalesce((
  select jsonb_agg(f.module_id order by f.sort_order)
  from app_private.member_module_favorites p,
       unnest(p.module_ids) with ordinality as f(module_id,sort_order)
  where p.member_id=actor and app_private.module_allowed(actor,f.module_id)
 ),'[]'::jsonb),
 'favoriteVersion',coalesce((select version from app_private.member_module_favorites where member_id=actor),0)
 ) into result_data;
 return result_data;
end $$;

create function public.notification_settings() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.notification_settings()$$;
create function public.notification_command(p_command jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.notification_command(p_command)$$;
create function public.push_claim(p_limit integer default 50) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.push_claim(p_limit)$$;
create function public.push_report(p_results jsonb) returns integer language sql volatile security invoker set search_path='' as $$select app_private.push_report(p_results)$$;

do $$
declare f text;
begin
 foreach f in array array['app_private.push_text(text,text,text,boolean)','app_private.push_kind_on(app_private.member_notification_settings,text)','app_private.push_detail(text,text)','app_private.push_reminder_current(uuid,text,timestamptz)','app_private.push_reminder_on_time(bigint,timestamptz)',
  'app_private.notice_to_push()','app_private.notification_settings()','app_private.notification_command(jsonb)',
  'app_private.push_queue_reminders(timestamptz)','app_private.push_claim(integer)','app_private.push_report(jsonb)',
  'public.notification_settings()','public.notification_command(jsonb)','public.push_claim(integer)','public.push_report(jsonb)'] loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;
end $$;
grant execute on function app_private.notification_settings(),app_private.notification_command(jsonb) to authenticated;
grant execute on function public.notification_settings(),public.notification_command(jsonb) to authenticated;
grant execute on function app_private.push_claim(integer),app_private.push_report(jsonb) to service_role;
grant execute on function public.push_claim(integer),public.push_report(jsonb) to service_role;
commit;
