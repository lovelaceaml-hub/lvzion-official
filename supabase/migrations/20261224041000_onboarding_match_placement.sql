-- Give authenticated Match list verifiers the current placement category for advisory hints.
begin;

create or replace function public.onboarding_drive(p_source text default 'worship-duty') returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=app_private.organization_member_id();approval app_private.onboarding_match_approvals%rowtype;
begin
 if not app_private.onboarding_verifier(actor) then raise exception 'Not authorized' using errcode='42501';end if;
 if p_source is distinct from 'worship-duty' then raise exception 'Unknown list' using errcode='22023';end if;
 select * into approval from app_private.onboarding_match_approvals a where a.source=p_source and a.withdrawn_at is null;
 return jsonb_build_object(
  'source',p_source,
  'owner',app_private.is_owner(actor),
  'rows',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.source_name,'state',o.state,'version',o.version,
    'note',o.note,'decidedAt',o.decided_at,'decidedBy',(select d.display_name from public.members d where d.id=o.decided_by),
    'suggestedId',o.suggested_member,'memberId',o.member_id,
    'sharedRecord',o.member_id is not null and exists(select 1 from app_private.onboarding_matches x
      where x.source=o.source and x.member_id=o.member_id and x.id<>o.id))
   order by case o.state when 'exception' then 0 when 'open' then 1 when 'confirmed' then 2 else 3 end,o.name_key)
   from app_private.onboarding_matches o where o.source=p_source),'[]'::jsonb),
  -- Names and places only; never contacts. Inactive records are left out of the picker.
  'members',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.display_name,'status',m.status,
    'place',app_private.onboarding_place(m.id),'hasLogin',app_private.has_member_account(m.id),
    'placementCategory',placement.category) order by m.display_name)
   from public.members m
   left join lateral (
    select a.name category from public.member_placements p
    join public.church_groups g on g.id=p.group_id and g.is_active
    join public.age_categories a on a.id=g.age_category_id and a.is_active
    where p.member_id=m.id and p.ended_at is null and p.started_at<=now()
      and (p.unit_id is null or exists(
       select 1 from public.church_units u where u.id=p.unit_id and u.group_id=g.id and u.is_active))
    limit 1
   ) placement on true
   where m.status in ('active','intake')),'[]'::jsonb),
  'approval',case when approval.id is null then null else jsonb_build_object('approvedAt',approval.approved_at,
   'approvedBy',(select d.display_name from public.members d where d.id=approval.approved_by),'rows',approval.row_count,
   'current',approval.list_digest=app_private.onboarding_digest(p_source)) end,
  'readiness',jsonb_build_object(
   'activeMembers',(select count(*) from public.members m where m.status='active'),
   'withLogin',(select count(*) from public.members m where m.status='active' and app_private.has_member_account(m.id)),
   'placed',(select count(*) from public.members m where m.status='active' and exists(select 1 from public.member_placements p
     where p.member_id=m.id and p.ended_at is null and p.started_at<=now())),
   'openInvitations',(select count(*) from app_private.invitations i join public.members m on m.id=i.member_id
     where m.status='active' and i.consumed_at is null and i.revoked_at is null and i.expires_at>now()),
   'unassigned',(select count(*) from public.members m where m.status='intake'),
   'rows',(select count(*) from app_private.onboarding_matches o where o.source=p_source),
   'open',(select count(*) from app_private.onboarding_matches o where o.source=p_source and o.state='open'),
   'exceptions',(select count(*) from app_private.onboarding_matches o where o.source=p_source and o.state='exception'),
   'confirmed',(select count(*) from app_private.onboarding_matches o where o.source=p_source and o.state='confirmed'),
   'skipped',(select count(*) from app_private.onboarding_matches o where o.source=p_source and o.state='skipped'),
   'confirmedWithLogin',(select count(distinct o.member_id) from app_private.onboarding_matches o
     where o.source=p_source and o.state='confirmed' and app_private.has_member_account(o.member_id)),
   'confirmedMembers',(select count(distinct o.member_id) from app_private.onboarding_matches o
     where o.source=p_source and o.state='confirmed')));
end $$;

commit;
