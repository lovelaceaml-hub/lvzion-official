-- The owner's Studio workbench: drafts, named versions and change requests for the app's look and behaviour.
-- A proposal store only. Nothing here changes a page, a setting or a member record. Only the owner can read or write
-- it, through the three functions below. A draft can be saved again. A version or a request never changes once saved.
begin;

create table app_private.studio_items(
 id uuid primary key,
 kind text not null check (kind in ('draft','version','request')),
 title text not null check (char_length(btrim(title)) between 1 and 200),
 body jsonb not null check (jsonb_typeof(body)='object' and octet_length(body::text)<=131072),
 created_at timestamptz not null default statement_timestamp(),
 updated_at timestamptz not null default statement_timestamp(),
 archived_at timestamptz
);
alter table app_private.studio_items enable row level security;
revoke all on table app_private.studio_items from public,anon,authenticated,service_role;

create function app_private.studio_require_owner() returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if app_private.is_owner(app_private.current_member_id()) is not true then
  raise exception 'Owner required' using errcode='42501';
 end if;
end
$$;

create function public.studio_workbench() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform app_private.studio_require_owner();
 return (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'kind',i.kind,'title',i.title,'body',i.body,
   'createdAt',i.created_at,'updatedAt',i.updated_at,'archived',i.archived_at is not null)
   order by i.updated_at desc,i.id),'[]'::jsonb) from app_private.studio_items i);
end
$$;

create function public.studio_workbench_save(p_id uuid,p_kind text,p_title text,p_body jsonb) returns timestamptz
language plpgsql volatile security definer set search_path='' as $$
declare
 found_kind text;
 saved timestamptz;
begin
 perform app_private.studio_require_owner();
 if p_id is null or p_kind is null or p_title is null or p_body is null then
  raise exception 'Incomplete' using errcode='22023';
 end if;
 select kind into found_kind from app_private.studio_items where id=p_id for update;
 if found_kind is null then
  if (select count(*) from app_private.studio_items)>=2000 then raise exception 'Studio is full' using errcode='54000'; end if;
  insert into app_private.studio_items(id,kind,title,body) values (p_id,p_kind,btrim(p_title),p_body) returning updated_at into saved;
 elsif found_kind='draft' and p_kind='draft' then
  update app_private.studio_items set title=btrim(p_title),body=p_body,updated_at=statement_timestamp()
  where id=p_id returning updated_at into saved;
 else
  raise exception 'A saved version does not change' using errcode='23505';
 end if;
 return saved;
end
$$;

create function public.studio_workbench_archive(p_id uuid,p_archived boolean) returns boolean
language plpgsql volatile security definer set search_path='' as $$
begin
 perform app_private.studio_require_owner();
 update app_private.studio_items set archived_at=case when p_archived then statement_timestamp() end where id=p_id;
 return found;
end
$$;

revoke all on function app_private.studio_require_owner() from public,anon,authenticated,service_role;
revoke all on function public.studio_workbench() from public,anon,authenticated,service_role;
revoke all on function public.studio_workbench_save(uuid,text,text,jsonb) from public,anon,authenticated,service_role;
revoke all on function public.studio_workbench_archive(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.studio_workbench() to authenticated;
grant execute on function public.studio_workbench_save(uuid,text,text,jsonb) to authenticated;
grant execute on function public.studio_workbench_archive(uuid,boolean) to authenticated;
commit;
