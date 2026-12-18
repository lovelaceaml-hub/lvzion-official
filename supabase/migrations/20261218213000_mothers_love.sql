-- Mother's Love inside lvz.app (one app plan, build thread A2; Anthony's choices of 2026-12-17:
-- ml-d01 c "Anyone, members named automatically", ml-d05 a "Move everything", ml-d09 a "All group leaders
-- and pastoral staff", ml-d11 a lvz.app is the only record from switch day, ml-d12 a old hearts kept).
--
-- Two parts:
--  1. The public-page kit, shared by every page that works without sign-in: a bad-language word list
--     that HOLDS a text for a person to review and never blocks it (no AI reads anything), and a small
--     per-minute limiter the server uses with keyed hashes of the network address and the browser.
--  2. The Mother's Love module: recognitions, the nine expression picks, hearts (visitors, members and
--     the hearts copied from the old site kept as their own kind), the exact counting rules of the old
--     app (held counts 0, publish adds once on its first day, an edit changes the counts of that first
--     day, invalidate takes them back once, hide keeps them), reviewer history kept forever, the
--     archive, settings and the review commands.
--
-- Starts empty and switched off: the module row is a DRAFT (nobody can use it, the public pages say it
-- is not open) and collection is closed. Turning it on (status 'approved', then collection open in
-- Manage) is a named request to the project coordinator. Nothing here reads or links to the old site.
--
-- Rollback (only while no real recognitions exist): drop the public and app_private ml_* functions,
-- the app_private.ml_* tables, public_text_needs_hold, public_rate_take and app_private.public_rate_windows,
-- and delete the 'mothers-love' app_modules row.
begin;

-- ---------------------------------------------------------------------------------------------
-- 1. Public-page kit
create table app_private.public_rate_windows(
 scope text not null check(scope ~ '^[a-z][a-z0-9_.-]{1,40}$'),
 key_hash text not null check(key_hash ~ '^[0-9a-f]{64}$'),
 window_start timestamptz not null,
 hits integer not null default 0 check(hits>=0),
 primary key(scope,key_hash,window_start)
);
alter table app_private.public_rate_windows enable row level security;
revoke all on app_private.public_rate_windows from public,anon,authenticated,service_role;

-- One hit in a one-minute window; false once the window already holds p_max hits. Keys are keyed
-- hashes made on the server (never a raw address). Old windows are removed as new ones are taken.
create function app_private.public_rate_take(p_scope text,p_key_hash text,p_max integer) returns boolean
language plpgsql volatile security definer set search_path='' as $$
declare w timestamptz:=date_trunc('minute',clock_timestamp());n integer;
begin
 if p_scope is null or p_key_hash is null or p_key_hash!~'^[0-9a-f]{64}$' or p_max is null or p_max<1 then return false;end if;
 delete from app_private.public_rate_windows where window_start<w-interval '1 day';
 insert into app_private.public_rate_windows(scope,key_hash,window_start,hits) values(p_scope,p_key_hash,w,1)
  on conflict(scope,key_hash,window_start) do update set hits=app_private.public_rate_windows.hits+1
  returning hits into n;
 return n<=p_max;
end $$;

-- The shared bad-language list (from the old Mother's Love rule of 2026-12-01: only bad language holds).
-- A match sends the text to review; a reviewer can still publish it. lib/public-kit/hold.ts mirrors it.
create function app_private.public_text_needs_hold(p_text text) returns boolean
language sql immutable set search_path='' as $$
 select coalesce(p_text,'') ~* '\m(fuck|fucking|shit|bitch|asshole|cunt|motherfucker)\M'
$$;

-- ---------------------------------------------------------------------------------------------
-- 2. Mother's Love records
create table app_private.ml_settings(
 singleton boolean primary key default true check(singleton),
 version integer not null default 1 check(version>0),
 mode text not null default 'normal' check(mode in ('normal','quiet','neutral')),
 collection_open boolean not null default false,
 display jsonb not null default '{}'::jsonb check(jsonb_typeof(display)='object'),
 updated_at timestamptz not null default clock_timestamp(),
 updated_by uuid references public.members on delete restrict
);
insert into app_private.ml_settings(singleton) values(true);

create table app_private.ml_recognitions(
 id uuid primary key default gen_random_uuid(),
 submitted_name text not null check(length(btrim(submitted_name)) between 1 and 400),
 sender_member_id uuid references public.members on delete restrict,
 recipient text not null check(length(btrim(recipient)) between 1 and 400),
 message text not null check(length(btrim(message)) between 1 and 4000),
 status text not null check(status in ('held','published','hidden','invalid')),
 reason_category text check(reason_category is null or reason_category in ('privacy','recipient_request','spam','duplicate','test','safety','correction','filter_error','other')),
 created_at timestamptz not null default clock_timestamp(),
 first_published_at timestamptz,
 version integer not null default 1 check(version>0),
 featured boolean not null default false,
 updated_at timestamptz not null default clock_timestamp(),
 origin text not null default 'public' check(origin in ('public','member','copied')),
 check(status<>'published' or first_published_at is not null)
);
create index ml_recognitions_feed_idx on app_private.ml_recognitions(first_published_at desc,id desc) where status='published';
create index ml_recognitions_created_idx on app_private.ml_recognitions(created_at,id);
create index ml_recognitions_held_idx on app_private.ml_recognitions(created_at) where status='held';

create table app_private.ml_recognition_expressions(
 recognition_id uuid not null references app_private.ml_recognitions on delete cascade,
 expression_id smallint not null check(expression_id between 1 and 9),
 primary key(recognition_id,expression_id)
);

-- What one recognition currently adds to the totals: [any, e1..e9] on the day it first counted.
create table app_private.ml_contributions(
 recognition_id uuid primary key references app_private.ml_recognitions on delete cascade,
 period_start date,
 contribution integer[] not null default array[0,0,0,0,0,0,0,0,0,0] check(array_length(contribution,1)=10),
 updated_at timestamptz not null default clock_timestamp()
);

create table app_private.ml_daily_totals(
 period_start date primary key,
 recognitions integer not null default 0 check(recognitions>=0),
 expression_counts integer[] not null default array[0,0,0,0,0,0,0,0,0] check(array_length(expression_counts,1)=9),
 expression_total integer not null default 0 check(expression_total>=0),
 revision bigint not null default 1 check(revision>0),
 updated_at timestamptz not null default clock_timestamp()
);

-- Hearts never change the expression totals. visitor: keyed hash of a browser mark; member: the
-- member id (one per account on any device); legacy: the old site's browser hashes, copied once and
-- kept as their own kind (they cannot be re-keyed or matched to anyone).
create table app_private.ml_hearts(
 recognition_id uuid not null references app_private.ml_recognitions on delete cascade,
 source text not null check(source in ('visitor','member','legacy')),
 heart_key text not null check(heart_key ~ '^[0-9a-f]{64}$' or (source='member' and heart_key ~ '^[0-9a-f-]{36}$')),
 created_at timestamptz not null default clock_timestamp(),
 primary key(recognition_id,source,heart_key)
);

-- Safe retry: the same send key returns the first answer (keys are kept 7 days).
create table app_private.ml_send_keys(
 request_key text primary key check(request_key ~ '^[A-Za-z0-9._:-]{8,128}$'),
 payload_hash text not null check(payload_hash ~ '^[0-9a-f]{64}$'),
 recognition_id uuid not null references app_private.ml_recognitions on delete cascade,
 accepted_status text not null check(accepted_status in ('held','published')),
 created_at timestamptz not null default clock_timestamp()
);

-- Reviewer history, kept forever, with no names or messages. Copied old rows keep the old login id
-- as a reference only (it never matches an lvz.app member).
create table app_private.ml_review_history(
 id bigint generated always as identity primary key,
 actor_member_id uuid references public.members on delete restrict,
 legacy_actor_ref text,
 legacy_actor_role text,
 action text not null check(action ~ '^[a-z_]{2,40}$'),
 target_id uuid,
 reason_category text,
 outcome text not null default 'success',
 version integer,
 created_at timestamptz not null default clock_timestamp(),
 check(actor_member_id is not null or legacy_actor_ref is not null)
);
create index ml_review_history_target_idx on app_private.ml_review_history(target_id,created_at desc);

-- The old site's permanent archive copy, brought over as is (not used by any screen).
create table app_private.ml_archive(
 id uuid primary key,
 submitted_name text not null,
 recipient text not null,
 message text not null,
 status text not null,
 reason_category text,
 created_at timestamptz not null,
 first_published_at timestamptz,
 expires_at timestamptz,
 version integer not null,
 featured boolean not null,
 updated_at timestamptz not null,
 expression_ids smallint[] not null default '{}',
 heart_count integer not null default 0,
 archived_at timestamptz not null
);

create table app_private.ml_receipts(
 actor_id uuid not null references public.members on delete restrict,
 request_id uuid not null,
 result jsonb not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key(actor_id,request_id)
);

do $$declare t text;begin
 foreach t in array array['ml_settings','ml_recognitions','ml_recognition_expressions','ml_contributions','ml_daily_totals','ml_hearts','ml_send_keys','ml_review_history','ml_archive','ml_receipts'] loop
  execute format('alter table app_private.%I enable row level security',t);
  execute format('revoke all on app_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end$$;

-- Catalog registration as a DRAFT: no member, manager or visitor can use it until the coordinator's
-- named request approves it.
insert into app_private.app_modules(module_key,display_name,short_name,description,accent,route_path,status)
 values('mothers-love','Mother''s Love','Love','The Words of Mother''s Love: thank someone and read recognitions.','#aa365d','/modules/mothers-love','draft');

-- ---------------------------------------------------------------------------------------------
-- Helpers
create function app_private.ml_module_id() returns uuid language sql stable set search_path='' as $$
 select id from app_private.app_modules where module_key='mothers-love'
$$;
create function app_private.ml_live() returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from app_private.app_modules where module_key='mothers-love' and status='approved' and approved_at is not null)
$$;
create function app_private.ml_today() returns date language sql stable set search_path='' as $$
 select (clock_timestamp() at time zone 'America/Los_Angeles')::date
$$;
create function app_private.ml_day(p timestamptz) returns date language sql stable set search_path='' as $$
 select (p at time zone 'America/Los_Angeles')::date
$$;
-- Reviewers (ml-d09): every group leader and pastoral staff, plus a manager grant and the owner.
create function app_private.ml_reviewer(p_member uuid) returns boolean language sql stable set search_path='' as $$
 select p_member is not null and app_private.ml_live() and (
  app_private.module_manager(p_member,app_private.ml_module_id())
  or app_private.actor_has(p_member,'pastoral_staff')
  or app_private.actor_has(p_member,'group_leader'))
$$;
-- Settings that change who can send: a manager grant or the owner.
create function app_private.ml_settings_manager(p_member uuid) returns boolean language sql stable set search_path='' as $$
 select p_member is not null and app_private.module_manager(p_member,app_private.ml_module_id())
$$;
create function app_private.ml_zero() returns integer[] language sql immutable set search_path='' as $$
 select array[0,0,0,0,0,0,0,0,0,0]::integer[]
$$;
create function app_private.ml_vector(p_ids smallint[]) returns integer[] language plpgsql immutable set search_path='' as $$
declare r integer[]:=array[0,0,0,0,0,0,0,0,0,0];i smallint;
begin
 foreach i in array coalesce(p_ids,'{}'::smallint[]) loop if i between 1 and 9 then r[i+1]:=1;end if;end loop;
 r[1]:=case when 1=any(r[2:10]) then 1 else 0 end;
 return r;
end $$;
create function app_private.ml_ids(p_recognition uuid) returns smallint[] language sql stable set search_path='' as $$
 select coalesce(array_agg(expression_id order by expression_id),'{}'::smallint[]) from app_private.ml_recognition_expressions where recognition_id=p_recognition
$$;
create function app_private.ml_apply_delta(p_day date,p_delta integer[]) returns void
language plpgsql volatile set search_path='' as $$
begin
 if p_day is null or p_delta=app_private.ml_zero() then return;end if;
 insert into app_private.ml_daily_totals(period_start) values(p_day) on conflict do nothing;
 update app_private.ml_daily_totals set recognitions=recognitions+p_delta[1],
  expression_counts=array(select expression_counts[i]+p_delta[i+1] from generate_series(1,9) i order by i),
  expression_total=expression_total+(select sum(p_delta[i]) from generate_series(2,10) i),
  revision=revision+1,updated_at=clock_timestamp()
 where period_start=p_day;
 if exists(select 1 from app_private.ml_daily_totals where period_start=p_day and (recognitions<0 or expression_total<0 or 0>any(expression_counts))) then
  raise exception 'ML_TOTALS_UNDERFLOW' using errcode='P0001';
 end if;
end $$;
-- Set a recognition's contribution to p_new on day p_day and move the totals by the difference.
create function app_private.ml_set_contribution(p_id uuid,p_day date,p_new integer[]) returns void
language plpgsql volatile set search_path='' as $$
declare old integer[];old_day date;d integer[];
begin
 select contribution,period_start into old,old_day from app_private.ml_contributions where recognition_id=p_id for update;
 old:=coalesce(old,app_private.ml_zero());old_day:=coalesce(old_day,p_day);
 d:=array(select p_new[i]-old[i] from generate_series(1,10) i order by i);
 perform app_private.ml_apply_delta(old_day,d);
 insert into app_private.ml_contributions(recognition_id,period_start,contribution) values(p_id,old_day,p_new)
  on conflict(recognition_id) do update set period_start=excluded.period_start,contribution=excluded.contribution,updated_at=clock_timestamp();
end $$;
create function app_private.ml_heart_count(p_id uuid) returns integer language sql stable set search_path='' as $$
 select count(*)::integer from app_private.ml_hearts where recognition_id=p_id
$$;
create function app_private.ml_public_item(r app_private.ml_recognitions) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',r.id,'recipient',r.recipient,'message',r.message,'expressionIds',to_jsonb(app_private.ml_ids(r.id)),
  'firstPublishedAt',r.first_published_at,'featured',r.featured,'hearts',app_private.ml_heart_count(r.id))
$$;
create function app_private.ml_settings_json() returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('version',s.version,'mode',s.mode,'collectionOpen',s.collection_open and app_private.ml_live(),'live',app_private.ml_live())
 from app_private.ml_settings s where s.singleton
$$;

-- ---------------------------------------------------------------------------------------------
-- Sending. The server checks the fields (80 graphemes for names, 500 for the message) and limits;
-- the database checks again, decides hold or publish with the shared word list, and counts.
create function app_private.ml_send_core(p_name text,p_member uuid,p_origin text,p jsonb) returns jsonb
language plpgsql volatile set search_path='' as $$
declare s app_private.ml_settings;k text:=p->>'requestKey';h text;ids smallint[];
 existing app_private.ml_send_keys;hold boolean;now_v timestamptz:=clock_timestamp();r app_private.ml_recognitions;v integer[];
 recipient text:=btrim(coalesce(p->>'recipient',''));message text:=btrim(coalesce(p->>'message',''));
begin
 select * into s from app_private.ml_settings where singleton;
 if not app_private.ml_live() or not s.collection_open then raise exception 'ML_CLOSED' using errcode='P0001';end if;
 if k is null or k!~'^[A-Za-z0-9._:-]{8,128}$' then raise exception 'ML_INVALID' using errcode='22023';end if;
 if jsonb_typeof(p->'expressionIds')<>'array' then raise exception 'ML_INVALID' using errcode='22023';end if;
 begin
  select array_agg(distinct x::smallint order by x::smallint) into ids from jsonb_array_elements_text(p->'expressionIds') x;
 exception when others then raise exception 'ML_INVALID' using errcode='22023';end;
 if ids is null or cardinality(ids) not between 1 and 9 or exists(select 1 from unnest(ids) i where i not between 1 and 9) then raise exception 'ML_INVALID' using errcode='22023';end if;
 if length(btrim(coalesce(p_name,''))) not between 1 and 400 or length(recipient) not between 1 and 400 or length(message) not between 1 and 4000 then raise exception 'ML_INVALID' using errcode='22023';end if;
 -- The retry fingerprint comes from what is being sent, never from a value the caller supplies.
 h:=encode(sha256(convert_to(jsonb_build_object('n',btrim(p_name),'r',recipient,'m',message,'e',to_jsonb(ids))::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtextextended('ml-send:'||k,0));
 delete from app_private.ml_send_keys where created_at<now_v-interval '7 days';
 select * into existing from app_private.ml_send_keys where request_key=k;
 if found then
  if existing.payload_hash<>h then raise exception 'ML_RETRY_CONFLICT' using errcode='P0001';end if;
  return jsonb_build_object('ok',true,'id',existing.recognition_id,'status',existing.accepted_status,'repeat',true);
 end if;
 hold:=app_private.public_text_needs_hold(concat_ws(E'\n',p_name,recipient,message));
 insert into app_private.ml_recognitions(submitted_name,sender_member_id,recipient,message,status,reason_category,created_at,first_published_at,origin,updated_at)
  values(btrim(p_name),p_member,recipient,message,case when hold then 'held' else 'published' end,case when hold then 'safety' end,now_v,case when hold then null else now_v end,p_origin,now_v)
  returning * into r;
 insert into app_private.ml_recognition_expressions select r.id,i from unnest(ids) i;
 insert into app_private.ml_send_keys(request_key,payload_hash,recognition_id,accepted_status) values(k,h,r.id,r.status);
 v:=app_private.ml_vector(ids);
 if hold then
  insert into app_private.ml_contributions(recognition_id,period_start,contribution) values(r.id,null,app_private.ml_zero());
 else
  perform app_private.ml_set_contribution(r.id,app_private.ml_day(now_v),v);
 end if;
 return jsonb_build_object('ok',true,'id',r.id,'status',r.status,'repeat',false);
end $$;

-- A visitor without an account (called by the server only, after its own checks and limits).
create function app_private.ml_send_public(p jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
begin
 return app_private.ml_send_core(p->>'submittedName',null,'public',p-'submittedName');
end $$;
-- A signed-in member is named automatically with their member name (ml-d01 c).
create function app_private.ml_send_member(p jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();n text;
begin
 if a is null or not app_private.module_allowed(a,app_private.ml_module_id()) then raise exception 'ML_DENIED' using errcode='42501';end if;
 if not app_private.public_rate_take('ml.member-send',encode(sha256(convert_to('ml-send:'||a::text,'UTF8')),'hex'),10) then raise exception 'ML_LIMITED' using errcode='P0001';end if;
 select left(btrim(display_name),80) into n from public.members where id=a;
 return app_private.ml_send_core(n,a,'member',p-'submittedName');
end $$;

-- ---------------------------------------------------------------------------------------------
-- Reading. Newest published first, 100 at a time; Neutral shows nothing. p_key marks what this
-- visitor (keyed browser hash) or member already hearted.
create function app_private.ml_feed_core(p_before_at timestamptz,p_before_id uuid,p_source text,p_key text) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('serverTime',clock_timestamp(),'settings',app_private.ml_settings_json(),
  'items',case when not app_private.ml_live() or (select mode from app_private.ml_settings where singleton)='neutral' then '[]'::jsonb else
   coalesce((select jsonb_agg(app_private.ml_public_item(r)||jsonb_build_object('liked',
     p_key is not null and exists(select 1 from app_private.ml_hearts h where h.recognition_id=r.id and h.source=p_source and h.heart_key=p_key))
     order by r.first_published_at desc,r.id desc)
    from (select * from app_private.ml_recognitions x where x.status='published'
     and (p_before_at is null or (x.first_published_at,x.id)<(p_before_at,coalesce(p_before_id,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
     order by x.first_published_at desc,x.id desc limit 100) r),'[]'::jsonb) end)
$$;
create function app_private.ml_feed_public(p_before_at timestamptz,p_before_id uuid,p_visitor text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if p_visitor is not null and p_visitor!~'^[0-9a-f]{64}$' then raise exception 'ML_INVALID' using errcode='22023';end if;
 return app_private.ml_feed_core(p_before_at,p_before_id,'visitor',p_visitor);
end $$;
create function app_private.ml_feed_member(p_before_at timestamptz,p_before_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();m uuid:=app_private.ml_module_id();
begin
 if a is null or not app_private.module_allowed(a,m) then raise exception 'ML_DENIED' using errcode='42501';end if;
 return app_private.ml_feed_core(p_before_at,p_before_id,'member',a::text)
  ||jsonb_build_object('me',jsonb_build_object('name',(select left(btrim(display_name),80) from public.members where id=a),
   'canReview',app_private.ml_reviewer(a),'canManage',app_private.ml_settings_manager(a),'canDelete',app_private.is_owner(a)));
end $$;

-- Hearts: published recognitions only, once per visitor key or member. Never changes totals.
create function app_private.ml_heart_core(p_id uuid,p_source text,p_key text,p_liked boolean) returns jsonb
language plpgsql volatile set search_path='' as $$
declare st text;
begin
 if p_id is null or p_liked is null then raise exception 'ML_INVALID' using errcode='22023';end if;
 if not app_private.ml_live() or (select mode from app_private.ml_settings where singleton)='neutral' then raise exception 'ML_CLOSED' using errcode='P0001';end if;
 select status into st from app_private.ml_recognitions where id=p_id for share;
 if st is distinct from 'published' then raise exception 'ML_NOT_FOUND' using errcode='P0002';end if;
 if p_liked then
  insert into app_private.ml_hearts(recognition_id,source,heart_key) values(p_id,p_source,p_key) on conflict do nothing;
 else
  delete from app_private.ml_hearts where recognition_id=p_id and source=p_source and heart_key=p_key;
 end if;
 return jsonb_build_object('ok',true,'id',p_id,'liked',p_liked,'hearts',app_private.ml_heart_count(p_id));
end $$;
create function app_private.ml_heart_public(p_id uuid,p_visitor text,p_liked boolean) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
begin
 if p_visitor is null or p_visitor!~'^[0-9a-f]{64}$' then raise exception 'ML_INVALID' using errcode='22023';end if;
 return app_private.ml_heart_core(p_id,'visitor',p_visitor,p_liked);
end $$;
create function app_private.ml_heart_member(p_id uuid,p_liked boolean) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();
begin
 if a is null or not app_private.module_allowed(a,app_private.ml_module_id()) then raise exception 'ML_DENIED' using errcode='42501';end if;
 if not app_private.public_rate_take('ml.member-heart',encode(sha256(convert_to('ml-heart:'||a::text,'UTF8')),'hex'),30) then raise exception 'ML_LIMITED' using errcode='P0001';end if;
 return app_private.ml_heart_core(p_id,'member',a::text,p_liked);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Manage (reviewers). Totals, weeks starting on Sunday, months, all time, Las Vegas time.
create function app_private.ml_aggregate(p_from date,p_to date) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('from',p_from,'to',p_to,'recognitions',coalesce(sum(d.recognitions),0)::integer,
  'expressionTotal',coalesce(sum(d.expression_total),0)::integer,
  'expressionCounts',to_jsonb(array(select coalesce(sum(x.expression_counts[i]),0)::integer from generate_series(1,9) i
    left join app_private.ml_daily_totals x on (p_from is null or x.period_start>=p_from) and (p_to is null or x.period_start<=p_to) group by i order by i)))
 from app_private.ml_daily_totals d where (p_from is null or d.period_start>=p_from) and (p_to is null or d.period_start<=p_to)
$$;
create function app_private.ml_admin_item(r app_private.ml_recognitions) returns jsonb language sql stable set search_path='' as $$
 select app_private.ml_public_item(r)||jsonb_build_object('status',r.status,'submittedName',r.submitted_name,'reason',r.reason_category,
  'version',r.version,'createdAt',r.created_at,'updatedAt',r.updated_at,'fromMember',r.sender_member_id is not null,'origin',r.origin,
  'number',(select count(*)::integer from app_private.ml_recognitions o where (o.created_at,o.id)<=(r.created_at,r.id)))
$$;
create function app_private.ml_manage(p jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();v text:=coalesce(p->>'view','overview');today date:=app_private.ml_today();
 week_start date;page integer;size integer:=50;q text;st text;ex integer;df date;dt date;newest boolean;total integer;items jsonb;r app_private.ml_recognitions;
begin
 if not app_private.ml_reviewer(a) then raise exception 'ML_DENIED' using errcode='42501';end if;
 week_start:=today-extract(dow from today)::integer;
 if v='overview' then
  return jsonb_build_object('settings',app_private.ml_settings_json(),'heldCount',(select count(*)::integer from app_private.ml_recognitions where status='held'),
   'held',coalesce((select jsonb_agg(app_private.ml_admin_item(x) order by x.created_at,x.id) from (select * from app_private.ml_recognitions where status='held' order by created_at,id limit 50) x),'[]'::jsonb),
   'canManage',app_private.ml_settings_manager(a),'canDelete',app_private.is_owner(a),'today',today);
 elsif v='list' then
  begin
   page:=greatest(1,coalesce((p->>'page')::integer,1));q:=nullif(btrim(coalesce(p->>'search','')),'');st:=nullif(p->>'status','');
   ex:=nullif(p->>'expression','')::integer;df:=nullif(p->>'from','')::date;dt:=nullif(p->>'to','')::date;newest:=coalesce(p->>'sort','')='newest';
  exception when others then raise exception 'ML_INVALID' using errcode='22023';end;
  if st is not null and st not in ('held','published','hidden','invalid') then raise exception 'ML_INVALID' using errcode='22023';end if;
  if q is not null and length(q)>100 then raise exception 'ML_INVALID' using errcode='22023';end if;
  select count(*)::integer into total from app_private.ml_recognitions x where (st is null or x.status=st)
   and (q is null or strpos(lower(x.recipient||E'\n'||x.submitted_name||E'\n'||x.message),lower(q))>0)
   and (ex is null or exists(select 1 from app_private.ml_recognition_expressions e where e.recognition_id=x.id and e.expression_id=ex))
   and (df is null or app_private.ml_day(x.created_at)>=df) and (dt is null or app_private.ml_day(x.created_at)<=dt);
  select coalesce(jsonb_agg(app_private.ml_admin_item(x) order by case when newest then x.created_at end desc,case when not newest then x.created_at end asc,x.id),'[]'::jsonb) into items
  from (select * from app_private.ml_recognitions x where (st is null or x.status=st)
   and (q is null or strpos(lower(x.recipient||E'\n'||x.submitted_name||E'\n'||x.message),lower(q))>0)
   and (ex is null or exists(select 1 from app_private.ml_recognition_expressions e where e.recognition_id=x.id and e.expression_id=ex))
   and (df is null or app_private.ml_day(x.created_at)>=df) and (dt is null or app_private.ml_day(x.created_at)<=dt)
   order by case when newest then x.created_at end desc,case when not newest then x.created_at end asc,x.id
   offset (page-1)*size limit size) x;
  return jsonb_build_object('page',page,'pageSize',size,'total',total,'items',items);
 elsif v='detail' then
  begin select * into r from app_private.ml_recognitions where id=(p->>'id')::uuid;exception when others then raise exception 'ML_INVALID' using errcode='22023';end;
  if not found then raise exception 'ML_NOT_FOUND' using errcode='P0002';end if;
  return jsonb_build_object('recognition',app_private.ml_admin_item(r)||jsonb_build_object(
   'heartsBySource',jsonb_build_object('visitor',(select count(*) from app_private.ml_hearts where recognition_id=r.id and source='visitor'),
     'member',(select count(*) from app_private.ml_hearts where recognition_id=r.id and source='member'),
     'legacy',(select count(*) from app_private.ml_hearts where recognition_id=r.id and source='legacy')),
   'history',coalesce((select jsonb_agg(jsonb_build_object('action',h.action,'reason',h.reason_category,'outcome',h.outcome,'at',h.created_at,'version',h.version,
     'by',case when h.actor_member_id is null then 'Earlier reviewer' else coalesce((select display_name from public.members where id=h.actor_member_id),'Reviewer') end) order by h.created_at desc,h.id desc)
    from (select * from app_private.ml_review_history where target_id=r.id order by created_at desc,id desc limit 50) h),'[]'::jsonb)),
   'canDelete',app_private.is_owner(a));
 elsif v='insights' then
  return jsonb_build_object('today',today,'weekStart',week_start,
   'week',app_private.ml_aggregate(week_start,today),
   'month',app_private.ml_aggregate(date_trunc('month',today)::date,today),
   'all',app_private.ml_aggregate(null,null),
   'weeks',(select jsonb_agg(app_private.ml_aggregate(week_start-7*k,week_start-7*k+6) order by k) from generate_series(0,11) k),
   'hearts',(select count(*)::integer from app_private.ml_hearts h join app_private.ml_recognitions r2 on r2.id=h.recognition_id where r2.status='published'));
 elsif v='report' then
  begin df:=(p->>'from')::date;dt:=(p->>'to')::date;exception when others then raise exception 'ML_INVALID' using errcode='22023';end;
  if df is null or dt is null or df>dt or dt-df>3660 then raise exception 'ML_INVALID' using errcode='22023';end if;
  return jsonb_build_object('total',app_private.ml_aggregate(df,dt),
   'days',coalesce((select jsonb_agg(jsonb_build_object('day',d.period_start,'recognitions',d.recognitions,'expressionCounts',to_jsonb(d.expression_counts),'expressionTotal',d.expression_total) order by d.period_start)
    from app_private.ml_daily_totals d where d.period_start between df and dt),'[]'::jsonb));
 end if;
 raise exception 'ML_INVALID' using errcode='22023';
end $$;

-- Reviewer actions: Publish, Hide (keeps counts), Invalidate (takes counts back once), Restore,
-- Feature, Unfeature, Edit (with a reason), Delete (owner only, with a reason) and settings. Every
-- action checks the version the reviewer saw (a second reviewer's save is refused, never overwritten),
-- repeats safely by request id, and writes a history row without names or messages.
create function app_private.ml_command(p jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();op text:=p->>'op';req uuid;result jsonb;r app_private.ml_recognitions;ev integer;
 reason text:=nullif(p->>'reason','');ids smallint[];f jsonb;nm text;rc text;ms text;s app_private.ml_settings;day date;
begin
 if not app_private.ml_reviewer(a) then raise exception 'ML_DENIED' using errcode='42501';end if;
 begin req:=(p->>'requestId')::uuid;exception when others then raise exception 'ML_INVALID' using errcode='22023';end;
 if req is null then raise exception 'ML_INVALID' using errcode='22023';end if;
 select x.result into result from app_private.ml_receipts x where x.actor_id=a and x.request_id=req;
 if found then return result;end if;
 if reason is not null and reason not in ('privacy','recipient_request','spam','duplicate','test','safety','correction','other') then raise exception 'ML_INVALID' using errcode='22023';end if;
 begin ev:=(p->>'expectedVersion')::integer;exception when others then raise exception 'ML_INVALID' using errcode='22023';end;
 if ev is null or ev<1 then raise exception 'ML_INVALID' using errcode='22023';end if;

 if op='settings' then
  select * into s from app_private.ml_settings where singleton for update;
  if s.version<>ev then raise exception 'ML_STALE' using errcode='P0001';end if;
  if p ? 'collectionOpen' and not app_private.ml_settings_manager(a) then raise exception 'ML_DENIED' using errcode='42501';end if;
  if (p ? 'collectionOpen' and jsonb_typeof(p->'collectionOpen')<>'boolean') or (p ? 'mode' and coalesce(p->>'mode','') not in ('normal','quiet','neutral')) then raise exception 'ML_INVALID' using errcode='22023';end if;
  update app_private.ml_settings set mode=coalesce(p->>'mode',mode),collection_open=coalesce((p->>'collectionOpen')::boolean,collection_open),
   version=version+1,updated_at=clock_timestamp(),updated_by=a where singleton;
  insert into app_private.ml_review_history(actor_member_id,action,version) values(a,'settings',ev+1);
  result:=jsonb_build_object('ok',true,'settings',app_private.ml_settings_json());
  insert into app_private.ml_receipts(actor_id,request_id,result) values(a,req,result);
  return result;
 end if;

 begin select * into r from app_private.ml_recognitions where id=(p->>'id')::uuid for update;exception when others then raise exception 'ML_INVALID' using errcode='22023';end;
 if not found then raise exception 'ML_NOT_FOUND' using errcode='P0002';end if;
 if r.version<>ev then raise exception 'ML_STALE' using errcode='P0001';end if;
 if op in ('hide','restore','invalidate','edit','delete') and reason is null then raise exception 'ML_REASON' using errcode='22023';end if;
 day:=coalesce((select period_start from app_private.ml_contributions where recognition_id=r.id),app_private.ml_day(coalesce(r.first_published_at,clock_timestamp())));

 if op='publish' then
  if r.status='published' then raise exception 'ML_STATE' using errcode='P0001';end if;
  if r.status<>'held' then raise exception 'ML_STATE' using errcode='P0001';end if;
  update app_private.ml_recognitions set status='published',first_published_at=clock_timestamp(),reason_category=null,version=version+1,updated_at=clock_timestamp() where id=r.id;
  delete from app_private.ml_contributions where recognition_id=r.id;
  perform app_private.ml_set_contribution(r.id,app_private.ml_today(),app_private.ml_vector(app_private.ml_ids(r.id)));
 elsif op='hide' then
  if r.status not in ('published','held') then raise exception 'ML_STATE' using errcode='P0001';end if;
  update app_private.ml_recognitions set status='hidden',reason_category=reason,version=version+1,updated_at=clock_timestamp() where id=r.id;
 elsif op='invalidate' then
  if r.status='invalid' then raise exception 'ML_STATE' using errcode='P0001';end if;
  perform app_private.ml_set_contribution(r.id,day,app_private.ml_zero());
  update app_private.ml_recognitions set status='invalid',reason_category=reason,featured=false,version=version+1,updated_at=clock_timestamp() where id=r.id;
 elsif op='restore' then
  if r.status not in ('hidden','invalid') then raise exception 'ML_STATE' using errcode='P0001';end if;
  if r.first_published_at is null then
   update app_private.ml_recognitions set status='held',reason_category=null,version=version+1,updated_at=clock_timestamp() where id=r.id;
  else
   perform app_private.ml_set_contribution(r.id,day,app_private.ml_vector(app_private.ml_ids(r.id)));
   update app_private.ml_recognitions set status='published',reason_category=null,version=version+1,updated_at=clock_timestamp() where id=r.id;
  end if;
 elsif op in ('feature','unfeature') then
  if r.status<>'published' then raise exception 'ML_STATE' using errcode='P0001';end if;
  update app_private.ml_recognitions set featured=(op='feature'),version=version+1,updated_at=clock_timestamp() where id=r.id;
 elsif op='edit' then
  f:=p->'fields';
  if jsonb_typeof(f)<>'object' then raise exception 'ML_INVALID' using errcode='22023';end if;
  nm:=btrim(coalesce(f->>'submittedName',r.submitted_name));rc:=btrim(coalesce(f->>'recipient',r.recipient));ms:=btrim(coalesce(f->>'message',r.message));
  if f ? 'expressionIds' then
   if jsonb_typeof(f->'expressionIds')<>'array' then raise exception 'ML_INVALID' using errcode='22023';end if;
   begin select array_agg(distinct x::smallint order by x::smallint) into ids from jsonb_array_elements_text(f->'expressionIds') x;
   exception when others then raise exception 'ML_INVALID' using errcode='22023';end;
  else ids:=app_private.ml_ids(r.id);end if;
  if ids is null or cardinality(ids) not between 1 and 9 or exists(select 1 from unnest(ids) i where i not between 1 and 9)
   or length(nm) not between 1 and 400 or length(rc) not between 1 and 400 or length(ms) not between 1 and 4000 then raise exception 'ML_INVALID' using errcode='22023';end if;
  -- An edit may not put bad language into something people can see.
  if r.status='published' and app_private.public_text_needs_hold(concat_ws(E'\n',nm,rc,ms)) then raise exception 'ML_HOLD' using errcode='P0001';end if;
  update app_private.ml_recognitions set submitted_name=nm,recipient=rc,message=ms,reason_category=reason,version=version+1,updated_at=clock_timestamp() where id=r.id;
  delete from app_private.ml_recognition_expressions where recognition_id=r.id;
  insert into app_private.ml_recognition_expressions select r.id,i from unnest(ids) i;
  -- Edits count on the first day: only a recognition that counts now has its counts changed.
  if exists(select 1 from app_private.ml_contributions where recognition_id=r.id and contribution[1]<>0) then
   perform app_private.ml_set_contribution(r.id,day,app_private.ml_vector(ids));
  end if;
 elsif op='delete' then
  if not app_private.is_owner(a) then raise exception 'ML_OWNER' using errcode='42501';end if;
  perform app_private.ml_set_contribution(r.id,day,app_private.ml_zero());
  update app_private.ml_review_history set target_id=null where target_id=r.id;
  -- Earlier command receipts held a copy of the recognition; a permanent delete removes that copy too.
  update app_private.ml_receipts x set result=jsonb_build_object('ok',true,'id',r.id,'deleted',true) where x.result->'recognition'->>'id'=r.id::text;
  delete from app_private.ml_recognitions where id=r.id;
  insert into app_private.ml_review_history(actor_member_id,action,reason_category,version) values(a,'delete',reason,r.version);
  result:=jsonb_build_object('ok',true,'id',r.id,'deleted',true);
  insert into app_private.ml_receipts(actor_id,request_id,result) values(a,req,result);
  return result;
 else
  raise exception 'ML_INVALID' using errcode='22023';
 end if;
 select * into r from app_private.ml_recognitions where id=r.id;
 insert into app_private.ml_review_history(actor_member_id,action,target_id,reason_category,version) values(a,op,r.id,reason,r.version);
 result:=jsonb_build_object('ok',true,'recognition',app_private.ml_admin_item(r));
 insert into app_private.ml_receipts(actor_id,request_id,result) values(a,req,result);
 return result;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Browser-facing wrappers and grants. Visitor calls (ml_send_public, ml_feed_public, ml_heart_public,
-- public_rate_take) are made by the server with its trusted key only.
create function public.ml_send_public(p jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.ml_send_public(p)$$;
create function public.ml_send_member(p jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.ml_send_member(p)$$;
create function public.ml_feed_public(p_before_at timestamptz,p_before_id uuid,p_visitor text) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.ml_feed_public(p_before_at,p_before_id,p_visitor)$$;
create function public.ml_feed_member(p_before_at timestamptz,p_before_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.ml_feed_member(p_before_at,p_before_id)$$;
create function public.ml_heart_public(p_id uuid,p_visitor text,p_liked boolean) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.ml_heart_public(p_id,p_visitor,p_liked)$$;
create function public.ml_heart_member(p_id uuid,p_liked boolean) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.ml_heart_member(p_id,p_liked)$$;
create function public.ml_manage(p jsonb) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.ml_manage(p)$$;
create function public.ml_command(p jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.ml_command(p)$$;
create function public.public_rate_take(p_scope text,p_key_hash text,p_max integer) returns boolean language sql volatile security invoker set search_path='' as $$select app_private.public_rate_take(p_scope,p_key_hash,p_max)$$;

revoke all on function app_private.public_rate_take(text,text,integer),app_private.public_text_needs_hold(text),
 app_private.ml_module_id(),app_private.ml_live(),app_private.ml_today(),app_private.ml_day(timestamptz),app_private.ml_reviewer(uuid),
 app_private.ml_settings_manager(uuid),app_private.ml_zero(),app_private.ml_vector(smallint[]),app_private.ml_ids(uuid),
 app_private.ml_apply_delta(date,integer[]),app_private.ml_set_contribution(uuid,date,integer[]),app_private.ml_heart_count(uuid),
 app_private.ml_public_item(app_private.ml_recognitions),app_private.ml_settings_json(),app_private.ml_send_core(text,uuid,text,jsonb),
 app_private.ml_send_public(jsonb),app_private.ml_send_member(jsonb),app_private.ml_feed_core(timestamptz,uuid,text,text),
 app_private.ml_feed_public(timestamptz,uuid,text),app_private.ml_feed_member(timestamptz,uuid),app_private.ml_heart_core(uuid,text,text,boolean),
 app_private.ml_heart_public(uuid,text,boolean),app_private.ml_heart_member(uuid,boolean),app_private.ml_aggregate(date,date),
 app_private.ml_admin_item(app_private.ml_recognitions),app_private.ml_manage(jsonb),app_private.ml_command(jsonb)
 from public,anon,authenticated,service_role;
revoke all on function public.ml_send_public(jsonb),public.ml_send_member(jsonb),public.ml_feed_public(timestamptz,uuid,text),
 public.ml_feed_member(timestamptz,uuid),public.ml_heart_public(uuid,text,boolean),public.ml_heart_member(uuid,boolean),
 public.ml_manage(jsonb),public.ml_command(jsonb),public.public_rate_take(text,text,integer) from public,anon,authenticated,service_role;
grant execute on function app_private.ml_send_member(jsonb),app_private.ml_feed_member(timestamptz,uuid),app_private.ml_heart_member(uuid,boolean),
 app_private.ml_manage(jsonb),app_private.ml_command(jsonb) to authenticated;
grant execute on function public.ml_send_member(jsonb),public.ml_feed_member(timestamptz,uuid),public.ml_heart_member(uuid,boolean),
 public.ml_manage(jsonb),public.ml_command(jsonb) to authenticated;
grant execute on function app_private.ml_send_public(jsonb),app_private.ml_feed_public(timestamptz,uuid,text),app_private.ml_heart_public(uuid,text,boolean),
 app_private.public_rate_take(text,text,integer) to service_role;
grant execute on function public.ml_send_public(jsonb),public.ml_feed_public(timestamptz,uuid,text),public.ml_heart_public(uuid,text,boolean),
 public.public_rate_take(text,text,integer) to service_role;
commit;
