-- Owner-only preview. Final attachment stays on the audited, service-role-only path.
begin;
create function public.worship_roster_match_review(p_match_id uuid, p_expected_version integer)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
 actor uuid;
 picked app_private.onboarding_matches;
 approval app_private.onboarding_match_approvals;
 cutoff timestamptz;
 historical integer;
 upcoming integer;
 attached integer;
 preview jsonb;
 result text;
begin
 perform pg_advisory_xact_lock(741085);
 actor:=app_private.organization_member_id();
 if not coalesce(app_private.is_owner(actor),false) then
  raise exception 'Not authorized' using errcode='42501';
 end if;

 select * into picked from app_private.onboarding_matches
 where id=p_match_id and source='worship-duty' and state='confirmed';
 if not found or picked.version is distinct from p_expected_version then
  raise exception 'The confirmed match changed. Review it again.' using errcode='40001';
 end if;

 cutoff:=clock_timestamp();
 select count(*) filter (where h.attached_at is null and s.begins_at<=cutoff),
        count(*) filter (where h.attached_at is null and s.begins_at>cutoff),
        count(*) filter (where h.attached_member_id=picked.member_id)
 into historical,upcoming,attached
 from app_private.worship_roster_holds h
 join app_private.worship_services s on s.id=h.service_id
 where h.match_key=picked.name_key;

 if exists(select 1 from app_private.worship_roster_holds h
           where h.match_key=picked.name_key and h.attached_member_id<>picked.member_id) then
  result:='different-member';
 elsif historical+upcoming=0 then
  result:='nothing-to-attach';
 else
  select * into approval from app_private.onboarding_match_approvals
  where source='worship-duty' and withdrawn_at is null;
  if not found then
   result:='list-approval';
  elsif approval.list_digest is distinct from app_private.onboarding_digest('worship-duty')
     or not app_private.is_owner(approval.approved_by) then
   result:='renew-approval';
  elsif not app_private.module_allowed(approval.approved_by,app_private.worship_module_id()) then
   result:='module-unavailable';
  else
   begin
    -- The existing transaction checks every slot and rolls back its assignments and notices.
    preview:=app_private.worship_roster_hold_attach(picked.id,picked.version,true);
    historical:=(preview->>'pastAttached')::integer;
    upcoming:=(preview->>'upcomingAttached')::integer;
    attached:=(preview->>'alreadyAttached')::integer;
    result:='preview-passed';
   exception when check_violation then
    result:=case sqlerrm
     when 'The legacy service is no longer published.' then 'service-unpublished'
     when 'The verified member already serves at an overlapping service.' then 'upcoming-overlap'
     when 'Active, qualified department member required' then 'upcoming-eligibility'
     when 'Member unavailable for this service' then 'upcoming-availability'
     when 'Conflicting assignment' then 'upcoming-conflict'
     else 'slot-conflict'
    end;
   end;
  end if;
 end if;

 return jsonb_build_object('historical',historical,'upcoming',upcoming,'previouslyAttached',attached,'result',result);
end $$;

revoke all on function public.worship_roster_match_review(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.worship_roster_match_review(uuid,integer) to authenticated;
commit;
