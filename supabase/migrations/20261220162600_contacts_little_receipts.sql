begin;

-- Some isolated test stacks omit Contacts entirely.
do $contacts$ begin
 if to_regnamespace('contacts_private') is not null then
  execute $migration$

-- A step keeps its assignee after completion or cancellation. Rescheduling closes it
-- and creates a new step. Keep the original step eligible for an exact receipt lookup.
create function contacts_private.little_owns_step(p_actor uuid,p_id uuid,p_data jsonb)
returns boolean language sql stable set search_path='' as $$
 select exists(
  select 1 from contacts_private.follow_ups f
  where f.id=case when p_data->>'target' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
               then (p_data->>'target')::uuid end
   and f.contact_id=p_id and f.assigned_member_id=p_actor
 )
$$;

create or replace function contacts_private.little_command(p_id uuid,p_version bigint,p_request uuid,p_op text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 a uuid:=contacts_private.actor();
 record_owner uuid;
begin
 if p_op is null or p_op not in ('create','interact','log','schedule','complete','reschedule','cancel-followup') then
  raise exception using errcode='22023',message='Invalid Contacts command';
 end if;

 -- Ownership and step assignment are fixed for each id. The normal command checks
 -- current access, versions and step state under its existing locks.
 select r.owner_member_id into record_owner from contacts_private.records r where r.id=p_id;
 if (p_op<>'create' or found) and record_owner is distinct from a then
  raise exception using errcode='42501',message='Contacts unavailable';
 end if;
 if p_op in ('complete','reschedule','cancel-followup') and not contacts_private.little_owns_step(a,p_id,p_data) then
  raise exception using errcode='42501',message='Contacts unavailable';
 end if;

 return contacts_private.command(p_id,p_version,p_request,p_op,p_data);
end$$;

create function contacts_private.little_receipt(p_id uuid,p_version bigint,p_request uuid,p_op text,p_data jsonb)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare
 a uuid:=contacts_private.actor();
begin
 if p_id is null or p_request is null or p_version is null or p_version<0 or
    p_op is null or p_op not in ('create','interact','log','schedule','complete','reschedule','cancel-followup') or
    jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>4096 then
  return false;
 end if;
 if p_op in ('complete','reschedule','cancel-followup') and not contacts_private.little_owns_step(a,p_id,p_data) then
  return false;
 end if;

 -- Match the canonical request digest used by contacts_private.command. The
 -- assistant supplies the exact arguments from its approved action.
 return exists(
  select 1 from contacts_private.command_receipts c
  join contacts_private.records r on r.id=c.contact_id
  where c.actor_member_id=a and c.request_id=p_request and c.contact_id=p_id
   and r.owner_member_id=a
   and c.payload_digest=encode(sha256(convert_to(
    jsonb_build_object('id',p_id,'version',p_version,'op',p_op,'data',p_data)::text,'UTF8'
   )),'hex')
 );
end$$;

create function public.contacts_little_receipt_r1(p_id uuid,p_version bigint,p_request uuid,p_op text,p_data jsonb)
returns boolean language sql stable security invoker set search_path='' as $$
 select contacts_private.little_receipt(p_id,p_version,p_request,p_op,p_data)
$$;

revoke execute on function contacts_private.little_owns_step(uuid,uuid,jsonb),
 contacts_private.little_receipt(uuid,bigint,uuid,text,jsonb),
 public.contacts_little_receipt_r1(uuid,bigint,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function contacts_private.little_receipt(uuid,bigint,uuid,text,jsonb),
 public.contacts_little_receipt_r1(uuid,bigint,uuid,text,jsonb) to authenticated;

$migration$;
 end if;
end $contacts$;

notify pgrst,'reload schema';
commit;
