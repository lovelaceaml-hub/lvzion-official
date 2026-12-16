-- Announcements: short church notices that managers post and every signed-in member reads, plus a
-- read-only public feed of the ones marked for phone widgets. Requested by Anthony on 2026-12-16
-- (iPhone Home Screen widgets thread). Starts empty: no announcements are seeded.
-- Rollback (only while no real announcements exist): drop the public and app_private announcements_*
-- functions and app_private.announcements, then retire the module row (status='retired').
begin;

create table app_private.announcements(
 id uuid primary key default gen_random_uuid(),
 title text not null check(length(btrim(title)) between 1 and 120 and title !~ '[[:cntrl:]]'),
 body text check(body is null or length(btrim(body)) between 1 and 1000),
 link text check(link is null or (length(link)<=500 and link ~ '^https://[^[:space:]]+$')),
 public boolean not null default true,
 ends_on date,
 author_id uuid not null references public.members on delete restrict,
 created_at timestamptz not null default clock_timestamp(),
 removed_at timestamptz,
 removed_by uuid references public.members on delete restrict
);
create index announcements_current_idx on app_private.announcements(created_at desc) where removed_at is null;
revoke all on app_private.announcements from public,anon,authenticated,service_role;

create table app_private.announcement_receipts(
 actor_id uuid not null references public.members on delete restrict,request_id uuid not null,
 result jsonb not null,created_at timestamptz not null default clock_timestamp(),
 primary key(actor_id,request_id)
);
revoke all on app_private.announcement_receipts from public,anon,authenticated,service_role;
alter table app_private.announcements enable row level security;
alter table app_private.announcement_receipts enable row level security;

-- Catalog registration: open to every signed-in member under the October 24, 2026 access decisions.
insert into app_private.app_modules(module_key,display_name,short_name,description,accent,route_path,status,approved_at,approved_by)
 values('announcements','Announcements','News','Church announcements for every member.','#5b5b66','/modules/announcements','approved',clock_timestamp(),
 (select l.member_id from app_private.bootstrap_receipts b join app_private.account_links l on l.auth_user_id=b.auth_user_id where l.enabled and l.technical_enabled limit 1));

create function app_private.announcements_module_id() returns uuid language sql stable set search_path='' as $$
 select id from app_private.app_modules where module_key='announcements'
$$;
-- The church's calendar day: an announcement shows through its last day in Las Vegas.
create function app_private.announcements_today() returns date language sql stable set search_path='' as $$
 select (now() at time zone 'America/Los_Angeles')::date
$$;

create function app_private.announcements_workspace() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();m uuid:=app_private.announcements_module_id();manager boolean;
begin
 if a is null or not app_private.module_allowed(a,m) then raise exception 'Announcements are not available.' using errcode='42501';end if;
 manager:=app_private.module_manager(a,m);
 return jsonb_build_object('today',to_char(app_private.announcements_today(),'YYYY-MM-DD'),'canPost',manager,
  'items',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'body',x.body,'link',x.link,'public',x.public,
    'endsOn',to_char(x.ends_on,'YYYY-MM-DD'),'createdAt',x.created_at,'canRemove',manager) order by x.created_at desc)
   from (select * from app_private.announcements where removed_at is null
    and (ends_on is null or ends_on>=app_private.announcements_today()) order by created_at desc limit 50) x),'[]'::jsonb));
end $$;

create function app_private.announcements_command(p_command jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();m uuid:=app_private.announcements_module_id();
 op text:=p_command->>'op';req uuid;result jsonb;new_id uuid;target uuid;
begin
 if a is null or not app_private.module_manager(a,m) then raise exception 'Only an announcements manager can do that.' using errcode='42501';end if;
 begin req:=(p_command->>'requestId')::uuid;exception when others then raise exception 'ANN_INVALID' using errcode='22023';end;
 if req is null then raise exception 'ANN_INVALID' using errcode='22023';end if;
 select r.result into result from app_private.announcement_receipts r where r.actor_id=a and r.request_id=req;
 if found then return result;end if;
 if op='post' then
  if jsonb_typeof(p_command->'public')<>'boolean' then raise exception 'ANN_INVALID' using errcode='22023';end if;
  insert into app_private.announcements(title,body,link,public,ends_on,author_id)
   values(btrim(p_command->>'title'),nullif(btrim(coalesce(p_command->>'body','')),''),nullif(btrim(coalesce(p_command->>'link','')),''),
    (p_command->>'public')::boolean,(p_command->>'endsOn')::date,a)
   returning id into new_id;
  result:=jsonb_build_object('ok',true,'id',new_id);
 elsif op='remove' then
  begin target:=(p_command->>'id')::uuid;exception when others then raise exception 'ANN_INVALID' using errcode='22023';end;
  update app_private.announcements set removed_at=clock_timestamp(),removed_by=a where id=target and removed_at is null returning id into new_id;
  if new_id is null then raise exception 'ANN_NOT_FOUND' using errcode='P0002';end if;
  result:=jsonb_build_object('ok',true,'id',new_id);
 else
  raise exception 'ANN_INVALID' using errcode='22023';
 end if;
 insert into app_private.announcement_receipts(actor_id,request_id,result) values(a,req,result);
 return result;
end $$;

-- The public feed for phone widgets: only current announcements marked public, newest first, with no
-- author or member detail. Called by the server with its trusted key; not open to browsers directly.
create function app_private.public_announcements() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('today',to_char(app_private.announcements_today(),'YYYY-MM-DD'),
  'items',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'body',x.body,'link',x.link,
    'endsOn',to_char(x.ends_on,'YYYY-MM-DD'),'postedAt',x.created_at) order by x.created_at desc)
   from (select * from app_private.announcements where removed_at is null and public
    and (ends_on is null or ends_on>=app_private.announcements_today()) order by created_at desc limit 20) x),'[]'::jsonb))
$$;

create function public.announcements_workspace() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.announcements_workspace()$$;
create function public.announcements_command(p_command jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.announcements_command(p_command)$$;
create function public.public_announcements() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.public_announcements()$$;

revoke all on function app_private.announcements_module_id(),app_private.announcements_today(),app_private.announcements_workspace(),
 app_private.announcements_command(jsonb),app_private.public_announcements() from public,anon,authenticated,service_role;
revoke all on function public.announcements_workspace(),public.announcements_command(jsonb),public.public_announcements() from public,anon,authenticated,service_role;
grant execute on function app_private.announcements_workspace(),app_private.announcements_command(jsonb) to authenticated;
grant execute on function public.announcements_workspace(),public.announcements_command(jsonb) to authenticated;
grant execute on function app_private.public_announcements(),public.public_announcements() to service_role;
commit;
