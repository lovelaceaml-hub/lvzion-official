-- Preaching slice 2: the places directory (one app plan, Preaching tab). Notes: docs/preaching/README.md.
-- 1. Place kinds match the public places list Anthony reviews before it is loaded (pr-d03 a): grocery, discount
--    store, big store, home improvement, mall, shopping center, library, international market, plus campus, strip,
--    community and other.
-- 2. Favorites: a member stars places and regions; starred ones come first in the place picker. Private to them.
-- 3. Place requests: any placed member suggests a place; a manager adds it (with any edits) or declines with a
--    reason. The member gets a notice either way. Requests keep no history beyond their own row.
-- 4. preach_workspace gains 'favorites', 'requests' (the member's own: open ones and those decided in the last 90 days) and manage.requests (open ones).
--    The slice 1 reader is kept as preach_workspace_core and wrapped; later slices extend preach_workspace_more.
-- Data: starts empty. Hosted: apply only when the coordinator releases it, after 20261218220000_preaching_module.
-- Rollback: drop the two tables, the new handlers and preach_workspace, rename preach_workspace_core back, restore
-- the slice 1 kind check (only while no place uses a new kind).
begin;

alter table app_private.preach_places drop constraint preach_places_kind_check;
alter table app_private.preach_places add constraint preach_places_kind_check check(kind in
 ('grocery','discount','big-box','home-improvement','mall','shopping-center','library','international-market','campus','strip','community','other'));

create table app_private.preach_favorites(
 member_id uuid not null references public.members on delete cascade,
 place_id uuid references app_private.preach_places on delete cascade,
 region text check(region is null or (length(region) between 1 and 60)),
 created_at timestamptz not null default clock_timestamp(),
 check((place_id is null)<>(region is null))
);
create unique index preach_favorites_place on app_private.preach_favorites(member_id,place_id) where place_id is not null;
create unique index preach_favorites_region on app_private.preach_favorites(member_id,lower(region)) where region is not null;

create table app_private.preach_place_requests(
 id uuid primary key default gen_random_uuid(),
 version integer not null default 1 check(version>0),
 member_id uuid not null references public.members on delete restrict,
 label text not null check(length(label) between 2 and 120),
 region text not null default '' check(length(region)<=60),
 area text not null default '' check(length(area)<=80),
 address text not null default '' check(length(address)<=200),
 note text not null default '' check(length(note)<=600),
 status text not null default 'open' check(status in ('open','added','declined','withdrawn')),
 place_id uuid references app_private.preach_places on delete restrict,
 decided_by uuid references public.members on delete restrict,
 decided_at timestamptz,
 decline_reason text check(decline_reason is null or length(decline_reason) between 1 and 600),
 created_at timestamptz not null default clock_timestamp(),
 check((status='added')=(place_id is not null)),
 check((status='declined')=(decline_reason is not null))
);
create index preach_place_requests_open on app_private.preach_place_requests(created_at) where status='open';
create index preach_place_requests_member on app_private.preach_place_requests(member_id,created_at);

do $$ declare t text; begin
 foreach t in array array['preach_favorites','preach_place_requests'] loop
  execute format('alter table app_private.%I enable row level security',t);
  execute format('revoke all on app_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

create or replace function app_private.preach_place_fields(p jsonb) returns jsonb language plpgsql set search_path='' as $$
declare label text:=app_private.preach_words(p->'label',120,true);kind text;lim integer;begin
 if length(label)<2 then raise exception 'PR_INVALID' using errcode='22023';end if;
 if jsonb_typeof(p->'kind')<>'string' or p->>'kind' not in
  ('grocery','discount','big-box','home-improvement','mall','shopping-center','library','international-market','campus','strip','community','other')
  then raise exception 'PR_INVALID' using errcode='22023';end if;
 kind:=p->>'kind';
 if p->'teamLimit' is null or p->'teamLimit'='null'::jsonb then lim:=null;
 else lim:=app_private.preach_natural(p->'teamLimit');if lim not between 1 and 20 then raise exception 'PR_INVALID' using errcode='22023';end if;end if;
 return jsonb_build_object('label',label,'region',app_private.preach_words(p->'region',60,false),'area',app_private.preach_words(p->'area',80,false),
  'address',app_private.preach_words(p->'address',200,false),'kind',kind,'teamLimit',lim);
end $$;

-- Star or unstar a place. Returns the place id; the version is always 1 (a favorite has no history).
create function app_private.preach_act_favorite_place(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare pid uuid;begin
 perform app_private.preach_keys(p,array['placeId','on']);
 pid:=app_private.preach_uuid(p->'placeId');
 if jsonb_typeof(p->'on')<>'boolean' then raise exception 'PR_INVALID' using errcode='22023';end if;
 if p_check then return null;end if;
 if (p->>'on')::boolean then
  if not exists(select 1 from app_private.preach_places where id=pid and active) then raise exception 'PR_UNAVAILABLE' using errcode='23503';end if;
  insert into app_private.preach_favorites(member_id,place_id) values(a,pid) on conflict do nothing;
 else delete from app_private.preach_favorites where member_id=a and place_id=pid;end if;
 return jsonb_build_object('id',pid,'version',1);
end $$;
create function app_private.preach_act_favorite_region(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare r text;begin
 perform app_private.preach_keys(p,array['region','on']);
 r:=app_private.preach_words(p->'region',60,true);
 if jsonb_typeof(p->'on')<>'boolean' then raise exception 'PR_INVALID' using errcode='22023';end if;
 if p_check then return null;end if;
 if (p->>'on')::boolean then
  if not exists(select 1 from app_private.preach_places where active and lower(region)=lower(r)) then raise exception 'PR_UNAVAILABLE' using errcode='23503';end if;
  insert into app_private.preach_favorites(member_id,region) values(a,r) on conflict do nothing;
 else delete from app_private.preach_favorites where member_id=a and lower(region)=lower(r);end if;
 return jsonb_build_object('id',a,'version',1);
end $$;

-- A placed member suggests a place. At most 10 open requests each.
create function app_private.preach_act_request_add(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare id uuid:=gen_random_uuid();lbl text;begin
 perform app_private.preach_keys(p,array['label','region','area','address','note']);
 if (app_private.preach_placement(a)).id is null then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_check then return null;end if;
 lbl:=app_private.preach_words(p->'label',120,true);
 if length(lbl)<2 then raise exception 'PR_INVALID' using errcode='22023';end if;
 if (select count(*) from app_private.preach_place_requests where member_id=a and status='open')>=10 then raise exception 'PR_INVALID' using errcode='22023';end if;
 if exists(select 1 from app_private.preach_places where active and lower(btrim(label))=lower(lbl)) then raise exception 'PR_DUPLICATE' using errcode='23505';end if;
 insert into app_private.preach_place_requests(id,member_id,label,region,area,address,note)
  values(id,a,lbl,app_private.preach_words(p->'region',60,false),app_private.preach_words(p->'area',80,false),
   app_private.preach_words(p->'address',200,false),app_private.preach_words(p->'note',600,false));
 return jsonb_build_object('id',id,'version',1);
end $$;
create function app_private.preach_act_request_withdraw(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare r app_private.preach_place_requests;begin
 perform app_private.preach_keys(p,array['id','expected']);
 select * into r from app_private.preach_place_requests where id=app_private.preach_uuid(p->'id') for update;
 if r.id is null or r.member_id<>a then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_check then return null;end if;
 if r.status<>'open' or r.version<>app_private.preach_natural(p->'expected') then raise exception 'PR_STALE' using errcode='40001';end if;
 update app_private.preach_place_requests set status='withdrawn',decided_at=clock_timestamp(),version=r.version+1 where id=r.id;
 return jsonb_build_object('id',r.id,'version',r.version+1);
end $$;
-- A manager adds the place (the fields may be edited first) or declines with a reason the member sees.
create function app_private.preach_act_request_decide(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare r app_private.preach_place_requests;f jsonb;pid uuid:=gen_random_uuid();begin
 if p->>'decision'='add' then perform app_private.preach_keys(p,array['id','expected','decision','label','region','area','address','kind','teamLimit']);
 else perform app_private.preach_keys(p,array['id','expected','decision','reason']);end if;
 if not app_private.preach_manager(a) then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_check then return null;end if;
 select * into r from app_private.preach_place_requests where id=app_private.preach_uuid(p->'id') for update;
 if r.id is null or r.status<>'open' or r.version<>app_private.preach_natural(p->'expected') then raise exception 'PR_STALE' using errcode='40001';end if;
 if p->>'decision'='add' then
  f:=app_private.preach_place_fields(p);
  if exists(select 1 from app_private.preach_places where active and lower(btrim(label))=lower(f->>'label')) then raise exception 'PR_DUPLICATE' using errcode='23505';end if;
  insert into app_private.preach_places(id,label,region,area,address,kind,team_limit,created_by)
   values(pid,f->>'label',f->>'region',f->>'area',f->>'address',f->>'kind',(f->>'teamLimit')::integer,a);
  update app_private.preach_place_requests set status='added',place_id=pid,decided_by=a,decided_at=clock_timestamp(),version=r.version+1 where id=r.id;
 elsif p->>'decision'='decline' then
  update app_private.preach_place_requests set status='declined',decline_reason=app_private.preach_words(p->'reason',600,true),
   decided_by=a,decided_at=clock_timestamp(),version=r.version+1 where id=r.id;
 else raise exception 'PR_INVALID' using errcode='22023';end if;
 perform app_private.preach_notice(r.member_id,'preach:request:'||r.id,false);
 return jsonb_build_object('id',r.id,'version',r.version+1);
end $$;

insert into app_private.preach_actions values
 ('favorite.place','preach_act_favorite_place'),('favorite.region','preach_act_favorite_region'),
 ('request.add','preach_act_request_add'),('request.withdraw','preach_act_request_withdraw'),('request.decide','preach_act_request_decide');

-- Reading: wrap the slice 1 reader and add this slice's parts. Later slices replace preach_workspace_more.
alter function app_private.preach_workspace(date) rename to preach_workspace_core;
create function app_private.preach_request_json(r app_private.preach_place_requests) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',r.id,'version',r.version,'label',r.label,'region',r.region,'area',r.area,'address',r.address,'note',r.note,
  'status',r.status,'reason',r.decline_reason,'createdAt',r.created_at,'decidedAt',r.decided_at,'placeId',r.place_id) $$;
create function app_private.preach_workspace_more(a uuid,p_week date,mgr boolean) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object(
  'favorites',jsonb_build_object(
   'places',coalesce((select jsonb_agg(f.place_id order by f.created_at) from app_private.preach_favorites f join app_private.preach_places pl on pl.id=f.place_id and pl.active where f.member_id=a),'[]'::jsonb),
   'regions',coalesce((select jsonb_agg(f.region order by f.created_at) from app_private.preach_favorites f where f.member_id=a and f.region is not null),'[]'::jsonb)),
  'requests',coalesce((select jsonb_agg(app_private.preach_request_json(r) order by r.created_at desc) from (
    select * from app_private.preach_place_requests r where r.member_id=a and (r.status='open' or coalesce(r.decided_at,r.created_at)>now()-interval '90 days') order by r.created_at desc limit 30) r),'[]'::jsonb),
  'manageRequests',case when mgr then coalesce((select jsonb_agg(app_private.preach_request_json(r)||jsonb_build_object('from',app_private.preach_name(r.member_id)) order by r.created_at)
    from (select * from app_private.preach_place_requests r where r.status='open' order by r.created_at limit 100) r),'[]'::jsonb) end) $$;
create function app_private.preach_workspace(p_week date) returns jsonb language plpgsql security definer set search_path='' as $$
declare base jsonb;more jsonb;a uuid;begin
 base:=app_private.preach_workspace_core(p_week);
 a:=(base->'me'->>'id')::uuid;
 more:=app_private.preach_workspace_more(a,p_week,(base->'me'->>'manager')::boolean);
 if base->'manage' is not null and base->'manage'<>'null'::jsonb then base:=jsonb_set(base,'{manage,requests}',coalesce(more->'manageRequests','[]'::jsonb));end if;
 return base||(more-'manageRequests');
end $$;

do $$ declare f record; begin
 for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='app_private' and p.proname like 'preach\_%' loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f.sig);
 end loop;
end $$;
grant execute on function app_private.preach_workspace(date),app_private.preach_command(text,jsonb,uuid) to authenticated;

notify pgrst,'reload schema';
commit;
