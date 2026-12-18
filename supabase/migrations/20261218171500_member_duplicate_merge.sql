-- Roster check and duplicate merge, Phase 0 of the one app plan (ac-p03 and ac-p05; coordinator go-ahead 2026-12-18).
-- Additive. Needs 20261218020000_accounts_onboarding_drive. Nothing changes until someone with organization
-- authority (pastoral staff, member administrators) or the owner merges a pair in Manage › Duplicates.
-- 1. member_duplicates(): the roster check on the existing records. Counts, plus pairs of active or unassigned
--    records that share a name, a private email or a phone number. Contacts are compared here and never returned.
-- 2. member_merge_command(): merge one record into another, or undo a merge. A merge is narrow on purpose: it
--    moves the login, the private contacts (when the kept record has none), match list rows and Healing Concert
--    tickets and registrations (many signups came through the concert); ends the
--    duplicate's current placement and open invitations; marks a pending signup as reviewed; and sets the
--    duplicate to inactive. History (audit, receipts, past placements, invitations, signup names) stays on the
--    duplicate. A duplicate that already has its own entries anywhere else in the app is refused, so nothing is
--    rewritten by guesswork. Every merge records what it moved, and undo puts each piece back.
-- Rollback: redeploy the earlier app build (it ignores these). Undo any live merge in the app first.
begin;

create table if not exists app_private.member_merges(
 id uuid primary key default gen_random_uuid(),
 kept_member uuid not null references public.members on delete restrict,
 merged_member uuid not null references public.members on delete restrict,
 reason text not null check(length(btrim(reason)) between 5 and 300),
 moved jsonb not null,
 merged_by uuid not null references public.members on delete restrict,
 merged_at timestamptz not null default clock_timestamp(),
 undone_by uuid references public.members on delete restrict,
 undone_at timestamptz,
 undo_reason text check(undo_reason is null or length(btrim(undo_reason)) between 5 and 300),
 check(kept_member<>merged_member),
 check((undone_at is null)=(undone_by is null) and (undone_at is null)=(undo_reason is null))
);
create unique index if not exists member_merges_one_live on app_private.member_merges(merged_member) where undone_at is null;
create index if not exists member_merges_kept on app_private.member_merges(kept_member) where undone_at is null;
alter table app_private.member_merges enable row level security;
revoke all on app_private.member_merges from public,anon,authenticated,service_role;

create or replace function app_private.merge_reviewer(p_actor uuid) returns boolean
 language sql stable set search_path='' as $$
 select p_actor is not null and (app_private.is_owner(p_actor) or app_private.org_authority(p_actor))
$$;
create or replace function app_private.merge_phone_key(p text) returns text
 language sql immutable set search_path='' as $$
 select case when length(d)>=7 then right(d,10) end from (select regexp_replace(coalesce(p,''),'\D','','g') d) x
$$;
-- Tables where the duplicate's own entries would have to be rewritten to merge. Anything listed in the
-- exceptions below is handled by the merge itself or is history that stays where it is.
create or replace function app_private.merge_blockers(p_member uuid) returns text[]
 language plpgsql stable set search_path='' as $$
declare r record;hit boolean;out_list text[]:='{}';
begin
 for r in
  select distinct c.conrelid::regclass::text rel,a.attname col
  from pg_constraint c
  cross join lateral unnest(c.conkey,c.confkey) k(src,dst)
  join pg_attribute a on a.attrelid=c.conrelid and a.attnum=k.src
  join pg_attribute t on t.attrelid=c.confrelid and t.attnum=k.dst and t.attname='id'
  where c.contype='f' and c.confrelid='public.members'::regclass
   and c.conrelid::regclass::text not in ('app_private.audit_events','app_private.command_receipts','app_private.member_signup_names',
    'app_private.self_service_enrollments','app_private.invitations','app_private.account_links','app_private.member_private_contacts',
    'app_private.onboarding_matches','app_private.onboarding_match_approvals','app_private.member_merges',
    'public.member_placements','app_private.role_assignments','app_private.access_requests','app_private.transfer_requests',
    'app_private.concert_tickets','app_private.concert_invites','app_private.concert_registration_intake')
 loop
  execute format('select exists(select 1 from %s where %I=$1)',r.rel,r.col) into hit using p_member;
  if hit and not r.rel=any(out_list) then out_list:=out_list||r.rel;end if;
 end loop;
 return out_list;
end $$;
revoke all on function app_private.merge_reviewer(uuid),app_private.merge_phone_key(text),app_private.merge_blockers(uuid)
 from public,anon,authenticated,service_role;

-- The roster check. Organization authority and the owner only.
create or replace function public.member_duplicates() returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=app_private.organization_member_id();
begin
 if not app_private.merge_reviewer(actor) then raise exception 'Not authorized' using errcode='42501';end if;
 return (with m as (
   select x.id,x.display_name,x.status,app_private.onboarding_name_key(x.display_name) name_key,
    nullif(lower(btrim(c.email)),'') email_key,app_private.merge_phone_key(c.phone) phone_key,
    app_private.has_member_account(x.id) has_login,app_private.onboarding_place(x.id) place
   from public.members x left join app_private.member_private_contacts c on c.member_id=x.id
   where x.status in ('active','intake')),
  p as (
   select a.id a_id,b.id b_id,
    array_remove(array[case when a.name_key=b.name_key then 'name' end,
     case when a.email_key=b.email_key then 'email' end,
     case when a.phone_key=b.phone_key then 'phone' end],null) reasons
   from m a join m b on a.id<b.id
   where a.name_key=b.name_key or a.email_key=b.email_key or a.phone_key=b.phone_key),
  card as (select m.id,jsonb_build_object('id',m.id,'name',m.display_name,'status',m.status,'place',m.place,'hasLogin',m.has_login) j from m)
  select jsonb_build_object(
   'owner',app_private.is_owner(actor),
   'counts',jsonb_build_object(
    'active',(select count(*) from public.members where status='active'),
    'unassigned',(select count(*) from public.members where status='intake'),
    'inactive',(select count(*) from public.members where status='inactive'),
    'withLogin',(select count(*) from m where m.status='active' and m.has_login),
    'unplaced',(select count(*) from m where m.status='active' and m.place='Unassigned'),
    'noContact',(select count(*) from m where m.status='active' and m.email_key is null and m.phone_key is null),
    'pairs',(select count(*) from p),
    'sameName',(select count(*) from p where 'name'=any(p.reasons)),
    'sameEmail',(select count(*) from p where 'email'=any(p.reasons)),
    'samePhone',(select count(*) from p where 'phone'=any(p.reasons)),
    'liveMerges',(select count(*) from app_private.member_merges where undone_at is null)),
   'pairs',coalesce((select jsonb_agg(jsonb_build_object('a',ca.j,'b',cb.j,'reasons',to_jsonb(p.reasons))
     order by ca.j->>'name',cb.j->>'name') from p join card ca on ca.id=p.a_id join card cb on cb.id=p.b_id),'[]'::jsonb),
   'merges',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'kept',jsonb_build_object('id',k.id,'name',k.display_name),
     'merged',jsonb_build_object('id',d.id,'name',d.display_name),'reason',g.reason,'mergedAt',g.merged_at,
     'mergedBy',(select x.display_name from public.members x where x.id=g.merged_by),
     'movedLogin',coalesce((g.moved->>'login')::boolean,false),'undoneAt',g.undone_at) order by g.merged_at desc)
    -- Every live merge stays listed so it can always be undone; only finished history is capped.
    from (select * from app_private.member_merges where undone_at is null
     union all (select * from app_private.member_merges where undone_at is not null order by undone_at desc limit 50)) g
    join public.members k on k.id=g.kept_member join public.members d on d.id=g.merged_member),'[]'::jsonb)));
end $$;

-- Commands. One request id per change: a retried request returns the first answer and changes nothing.
--  merge  {keepId,mergeId,reason}  merge the record mergeId into keepId
--  undo   {mergeId,reason}         put back a merge (mergeId is the merge's id)
create or replace function public.member_merge_command(p_command jsonb) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare
 actor uuid;act text;req uuid;k text;allowed text[];why text;receipt app_private.command_receipts%rowtype;
 keep_id uuid;dup_id uuid;keep_row public.members%rowtype;dup_row public.members%rowtype;
 blockers text[];moved jsonb;at_time timestamptz:=clock_timestamp();out_data jsonb;mid uuid;
 link app_private.account_links%rowtype;pl public.member_placements%rowtype;ids uuid[];g app_private.member_merges%rowtype;
begin
 perform pg_advisory_xact_lock(741085);
 actor:=app_private.organization_member_id();
 if not app_private.merge_reviewer(actor) then raise exception 'Not authorized' using errcode='42501';end if;
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>4096 then raise exception 'Invalid command' using errcode='22023';end if;
 act:=p_command->>'action';
 allowed:=case act when 'merge' then array['keepId','mergeId','reason'] when 'undo' then array['mergeId','reason'] end;
 if allowed is null then raise exception 'Invalid command' using errcode='22023';end if;
 for k in select jsonb_object_keys(p_command) loop
  if k not in ('action','requestId') and not k=any(allowed) then raise exception 'Invalid command fields' using errcode='22023';end if;
 end loop;
 begin req:=(p_command->>'requestId')::uuid;exception when others then raise exception 'Invalid request' using errcode='22023';end;
 if req is null then raise exception 'Invalid request' using errcode='22023';end if;
 select * into receipt from app_private.command_receipts where actor_member_id=actor and request_id=req;
 if found then
  if receipt.action<>'member.merge.'||act or receipt.payload_hash<>md5((p_command-'requestId')::text) then raise exception 'Request ID reused' using errcode='22023';end if;
  return receipt.result;
 end if;
 why:=btrim(coalesce(p_command->>'reason',''));
 if length(why) not between 5 and 300 then raise exception 'Say in a few words how you know these are the same person' using errcode='22023';end if;

 if act='merge' then
  begin keep_id:=(p_command->>'keepId')::uuid;dup_id:=(p_command->>'mergeId')::uuid;
  exception when others then raise exception 'Choose the two records' using errcode='22023';end;
  if keep_id is null or dup_id is null or keep_id=dup_id then raise exception 'Choose two different records' using errcode='22023';end if;
  select * into keep_row from public.members where id=keep_id for update;
  select * into dup_row from public.members where id=dup_id for update;
  if keep_row.id is null or dup_row.id is null then raise exception 'Record unavailable' using errcode='22023';end if;
  if keep_row.status<>'active' then raise exception 'Keep an active record' using errcode='22023';end if;
  if dup_row.status not in ('active','intake') then raise exception 'That record is already inactive' using errcode='22023';end if;
  if exists(select 1 from app_private.member_merges where undone_at is null and (merged_member in (keep_id,dup_id) or kept_member=dup_id))
  then raise exception 'One of these records is part of another merge. Undo that one first' using errcode='22023';end if;
  if exists(select 1 from app_private.account_links where member_id=keep_id) and exists(select 1 from app_private.account_links where member_id=dup_id)
  then raise exception 'Both records have a login. Ask the person which login they use, then suspend the other record' using errcode='22023';end if;
  if exists(select 1 from app_private.bootstrap_receipts b join app_private.account_links l on l.auth_user_id=b.auth_user_id where l.member_id=dup_id)
  then raise exception 'The owner''s record cannot be merged away' using errcode='22023';end if;
  if exists(select 1 from app_private.role_assignments where member_id=dup_id and ended_at is null)
  then raise exception 'End the appointments on the record you are merging away first' using errcode='22023';end if;
  if exists(select 1 from app_private.transfer_requests where member_id=dup_id and status='pending')
  then raise exception 'Cancel the pending move for the record you are merging away first' using errcode='22023';end if;
  blockers:=app_private.merge_blockers(dup_id);
  if cardinality(blockers)>0 then
   raise exception 'The record you are merging away already has its own entries in the app (%), so it cannot be merged here',array_to_string(blockers,', ') using errcode='22023';
  end if;
  if exists(select 1 from app_private.concert_tickets a join app_private.concert_tickets b on b.event_id=a.event_id
   where a.member_id=dup_id and b.member_id=keep_id and a.status='active' and b.status='active')
  then raise exception 'Both records have a Concert ticket for the same event. Cancel one of them first' using errcode='22023';end if;
  moved:=jsonb_build_object('priorStatus',dup_row.status);
  -- Login.
  select * into link from app_private.account_links where member_id=dup_id for update;
  if link.member_id is not null then
   if not link.enabled then raise exception 'The login on the record you are merging away is switched off. Check why before merging' using errcode='22023';end if;
   update app_private.account_links set member_id=keep_id,session_valid_after=at_time where member_id=dup_id;
   moved:=moved||jsonb_build_object('login',true,'authUser',link.auth_user_id,'loginEnabled',link.enabled,'loginValidAfter',link.session_valid_after);
  end if;
  -- Private contacts: moved only when the kept record has none.
  if exists(select 1 from app_private.member_private_contacts where member_id=dup_id)
   and not exists(select 1 from app_private.member_private_contacts where member_id=keep_id) then
   update app_private.member_private_contacts set member_id=keep_id,updated_at=at_time where member_id=dup_id;
   moved:=moved||jsonb_build_object('contacts',true);
  end if;
  -- Open invitations on the duplicate, and on the kept record when it now has the login.
  select coalesce(array_agg(id),'{}') into ids from app_private.invitations
   where consumed_at is null and revoked_at is null and expires_at>at_time
    and (member_id=dup_id or (member_id=keep_id and link.member_id is not null));
  update app_private.invitations set revoked_at=at_time where id=any(ids);
  moved:=moved||jsonb_build_object('revokedInvitations',to_jsonb(ids));
  -- Pending signup review.
  if exists(select 1 from app_private.self_service_enrollments where member_id=dup_id and decision='pending') then
   update app_private.self_service_enrollments set decision='rejected',reviewed_at=at_time,reviewed_by=actor where member_id=dup_id;
   moved:=moved||jsonb_build_object('enrollment','pending');
  end if;
  -- Current placement.
  select * into pl from public.member_placements where member_id=dup_id and ended_at is null for update;
  if pl.id is not null then
   update public.member_placements set ended_at=greatest(at_time,pl.started_at+interval '1 millisecond'),reason=coalesce(reason,'Merged into another record') where id=pl.id;
   moved:=moved||jsonb_build_object('placement',jsonb_build_object('id',pl.id,'groupId',pl.group_id,'unitId',pl.unit_id));
  end if;
  -- Concert: tickets and registrations follow the person; the personal invite link moves when the kept record has none.
  select coalesce(array_agg(id),'{}') into ids from app_private.concert_tickets where member_id=dup_id;
  update app_private.concert_tickets set member_id=keep_id where id=any(ids);
  moved:=moved||jsonb_build_object('concertTickets',to_jsonb(ids));
  select coalesce(array_agg(ticket_id),'{}') into ids from app_private.concert_registration_intake where enrolled_member=dup_id;
  update app_private.concert_registration_intake set enrolled_member=keep_id where ticket_id=any(ids);
  moved:=moved||jsonb_build_object('concertRegistrations',to_jsonb(ids));
  if exists(select 1 from app_private.concert_invites where member_id=dup_id) and not exists(select 1 from app_private.concert_invites where member_id=keep_id) then
   update app_private.concert_invites set member_id=keep_id where member_id=dup_id;
   moved:=moved||jsonb_build_object('concertInvite',true);
  end if;
  -- Match list rows. An approved list never changes underneath its approval.
  select coalesce(array_agg(id),'{}') into ids from app_private.onboarding_matches where member_id=dup_id;
  if cardinality(ids)>0 and exists(select 1 from app_private.onboarding_match_approvals where withdrawn_at is null)
  then raise exception 'The match list is approved and this record is on it. The owner withdraws the approval first' using errcode='22023';end if;
  update app_private.onboarding_matches set member_id=keep_id,version=version+1 where id=any(ids);
  moved:=moved||jsonb_build_object('matchRows',to_jsonb(ids));
  select coalesce(array_agg(id),'{}') into ids from app_private.onboarding_matches where suggested_member=dup_id;
  update app_private.onboarding_matches set suggested_member=keep_id,version=version+1 where id=any(ids);
  moved:=moved||jsonb_build_object('suggestedRows',to_jsonb(ids));
  update public.members set status='inactive',updated_at=at_time where id=dup_id;
  insert into app_private.member_merges(kept_member,merged_member,reason,moved,merged_by,merged_at)
   values(keep_id,dup_id,why,moved,actor,at_time) returning id into mid;
  insert into app_private.audit_events(actor_member_id,actor_auth_user_id,operation,target_member_id,reason,before_state,after_state)
   values(actor,auth.uid(),'member.merge',dup_id,why,jsonb_build_object('status',dup_row.status),
    jsonb_build_object('merge',mid,'keptMember',keep_id,'status','inactive','moved',moved-'authUser'));
  out_data:=jsonb_build_object('ok',true,'merge',mid,'keptId',keep_id,'mergedId',dup_id,'movedLogin',link.member_id is not null);
 else
  begin mid:=(p_command->>'mergeId')::uuid;exception when others then raise exception 'Choose a merge' using errcode='22023';end;
  select * into g from app_private.member_merges where id=mid for update;
  if g.id is null then raise exception 'Merge unavailable' using errcode='22023';end if;
  if g.undone_at is not null then raise exception 'This merge was already undone' using errcode='22023';end if;
  select * into dup_row from public.members where id=g.merged_member for update;
  if dup_row.status<>'inactive' then raise exception 'The merged record was changed since. Check it before undoing' using errcode='22023';end if;
  if (g.moved->>'login')::boolean then
   select * into link from app_private.account_links where member_id=g.kept_member for update;
   if link.member_id is null or link.auth_user_id::text<>g.moved->>'authUser' then raise exception 'The login has changed since the merge, so it cannot be moved back' using errcode='22023';end if;
   if not link.enabled then raise exception 'The login was switched off since the merge. Check why before undoing' using errcode='22023';end if;
   if exists(select 1 from app_private.account_links where member_id=g.merged_member) then raise exception 'The merged record already has a login' using errcode='22023';end if;
   update app_private.account_links set member_id=g.merged_member,session_valid_after=at_time where member_id=g.kept_member;
  end if;
  if (g.moved->>'contacts')::boolean and exists(select 1 from app_private.member_private_contacts where member_id=g.kept_member)
   and not exists(select 1 from app_private.member_private_contacts where member_id=g.merged_member) then
   update app_private.member_private_contacts set member_id=g.merged_member,updated_at=at_time where member_id=g.kept_member;
  end if;
  if g.moved->>'enrollment'='pending' then
   update app_private.self_service_enrollments set decision='pending',reviewed_at=null,reviewed_by=null where member_id=g.merged_member and decision='rejected';
  end if;
  if g.moved ? 'placement' and not exists(select 1 from public.member_placements where member_id=g.merged_member and ended_at is null) then
   insert into public.member_placements(member_id,group_id,unit_id,started_at,reason)
    values(g.merged_member,(g.moved#>>'{placement,groupId}')::uuid,(g.moved#>>'{placement,unitId}')::uuid,at_time,'Merge undone');
  end if;
  if exists(select 1 from app_private.onboarding_matches where member_id=g.kept_member
    and id in (select jsonb_array_elements_text(g.moved->'matchRows')::uuid))
   and exists(select 1 from app_private.onboarding_match_approvals where withdrawn_at is null)
  then raise exception 'The match list is approved and this record is on it. The owner withdraws the approval first' using errcode='22023';end if;
  update app_private.concert_tickets set member_id=g.merged_member
   where member_id=g.kept_member and id in (select jsonb_array_elements_text(coalesce(g.moved->'concertTickets','[]'))::uuid);
  update app_private.concert_registration_intake set enrolled_member=g.merged_member
   where enrolled_member=g.kept_member and ticket_id in (select jsonb_array_elements_text(coalesce(g.moved->'concertRegistrations','[]'))::uuid);
  if (g.moved->>'concertInvite')::boolean and not exists(select 1 from app_private.concert_invites where member_id=g.merged_member) then
   update app_private.concert_invites set member_id=g.merged_member where member_id=g.kept_member;
  end if;
  update app_private.onboarding_matches set member_id=g.merged_member,version=version+1
   where member_id=g.kept_member and id in (select jsonb_array_elements_text(g.moved->'matchRows')::uuid);
  update app_private.onboarding_matches set suggested_member=g.merged_member,version=version+1
   where suggested_member=g.kept_member and id in (select jsonb_array_elements_text(g.moved->'suggestedRows')::uuid);
  update public.members set status=g.moved->>'priorStatus',updated_at=at_time where id=g.merged_member;
  update app_private.member_merges set undone_by=actor,undone_at=at_time,undo_reason=why where id=g.id;
  insert into app_private.audit_events(actor_member_id,actor_auth_user_id,operation,target_member_id,reason,before_state,after_state)
   values(actor,auth.uid(),'member.merge.undo',g.merged_member,why,jsonb_build_object('merge',g.id,'status','inactive'),
    jsonb_build_object('status',g.moved->>'priorStatus','keptMember',g.kept_member));
  out_data:=jsonb_build_object('ok',true,'merge',g.id,'mergedId',g.merged_member,'status',g.moved->>'priorStatus');
 end if;
 insert into app_private.command_receipts(actor_member_id,request_id,action,payload_hash,result)
  values(actor,req,'member.merge.'||act,md5((p_command-'requestId')::text),out_data);
 return out_data;
end $$;
revoke all on function public.member_duplicates(),public.member_merge_command(jsonb) from public,anon;
grant execute on function public.member_duplicates(),public.member_merge_command(jsonb) to authenticated;

notify pgrst,'reload schema';
commit;
