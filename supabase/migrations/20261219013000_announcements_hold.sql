-- Announcements: bad-language hold for notices that reach outside screens (one app plan an-f08, an-p06).
-- A notice for everyone that a manager switches to "Also show publicly" or "Show on the church TV" passes the
-- shared public-page kit word list (app_private.public_text_needs_hold, from 20261218213000_mothers_love.sql).
-- A match HOLDS it off the widget feed and the TV list until a manager releases it; it never blocks, and members
-- in the app still read it (members-only notices are never held). The TV is held too, because visitors see it.
-- No AI reads anything. Rollback: drop the trigger, app_private.announcements_hold(), the release functions, then
-- recreate the workspace, public_announcements and tv_announcements functions from 20261218204700 and drop the
-- added columns.
begin;

alter table app_private.announcements
 add column public_review text not null default 'clear' check(public_review in ('clear','held')),
 add column reviewed_by uuid references public.members on delete restrict,
 add column reviewed_at timestamptz;

-- Every new row and every switch to public or TV is checked in the database, whatever path wrote it.
create function app_private.announcements_hold() returns trigger language plpgsql set search_path='' as $$
begin
 if (new.public or new.on_tv) and (tg_op='INSERT' or not (old.public or old.on_tv)) then
  new.public_review:=case when app_private.public_text_needs_hold(concat_ws(E'\n',new.title,new.body,new.link)) then 'held' else 'clear' end;
  new.reviewed_by:=null;new.reviewed_at:=null;
 end if;
 return new;
end $$;
create trigger announcements_hold before insert or update of public,on_tv on app_private.announcements
 for each row execute function app_private.announcements_hold();

create or replace function app_private.announcements_workspace() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();m uuid:=app_private.announcements_module_id();manager boolean;today date;
 groups jsonb;departments jsonb;
begin
 if a is null or not app_private.module_allowed(a,m) then raise exception 'Announcements are not available.' using errcode='42501';end if;
 manager:=app_private.module_manager(a,m);today:=app_private.announcements_today();
 -- The groups and units this member may post to (all active ones for a manager, their own groups for a leader).
 select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'units',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'name',u.name) order by u.name)
   from public.church_units u where u.group_id=g.id and u.is_active),'[]'::jsonb)) order by c.sort_order,c.name,g.name),'[]'::jsonb) into groups
  from public.church_groups g join public.age_categories c on c.id=g.age_category_id
  where g.is_active and c.is_active and (manager or app_private.actor_has(a,'group_leader',g.id));
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',d.name) order by d.name),'[]'::jsonb) into departments
  from public.departments d where manager and d.is_active;
 return jsonb_build_object('today',to_char(today,'YYYY-MM-DD'),'canPost',manager or jsonb_array_length(groups)>0,'canPostEveryone',manager,
  'groups',groups,'departments',departments,
  'items',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'body',x.body,'link',x.link,'public',x.public,'onTv',x.on_tv,
    'pinned',x.pinned,'held',x.public_review='held' and (manager or x.author_id=a),'startsOn',to_char(x.starts_on,'YYYY-MM-DD'),'endsOn',to_char(x.ends_on,'YYYY-MM-DD'),'createdAt',x.created_at,
    'audience',jsonb_build_object('kind',x.audience,'id',coalesce(x.group_id,x.unit_id,x.department_id),'name',x.target_name),
    'canRemove',manager or x.author_id=a,'canPin',manager or x.author_id=a)
    order by x.upcoming,x.pinned desc,x.created_at desc)
   from (select n.*,(n.starts_on is not null and n.starts_on>today) upcoming,
     case n.audience when 'group' then (select g.name from public.church_groups g where g.id=n.group_id)
      when 'unit' then (select u.name from public.church_units u where u.id=n.unit_id)
      when 'department' then (select d.name from public.departments d where d.id=n.department_id) end target_name
    from app_private.announcements n where n.removed_at is null and (n.ends_on is null or n.ends_on>=today)
     and app_private.announcement_visible(a,manager,n.audience,n.group_id,n.unit_id,n.department_id,n.author_id)
     -- A notice written ahead shows only to the people who look after it until its first day.
     and (n.starts_on is null or n.starts_on<=today or manager or n.author_id=a)
    order by (n.starts_on is not null and n.starts_on>today),n.pinned desc,n.created_at desc limit 80) x),'[]'::jsonb));
end $$;


-- A manager releases a held notice to the widget feed and the TV list. Idempotent by requestId.
create function app_private.announcements_release(p_command jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();m uuid:=app_private.announcements_module_id();req uuid;target uuid;result jsonb;done uuid;
begin
 if a is null or not app_private.module_manager(a,m) then raise exception 'Only an announcements manager can do that.' using errcode='42501';end if;
 begin req:=(p_command->>'requestId')::uuid;target:=(p_command->>'id')::uuid;exception when others then raise exception 'ANN_INVALID' using errcode='22023';end;
 if req is null or target is null or p_command->>'op' is distinct from 'release' then raise exception 'ANN_INVALID' using errcode='22023';end if;
 select r.result into result from app_private.announcement_receipts r where r.actor_id=a and r.request_id=req;
 if found then return result;end if;
 update app_private.announcements set public_review='clear',reviewed_by=a,reviewed_at=clock_timestamp()
  where id=target and removed_at is null and public_review='held' returning id into done;
 if done is null then raise exception 'ANN_NOT_FOUND' using errcode='P0002';end if;
 result:=jsonb_build_object('ok',true,'id',done);
 insert into app_private.announcement_receipts(actor_id,request_id,result) values(a,req,result);
 return result;
end $$;
create function public.announcements_release(p_command jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.announcements_release(p_command)$$;

create or replace function app_private.public_announcements() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('today',to_char(app_private.announcements_today(),'YYYY-MM-DD'),
  'items',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'body',x.body,'link',x.link,
    'endsOn',to_char(x.ends_on,'YYYY-MM-DD'),'postedAt',x.created_at) order by x.pinned desc,x.created_at desc)
   from (select * from app_private.announcements where removed_at is null and public and audience='everyone' and public_review='clear'
    and (starts_on is null or starts_on<=app_private.announcements_today())
    and (ends_on is null or ends_on>=app_private.announcements_today()) order by pinned desc,created_at desc limit 20) x),'[]'::jsonb))
$$;
create or replace function app_private.tv_announcements() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('today',to_char(app_private.announcements_today(),'YYYY-MM-DD'),
  'items',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'body',x.body,'link',x.link,
    'endsOn',to_char(x.ends_on,'YYYY-MM-DD'),'postedAt',x.created_at) order by x.pinned desc,x.created_at desc)
   from (select * from app_private.announcements where removed_at is null and on_tv and audience='everyone' and public_review='clear'
    and (starts_on is null or starts_on<=app_private.announcements_today())
    and (ends_on is null or ends_on>=app_private.announcements_today()) order by pinned desc,created_at desc limit 20) x),'[]'::jsonb))
$$;

revoke all on function app_private.announcements_hold(),app_private.announcements_release(jsonb),public.announcements_release(jsonb) from public,anon,authenticated,service_role;
grant execute on function app_private.announcements_release(jsonb),public.announcements_release(jsonb) to authenticated;
commit;
