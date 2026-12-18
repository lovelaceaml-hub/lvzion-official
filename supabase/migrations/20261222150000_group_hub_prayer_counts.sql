-- Our Group prayer counts. Care owns the topic and its audience; these rows are used only by the two scoped RPCs.
begin;

create table app_private.gg_prayer_counts (
 prayer_id uuid not null references app_private.gg_care(id) on delete cascade,
 member_id uuid not null references public.members(id) on delete restrict,
 activity_on date not null check (isfinite(activity_on)),
 count integer not null check (count>=0),
 version integer not null check (version>0),
 primary key (prayer_id,member_id,activity_on)
);
create index gg_prayer_counts_group_daily on app_private.gg_prayer_counts(prayer_id,activity_on)
 include (count) where count>0;

create table app_private.gg_prayer_count_receipts (
 member_id uuid not null references public.members(id) on delete restrict,
 request_id uuid not null,
 prayer_id uuid not null references app_private.gg_care(id) on delete cascade,
 digest bytea not null,
 version integer not null,
 primary key (member_id,request_id)
);

alter table app_private.gg_prayer_counts enable row level security;
alter table app_private.gg_prayer_count_receipts enable row level security;
revoke all on app_private.gg_prayer_counts,app_private.gg_prayer_count_receipts
 from public,anon,authenticated,service_role;

create function app_private.gg_can_count_prayer(p_actor uuid,c app_private.gg_care)
returns boolean language sql stable set search_path='' as $$
 select coalesce(c.kind='prayer' and c.visibility='group' and (c.status='open' or c.done_at>now()-interval '30 days')
  and app_private.gg_has_access(p_actor) and app_private.gg_reads_care(p_actor,c),false)
$$;

-- Match the current identity and Care audience after locks are held. An access change waiting on these rows
-- takes effect after the write, and a write waiting behind access loss rechecks before changing anything.
create function app_private.gg_prayer_count_lock_access(p_actor uuid,c app_private.gg_care) returns void
language plpgsql set search_path='' as $$
begin
 perform 1 from public.members where id=p_actor for share;
 perform 1 from app_private.account_links where member_id=p_actor and auth_user_id=auth.uid() for share;
 perform 1 from auth.users u join auth.sessions s on s.user_id=u.id
  where u.id=auth.uid() and s.id::text=(auth.jwt()->>'session_id') for share of u,s;
 perform 1 from app_private.app_modules where module_key='group-goals' for share;
 perform 1 from public.church_groups g join public.age_categories a on a.id=g.age_category_id
  where g.id=c.group_id for share of g,a;
 perform 1 from public.member_placements where member_id=p_actor and ended_at is null for share;
 perform 1 from public.church_units u join public.member_placements p on p.unit_id=u.id
  where p.member_id=p_actor and p.group_id=c.group_id and p.ended_at is null for share of u;
 perform 1 from app_private.role_assignments
  where member_id=p_actor and ended_at is null
   and ((role_key='group_leader' and group_id=c.group_id) or (role_key='unit_leader' and unit_id=c.unit_id))
  for share;
end $$;

create function public.group_prayer_counts(p_prayer uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 actor uuid:=app_private.current_member_id();
 prayer app_private.gg_care;
 personal jsonb;
 totals jsonb;
begin
 select * into prayer from app_private.gg_care c where c.id=p_prayer;
 if actor is null or not app_private.gg_can_count_prayer(actor,prayer) then
  raise exception 'GG_DENIED' using errcode='42501';
 end if;

 select jsonb_build_object(
  'daily',coalesce(jsonb_agg(jsonb_build_object('date',d.activity_on,'count',d.count,'version',d.version)
   order by d.activity_on),'[]'::jsonb),
  'total',coalesce(sum(d.count),0),'activeDays',count(*) filter (where d.count>0))
 into personal
 from app_private.gg_prayer_counts d where d.prayer_id=p_prayer and d.member_id=actor;

 select jsonb_build_object(
  'daily',coalesce(jsonb_agg(jsonb_build_object('date',d.activity_on,'count',d.amount)
   order by d.activity_on),'[]'::jsonb),
  'total',coalesce(sum(d.amount),0),'activeDays',count(*))
 into totals
 from (select activity_on,sum(count) as amount
       from app_private.gg_prayer_counts where prayer_id=p_prayer and count>0 group by activity_on) d;

 return jsonb_build_object('prayerId',p_prayer,'today',app_private.gg_today(),'personal',personal,'group',totals);
end $$;

create function public.group_prayer_count_set(
 p_prayer uuid,p_date date,p_count integer,p_expected_version integer,p_request_id uuid
) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
 actor uuid:=app_private.current_member_id();
 prayer app_private.gg_care;
 day_row app_private.gg_prayer_counts;
 receipt app_private.gg_prayer_count_receipts;
 authorized boolean;
 current_version integer;
 fingerprint bytea;
begin
 if actor is null then raise exception 'GG_DENIED' using errcode='42501'; end if;
 if p_prayer is null or p_date is null or not isfinite(p_date) or p_date>app_private.gg_today()
   or p_count is null or p_count<0 or p_expected_version is null or p_expected_version<0 or p_request_id is null then
  raise exception 'GG_INVALID' using errcode='22023';
 end if;

 -- Serialize a member's own writes, including the first write for an absent date and retries across topics.
 perform pg_advisory_xact_lock(hashtextextended('gg_prayer_counts:'||actor,0));
 select * into prayer from app_private.gg_care c where c.id=p_prayer and
  (app_private.gg_can_count_prayer(actor,c) or (p_count=0 and exists (
    select 1 from app_private.gg_prayer_counts d
     where d.prayer_id=c.id and d.member_id=actor and d.activity_on=p_date))) for share;
 if not found then raise exception 'GG_DENIED' using errcode='42501'; end if;

 perform app_private.gg_prayer_count_lock_access(actor,prayer);
 if app_private.current_member_id() is distinct from actor then raise exception 'GG_DENIED' using errcode='42501'; end if;
 authorized:=app_private.gg_can_count_prayer(actor,prayer);
 select * into day_row from app_private.gg_prayer_counts d
  where d.prayer_id=p_prayer and d.member_id=actor and d.activity_on=p_date;
 -- An authenticated former participant can withdraw only their own recorded contribution.
 if not authorized and (p_count<>0 or day_row.member_id is null) then
  raise exception 'GG_DENIED' using errcode='42501';
 end if;
 if p_date<(prayer.created_at at time zone 'America/Los_Angeles')::date then
  raise exception 'GG_INVALID' using errcode='22023';
 end if;

 fingerprint:=sha256(convert_to(jsonb_build_array(p_prayer,p_date,p_count,p_expected_version)::text,'UTF8'));
 select * into receipt from app_private.gg_prayer_count_receipts r
  where r.member_id=actor and r.request_id=p_request_id;
 if found then
  if receipt.digest<>fingerprint then raise exception 'GG_INVALID' using errcode='22023'; end if;
  return jsonb_build_object('date',p_date,'count',p_count,'version',receipt.version);
 end if;

 current_version:=coalesce(day_row.version,0);
 if p_expected_version<>current_version then raise exception 'GG_STALE' using errcode='40001'; end if;
 if p_count<>coalesce(day_row.count,0) then
  current_version:=current_version+1;
  -- Keep a zero tombstone for the version so clearing and restoring cannot accept a stale write.
  insert into app_private.gg_prayer_counts(prayer_id,member_id,activity_on,count,version)
   values(p_prayer,actor,p_date,p_count,current_version)
   on conflict (prayer_id,member_id,activity_on) do update set count=excluded.count,version=excluded.version;
 end if;
 insert into app_private.gg_prayer_count_receipts(member_id,request_id,prayer_id,digest,version)
  values(actor,p_request_id,p_prayer,fingerprint,current_version);
 return jsonb_build_object('date',p_date,'count',p_count,'version',current_version);
end $$;

revoke all on function app_private.gg_can_count_prayer(uuid,app_private.gg_care),
 app_private.gg_prayer_count_lock_access(uuid,app_private.gg_care),
 public.group_prayer_counts(uuid),public.group_prayer_count_set(uuid,date,integer,integer,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.group_prayer_counts(uuid),public.group_prayer_count_set(uuid,date,integer,integer,uuid)
 to authenticated;

commit;
