-- Accounts and onboarding drive, Phase 0 of the one app plan (Anthony, 2026-12-17 and 2026-12-18).
-- Additive. Needs 20261024170000_open_access_group_placement. Nothing here changes a member, a placement,
-- an appointment, an account or an invitation that already exists.
-- 1. Owner safeguard: the bootstrap owner's last administrator appointment can never be ended or removed,
--    so owner-everywhere access is not lost by mistake (plan ac-f24).
-- 2. member_initials(): the header avatar reads only the signed-in member's initials, not the whole
--    member workspace (plan ac-f29).
-- 3. The onboarding match list (plan ac-f13, ac-f14, ac-p04): each name from an old app (the duty app first)
--    next to the lvz.app member record it belongs to. Every current group leader, the pastoral staff, member
--    administrators and the owner verify rows (Anthony, ac-d04: "all group leaders"); names that cannot be
--    matched go to an exception queue; the owner approves the whole list once. Names alone are only a
--    suggestion, never proof. Real names are entered in the app by the owner and never live in Git.
-- 4. Drive readiness: counts of active members, members who can sign in, open invitations and the list.
-- Rollback: redeploy the earlier app build. It ignores the new tables and functions; drop them only with
-- the owner's approval once the list is no longer needed.
begin;

-- 1. Owner safeguard ---------------------------------------------------------------------------------
create or replace function app_private.keep_owner_appointment() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if old.role_key in ('member_administrator','technical_admin','department_administrator') and old.ended_at is null
  and (tg_op='DELETE' or new.ended_at is not null)
  and exists(select 1 from app_private.bootstrap_receipts b join app_private.account_links l on l.auth_user_id=b.auth_user_id
   where l.member_id=old.member_id)
  and not exists(select 1 from app_private.role_assignments r where r.member_id=old.member_id and r.id<>old.id
   and r.ended_at is null and r.role_key in ('member_administrator','technical_admin','department_administrator'))
 then raise exception 'The owner keeps at least one administrator appointment' using errcode='42501';end if;
 return case when tg_op='DELETE' then old else new end;
end $$;
revoke all on function app_private.keep_owner_appointment() from public,anon,authenticated,service_role;
drop trigger if exists role_assignments_keep_owner on app_private.role_assignments;
create trigger role_assignments_keep_owner before update of ended_at or delete on app_private.role_assignments
 for each row execute function app_private.keep_owner_appointment();

-- 2. Avatar initials ---------------------------------------------------------------------------------
create or replace function public.member_initials() returns text
 language sql stable security definer set search_path='' as $$
 select string_agg(upper(left(w.part,1)),'' order by w.n) from (
  select p.part,p.n from public.members m,
   regexp_split_to_table(btrim(m.display_name),'\s+') with ordinality as p(part,n)
  where m.id=app_private.own_account_member_id() and p.part<>'' order by p.n limit 2) w
$$;
revoke all on function public.member_initials() from public,anon;
grant execute on function public.member_initials() to authenticated;

-- 3. Match list --------------------------------------------------------------------------------------
create table if not exists app_private.onboarding_matches(
 id uuid primary key default gen_random_uuid(),
 source text not null check(source in ('worship-duty')),
 source_name text not null check(length(btrim(source_name)) between 2 and 120),
 name_key text not null check(name_key=lower(name_key)),
 suggested_member uuid references public.members on delete restrict,
 member_id uuid references public.members on delete restrict,
 state text not null default 'open' check(state in ('open','confirmed','exception','skipped')),
 note text check(note is null or length(note) between 1 and 300),
 decided_by uuid references public.members on delete restrict,
 decided_at timestamptz,
 version integer not null default 1 check(version>0),
 created_by uuid not null references public.members on delete restrict,
 created_at timestamptz not null default clock_timestamp(),
 unique(source,name_key),
 check((state='confirmed')=(member_id is not null)),
 check(state='open' or decided_by is not null)
);
create index if not exists onboarding_matches_member on app_private.onboarding_matches(member_id) where member_id is not null;
create table if not exists app_private.onboarding_match_approvals(
 id uuid primary key default gen_random_uuid(),
 source text not null check(source in ('worship-duty')),
 approved_by uuid not null references public.members on delete restrict,
 approved_at timestamptz not null default clock_timestamp(),
 row_count integer not null check(row_count>0),
 list_digest text not null check(list_digest ~ '^[0-9a-f]{32}$'),
 withdrawn_by uuid references public.members on delete restrict,
 withdrawn_at timestamptz,
 check((withdrawn_at is null)=(withdrawn_by is null))
);
create unique index if not exists onboarding_one_live_approval on app_private.onboarding_match_approvals(source) where withdrawn_at is null;
alter table app_private.onboarding_matches enable row level security;
alter table app_private.onboarding_match_approvals enable row level security;
revoke all on app_private.onboarding_matches,app_private.onboarding_match_approvals from public,anon,authenticated,service_role;

create or replace function app_private.onboarding_name_key(p text) returns text
 language sql immutable set search_path='' as $$
 select lower(regexp_replace(btrim(coalesce(p,'')),'\s+',' ','g'))
$$;
-- Verifiers: every current group leader, pastoral staff, member administrators and the owner.
create or replace function app_private.onboarding_verifier(p_actor uuid) returns boolean
 language sql stable set search_path='' as $$
 select p_actor is not null and (app_private.is_owner(p_actor) or app_private.org_authority(p_actor)
  or app_private.actor_has(p_actor,'group_leader'))
$$;
-- A suggestion only when exactly one active or unassigned record carries the same name.
create or replace function app_private.onboarding_suggest(p_key text) returns uuid
 language sql stable set search_path='' as $$
 select case when count(*)=1 then (array_agg(m.id))[1] end from public.members m
 where m.status in ('active','intake') and app_private.onboarding_name_key(m.display_name)=p_key
$$;
create or replace function app_private.onboarding_place(p_member uuid) returns text
 language sql stable set search_path='' as $$
 select coalesce((select g.name||coalesce(' · '||u.name,'') from public.member_placements p
  join public.church_groups g on g.id=p.group_id left join public.church_units u on u.id=p.unit_id
  where p.member_id=p_member and p.ended_at is null and p.started_at<=now() limit 1),'Unassigned')
$$;
create or replace function app_private.onboarding_digest(p_source text) returns text
 language sql stable set search_path='' as $$
 select md5(coalesce(string_agg(o.id::text||':'||o.state||':'||coalesce(o.member_id::text,'-'),',' order by o.id),''))
 from app_private.onboarding_matches o where o.source=p_source
$$;
revoke all on function app_private.onboarding_name_key(text),app_private.onboarding_verifier(uuid),
 app_private.onboarding_suggest(text),app_private.onboarding_place(uuid),app_private.onboarding_digest(text)
 from public,anon,authenticated,service_role;

-- The match list and the drive counts. Verifiers only.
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
    'place',app_private.onboarding_place(m.id),'hasLogin',app_private.has_member_account(m.id)) order by m.display_name)
   from public.members m where m.status in ('active','intake')),'[]'::jsonb),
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

-- Commands. One request id per change: a retried request returns the first answer and changes nothing.
--  load      owner:    {names:[...]}                       adds names not yet listed (max 400 per call)
--  confirm   verifier: {id,expectedVersion,memberId,note?}  this name is this member record
--  exception verifier: {id,expectedVersion,note}            not this person, or not sure: to the queue
--  reopen    verifier: {id,expectedVersion}                 back to open
--  skip      owner:    {id,expectedVersion,note}            leave this name out (not coming over)
--  remove    owner:    {id,expectedVersion}                 take an open name loaded by mistake off the list
--  approve   owner:    {}                                   every row confirmed or skipped; locks the list
--  withdraw  owner:    {note}                               unlocks the list again
create or replace function public.onboarding_match_command(p_command jsonb) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare
 actor uuid;act text;rid uuid;req uuid;src constant text:='worship-duty';allowed text[];k text;
 row_data app_private.onboarding_matches%rowtype;receipt app_private.command_receipts%rowtype;
 target uuid;note_text text;out_data jsonb;added integer:=0;listed integer:=0;nm text;key text;owner boolean;
 at_time timestamptz:=clock_timestamp();live app_private.onboarding_match_approvals%rowtype;
begin
 perform pg_advisory_xact_lock(741085);
 actor:=app_private.organization_member_id();
 if not app_private.onboarding_verifier(actor) then raise exception 'Not authorized' using errcode='42501';end if;
 owner:=app_private.is_owner(actor);
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>65536 then raise exception 'Invalid command' using errcode='22023';end if;
 act:=p_command->>'action';
 allowed:=case act when 'load' then array['names'] when 'confirm' then array['id','expectedVersion','memberId','note']
  when 'exception' then array['id','expectedVersion','note'] when 'reopen' then array['id','expectedVersion']
  when 'skip' then array['id','expectedVersion','note'] when 'remove' then array['id','expectedVersion']
  when 'approve' then array[]::text[] when 'withdraw' then array['note'] end;
 if allowed is null then raise exception 'Invalid command' using errcode='22023';end if;
 for k in select jsonb_object_keys(p_command) loop
  if k not in ('action','requestId') and not k=any(allowed) then raise exception 'Invalid command fields' using errcode='22023';end if;
 end loop;
 begin req:=(p_command->>'requestId')::uuid;exception when others then raise exception 'Invalid request' using errcode='22023';end;
 if req is null then raise exception 'Invalid request' using errcode='22023';end if;
 select * into receipt from app_private.command_receipts where actor_member_id=actor and request_id=req;
 if found then
  if receipt.action<>'onboarding.'||act or receipt.payload_hash<>md5((p_command-'requestId')::text) then raise exception 'Request ID reused' using errcode='22023';end if;
  return receipt.result;
 end if;
 if act in ('load','skip','remove','approve','withdraw') and not owner then raise exception 'Owner required' using errcode='42501';end if;
 select * into live from app_private.onboarding_match_approvals a where a.source=src and a.withdrawn_at is null for update;
 if live.id is not null and act<>'withdraw' then raise exception 'The list is approved. Withdraw the approval to change it' using errcode='22023';end if;
 note_text:=nullif(btrim(coalesce(p_command->>'note','')),'');
 if note_text is not null and length(note_text)>300 then raise exception 'Note too long' using errcode='22023';end if;

 if act='load' then
  if jsonb_typeof(p_command->'names')<>'array' or jsonb_array_length(p_command->'names') not between 1 and 400 then raise exception 'Send 1 to 400 names' using errcode='22023';end if;
  if exists(select 1 from jsonb_array_elements(p_command->'names') e where jsonb_typeof(e)<>'string') then raise exception 'Names must be text' using errcode='22023';end if;
  for nm in select jsonb_array_elements_text(p_command->'names') loop
   nm:=regexp_replace(btrim(nm),'\s+',' ','g');
   if length(nm) not between 2 and 120 then raise exception 'Each name needs 2 to 120 characters' using errcode='22023';end if;
   key:=app_private.onboarding_name_key(nm);
   insert into app_private.onboarding_matches(source,source_name,name_key,suggested_member,created_by)
    values(src,nm,key,app_private.onboarding_suggest(key),actor) on conflict(source,name_key) do nothing;
   if found then added:=added+1;else listed:=listed+1;end if;
  end loop;
  out_data:=jsonb_build_object('ok',true,'added',added,'alreadyListed',listed);
  insert into app_private.audit_events(actor_member_id,operation,reason,after_state)
   values(actor,'onboarding.match.load','Names added to the onboarding match list',jsonb_build_object('added',added,'alreadyListed',listed));
 elsif act in ('confirm','exception','reopen','skip','remove') then
  begin rid:=(p_command->>'id')::uuid;exception when others then raise exception 'Invalid row' using errcode='22023';end;
  select * into row_data from app_private.onboarding_matches o where o.id=rid and o.source=src for update;
  if row_data.id is null then raise exception 'Row unavailable' using errcode='22023';end if;
  if jsonb_typeof(p_command->'expectedVersion') is distinct from 'number' or (p_command->>'expectedVersion')::numeric is distinct from row_data.version
  then raise exception 'Someone else changed this row. Reload and check it again' using errcode='40001';end if;
  if act='confirm' then
   begin target:=(p_command->>'memberId')::uuid;exception when others then raise exception 'Choose a member record' using errcode='22023';end;
   if target is null or not exists(select 1 from public.members m where m.id=target and m.status in ('active','intake'))
   then raise exception 'Choose an active or unassigned member record' using errcode='22023';end if;
   update app_private.onboarding_matches set state='confirmed',member_id=target,note=note_text,decided_by=actor,decided_at=at_time,version=version+1 where id=rid;
  elsif act='exception' then
   if note_text is null then raise exception 'Say why this name goes to the queue' using errcode='22023';end if;
   update app_private.onboarding_matches set state='exception',member_id=null,note=note_text,decided_by=actor,decided_at=at_time,version=version+1 where id=rid;
  elsif act='reopen' then
   update app_private.onboarding_matches set state='open',member_id=null,note=null,decided_by=null,decided_at=null,version=version+1 where id=rid;
  elsif act='skip' then
   if note_text is null then raise exception 'Say why this name is left out' using errcode='22023';end if;
   update app_private.onboarding_matches set state='skipped',member_id=null,note=note_text,decided_by=actor,decided_at=at_time,version=version+1 where id=rid;
  else
   if row_data.state<>'open' then raise exception 'Only an open name can be removed' using errcode='22023';end if;
   delete from app_private.onboarding_matches where id=rid;
  end if;
  insert into app_private.audit_events(actor_member_id,operation,target_member_id,reason,before_state,after_state)
   values(actor,'onboarding.match.'||act,case when act='confirm' then target end,
    coalesce(note_text,case act when 'confirm' then 'Match confirmed' when 'reopen' then 'Match reopened' else 'Removed from the match list' end),
    jsonb_build_object('id',rid,'state',row_data.state,'memberId',row_data.member_id),
    jsonb_build_object('id',rid,'state',case act when 'confirm' then 'confirmed' when 'exception' then 'exception' when 'reopen' then 'open' when 'skip' then 'skipped' else 'removed' end,
     'memberId',case when act='confirm' then target end));
  out_data:=jsonb_build_object('ok',true,'id',rid,'version',case when act='remove' then null else row_data.version+1 end);
 elsif act='approve' then
  if not exists(select 1 from app_private.onboarding_matches o where o.source=src) then raise exception 'The list is empty' using errcode='22023';end if;
  if exists(select 1 from app_private.onboarding_matches o where o.source=src and o.state in ('open','exception'))
  then raise exception 'Every name must be confirmed or left out first' using errcode='22023';end if;
  insert into app_private.onboarding_match_approvals(source,approved_by,approved_at,row_count,list_digest)
   values(src,actor,at_time,(select count(*) from app_private.onboarding_matches o where o.source=src),app_private.onboarding_digest(src))
   returning id into rid;
  insert into app_private.audit_events(actor_member_id,operation,reason,after_state)
   values(actor,'onboarding.match.approve','Onboarding match list approved',jsonb_build_object('approval',rid,'digest',app_private.onboarding_digest(src)));
  out_data:=jsonb_build_object('ok',true,'approval',rid);
 else
  if live.id is null then raise exception 'The list is not approved' using errcode='22023';end if;
  if note_text is null then raise exception 'Say why the approval is withdrawn' using errcode='22023';end if;
  update app_private.onboarding_match_approvals set withdrawn_by=actor,withdrawn_at=at_time where id=live.id;
  insert into app_private.audit_events(actor_member_id,operation,reason,before_state)
   values(actor,'onboarding.match.withdraw',note_text,jsonb_build_object('approval',live.id));
  out_data:=jsonb_build_object('ok',true);
 end if;
 insert into app_private.command_receipts(actor_member_id,request_id,action,payload_hash,result)
  values(actor,req,'onboarding.'||act,md5((p_command-'requestId')::text),out_data);
 return out_data;
end $$;
revoke all on function public.onboarding_drive(text),public.onboarding_match_command(jsonb) from public,anon;
grant execute on function public.onboarding_drive(text),public.onboarding_match_command(jsonb) to authenticated;

notify pgrst,'reload schema';
commit;
