-- Explicit team appointments are separate from member sign-in and ordinary module grants.
begin;
create table mpg_private.team_leaders(
 id uuid primary key default gen_random_uuid(),
 series_id uuid not null references mpg_private.series(id) on delete restrict,
 member_id uuid not null references public.members(id) on delete restrict,
 appointed_by uuid not null references public.members(id) on delete restrict,
 appointed_at timestamptz not null default clock_timestamp(),
 ended_by uuid references public.members(id) on delete restrict,
 ended_at timestamptz,
 check((ended_by is null)=(ended_at is null)),
 check(ended_at is null or ended_at>=appointed_at)
);
create unique index mpg_team_leaders_current on mpg_private.team_leaders(series_id,member_id) where ended_at is null;
alter table mpg_private.team_leaders enable row level security;
revoke all on mpg_private.team_leaders from public,anon,authenticated,service_role;

create function mpg_private.team_leader_placed(p_member uuid) returns boolean language sql stable set search_path='' as $$
 select exists(
  select 1 from public.members m
  join public.member_placements p on p.member_id=m.id
  join public.church_groups g on g.id=p.group_id and g.is_active
  where m.id=p_member and m.status='active' and p.ended_at is null and p.started_at<=now()
 )
$$;

create or replace function mpg_private.allowed(p_series uuid,p_cap text,p_member uuid) returns boolean language sql stable set search_path='' as $$
 select p_member is not null and exists(select 1 from mpg_private.series s
 where s.id=p_series and s.enabled and app_private.module_allowed(p_member,s.module_id)
 and (app_private.is_owner(p_member)
  or p_cap in ('view_schedule','join_gathering','view_materials','volunteer_host')
  or exists(select 1 from mpg_private.grants g where g.series_id=s.id and g.member_id=p_member and g.capability=p_cap and g.ended_at is null and g.granted_at<=now())
  or (s.team_key is not null and p_cap in ('manage_schedule','review_requests','edit_materials','publish_materials')
   and app_private.has_member_account(p_member) and mpg_private.team_leader_placed(p_member)
   and exists(select 1 from mpg_private.team_leaders t where t.series_id=s.id and t.member_id=p_member
    and t.ended_at is null and t.appointed_at<=statement_timestamp()))))
$$;

create function mpg_private.team_leader_roster(p_series uuid,p_owner uuid)
returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',m.id,'name',m.display_name,'appointed',t.id is not null,
  'canAppoint',m.id=p_owner or mpg_private.team_leader_placed(m.id),
  'signInReady',app_private.has_member_account(m.id),
  'accountLinked',exists(select 1 from app_private.account_links a where a.member_id=m.id)
 ) order by m.display_name,m.id),'[]'::jsonb)
 from public.members m
 left join mpg_private.team_leaders t on t.member_id=m.id and t.series_id=p_series and t.ended_at is null
 where m.id=p_owner or t.id is not null or mpg_private.team_leader_placed(m.id)
$$;

create function mpg_private.team_leader_command(p_expected bigint,p_key uuid,p_action jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=app_private.current_member_id(); sid uuid:=mpg_private.live_series(); s mpg_private.series;
 target uuid; act text:=p_action->>'type'; receipt mpg_private.command_receipts; fp text; answer jsonb;
begin
 if sid is null or not mpg_private.is_bootstrap_owner(actor) or not mpg_private.allowed(sid,'view_schedule',actor)
  then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 if p_expected is null or p_expected<1 or p_key is null or
    (act is null or act not in ('team_leader_appoint','team_leader_remove')) or
    coalesce(p_action->>'memberId','') !~ '^[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$'
  then raise exception 'INVALID_COMMAND' using errcode='22023';end if;
 perform mpg_private.check_fields(p_action,array['type','memberId']);
 target:=(p_action->>'memberId')::uuid;
 select * into s from mpg_private.series where id=sid for update;
 if s.team_key is null or not s.enabled or app_private.current_member_id() is distinct from actor
   or not mpg_private.is_bootstrap_owner(actor) or not mpg_private.allowed(sid,'view_schedule',actor)
  then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 fp:=md5(jsonb_build_object('version',p_expected,'action',p_action)::text);
 select * into receipt from mpg_private.command_receipts where series_id=sid and actor_id=actor and command_key=p_key;
 if receipt.command_key is not null then
  if receipt.fingerprint<>fp then raise exception 'IDEMPOTENCY_MISMATCH' using errcode='22023';end if;
  return receipt.result;
 end if;
 if s.version<>p_expected then raise exception 'REVISION_CONFLICT' using errcode='40001';end if;
 if act='team_leader_appoint' then
  perform 1 from public.members where id=target for share;
  if not found or (target<>actor and not mpg_private.team_leader_placed(target))
   then raise exception 'PLACED_MEMBER_REQUIRED' using errcode='42501';end if;
  insert into mpg_private.team_leaders(series_id,member_id,appointed_by) values(sid,target,actor)
   on conflict(series_id,member_id) where ended_at is null do nothing;
 else
  update mpg_private.team_leaders set ended_at=clock_timestamp(),ended_by=actor
   where series_id=sid and member_id=target and ended_at is null;
 end if;
 update mpg_private.series set version=version+1 where id=sid;
 insert into mpg_private.audit_events(series_id,actor_id,action,version) values(sid,actor,act,s.version+1);
 answer:=jsonb_build_object('action',act,'version',s.version+1);
 insert into mpg_private.command_receipts(series_id,actor_id,command_key,fingerprint,result) values(sid,actor,p_key,fp,answer);
 return answer;
end $$;

-- Share the existing owner-only RPCs, keeping ordinary permission commands and legacy rosters intact.
do $patch$
declare definition text; updated text;
begin
 definition:=pg_get_functiondef('mpg_private.owner_access_command(bigint,uuid,jsonb)'::regprocedure);
 updated:=replace(definition,'begin'||chr(10)||' actor:=app_private.current_member_id();',
  'begin'||chr(10)||
  ' if p_action->>''type'' in (''team_leader_appoint'',''team_leader_remove'') then
   return mpg_private.team_leader_command(p_expected,p_key,p_action);
  end if;'||chr(10)||' actor:=app_private.current_member_id();');
 if updated=definition then raise exception 'Work Mission access entry point changed';end if;
 execute updated;
 definition:=pg_get_functiondef('mpg_private.owner_roster()'::regprocedure);
 updated:=replace(definition,' return result;', ' if exists(select 1 from mpg_private.series where id=sid and team_key is not null) then
  result:=result||jsonb_build_object(''teamLeaders'',mpg_private.team_leader_roster(sid,actor));
 end if;
 return result;');
 if updated=definition then raise exception 'Work Mission owner roster entry point changed';end if;
 execute updated;
end $patch$;

revoke all on function mpg_private.team_leader_placed(uuid),mpg_private.team_leader_roster(uuid,uuid),
 mpg_private.team_leader_command(bigint,uuid,jsonb) from public,anon,authenticated,service_role;
commit;
