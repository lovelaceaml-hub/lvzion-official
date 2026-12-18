begin;

-- Some isolated test stacks omit Contacts entirely.
do $contacts$ begin
 if to_regnamespace('contacts_private') is not null then
  execute $migration$

-- Little has its own agenda, alongside the existing Contacts and My Week reads.
create function contacts_private.little_agenda() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 a uuid:=contacts_private.actor();
begin
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'id',f.id,'title','Private Contacts activity','href','/modules/contacts','delivery_enabled',false
  ) order by f.due_at,f.id)
  from (
   select f.id,f.due_at from contacts_private.follow_ups f
   join contacts_private.records r on r.id=f.contact_id
   where r.owner_member_id=a and f.assigned_member_id=a and f.state='scheduled'
    and r.archived_at is null and not r.do_not_contact and r.lifecycle in ('new','active')
   order by f.due_at,f.id limit 100
  ) f
 ),'[]'::jsonb);
end$$;

create function contacts_private.little_command(p_id uuid,p_version bigint,p_request uuid,p_op text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 a uuid:=contacts_private.actor();
 record_owner uuid;
begin
 if p_op is null or p_op not in ('create','interact','log','schedule','complete','reschedule','cancel-followup') then
  raise exception using errcode='22023',message='Invalid Contacts command';
 end if;

 -- Ownership is fixed at creation. The normal command still checks current access and
 -- versions under its existing locks, and only creates a record under this member.
 select r.owner_member_id into record_owner from contacts_private.records r where r.id=p_id;
 if (p_op<>'create' or found) and record_owner is distinct from a then
  raise exception using errcode='42501',message='Contacts unavailable';
 end if;

 return contacts_private.command(p_id,p_version,p_request,p_op,p_data);
end$$;

create function public.contacts_little_agenda_r1() returns jsonb
language sql stable security invoker set search_path='' as $$
 select contacts_private.little_agenda()
$$;

create function public.contacts_little_command_r1(p_id uuid,p_version bigint,p_request uuid,p_op text,p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select contacts_private.little_command(p_id,p_version,p_request,p_op,p_data)
$$;

revoke execute on function contacts_private.little_agenda(),public.contacts_little_agenda_r1(),
 contacts_private.little_command(uuid,bigint,uuid,text,jsonb),
 public.contacts_little_command_r1(uuid,bigint,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function contacts_private.little_agenda(),public.contacts_little_agenda_r1(),
 contacts_private.little_command(uuid,bigint,uuid,text,jsonb),
 public.contacts_little_command_r1(uuid,bigint,uuid,text,jsonb) to authenticated;

$migration$;
 end if;
end $contacts$;

notify pgrst,'reload schema';
commit;
