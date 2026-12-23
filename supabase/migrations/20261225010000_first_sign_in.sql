-- First sign-in and suggested matches (Anthony, 2026-12-23). Additive. Needs 20261225005700.
-- 1. consume_link_limits(): asking for a sign-in link has its own count, 200 per network and 5 per address in 15
--    minutes, so a church full of people on one Wi-Fi can all start, and 8 per address in a day.
--    consume_auth_limits() keeps 50 and 10 for passwords. consume_new_link() and mail_refused() protect the daily email limit.
-- 2. release_auth_attempt(): a correct password gives back the one try it used. Wrong ones keep counting.
-- 3. signup_matches(): for each new sign-up, the records without a used login that may be the same person. It only
--    suggests. Pastoral staff, member administrators or the owner decide, through member_merge_command().
-- 4. member_merge_command(): a prepared login nobody used no longer blocks a match, and a sign-up may be matched to an
--    Unassigned record a leader added. Undo puts both back. Moving a login onto a record with a prepared login needs a
--    second confirmation, and onto a record that leads or manages in the app also needs the owner.
-- Rollback: redeploy the earlier app build. It calls none of the new functions, and the merge accepts everything it did before.
begin;

-- Answers ok, busy (wait 15 minutes) or day (this address had enough links today).
create or replace function public.consume_link_limits(p_ip_hash text,p_identifier_hash text) returns text
 language plpgsql security invoker set search_path='' as $$
declare bucket bigint:=floor(extract(epoch from now())/900);ip_count integer;identifier_count integer;day_count integer;answer text;
begin
 insert into app_private.auth_attempt_buckets values(p_ip_hash,bucket,1) on conflict(key_hash,window_start) do update set attempts=auth_attempt_buckets.attempts+1 returning attempts into ip_count;
 insert into app_private.auth_attempt_buckets values(p_identifier_hash,bucket,1) on conflict(key_hash,window_start) do update set attempts=auth_attempt_buckets.attempts+1 returning attempts into identifier_count;
 delete from app_private.auth_attempt_buckets where window_start<bucket-192;
 select sum(attempts) into day_count from app_private.auth_attempt_buckets where key_hash=p_identifier_hash and window_start>bucket-96;
 answer:=case when ip_count>200 or identifier_count>5 then 'busy' when day_count>8 then 'day' else 'ok' end;
 -- Only links that go out count for the address, so asking again and again cannot keep someone waiting.
 if answer<>'ok' then
  update app_private.auth_attempt_buckets set attempts=attempts-1 where key_hash=p_identifier_hash and window_start=bucket and attempts>1;
  delete from app_private.auth_attempt_buckets where key_hash=p_identifier_hash and window_start=bucket and attempts=1 and identifier_count=1;
 end if;
 return answer;
end $$;
-- The free mail plan sends 100 emails a day. Addresses nobody knows may use 40 of them, so made-up ones cannot use up
-- the emails that members with a login need.
create or replace function public.consume_new_link() returns boolean
 language plpgsql security invoker set search_path='' as $$
declare bucket bigint:=floor(extract(epoch from now())/900);key text:=repeat('0',63)||'1';used integer;
begin
 perform pg_advisory_xact_lock(741086);
 select coalesce(sum(attempts),0) into used from app_private.auth_attempt_buckets where key_hash=key and window_start>bucket-96;
 if used>=40 then return false;end if;
 insert into app_private.auth_attempt_buckets values(key,bucket,1) on conflict(key_hash,window_start) do update set attempts=auth_attempt_buckets.attempts+1;
 return true;
end $$;
-- Records that an email could not be sent, at most one audit entry an hour. Answers whether that happened in the last
-- hour or the 40 are used up, so the screen says the same to every address.
create or replace function public.mail_refused(p_note boolean default false) returns boolean
 language plpgsql security definer set search_path='' as $$
declare bucket bigint:=floor(extract(epoch from now())/900);key text:=repeat('0',63)||'2';recent boolean;
begin
 recent:=exists(select 1 from app_private.auth_attempt_buckets where key_hash=key and window_start>bucket-4);
 if p_note then
  if not recent then insert into app_private.audit_events(operation,reason) values('account.mail_refused','A sign-in email could not be sent. Check the mail plan and its daily limit.');end if;
  insert into app_private.auth_attempt_buckets values(key,bucket,1) on conflict(key_hash,window_start) do update set attempts=auth_attempt_buckets.attempts+1;
  recent:=true;
 end if;
 return recent or (select coalesce(sum(attempts),0)>=40 from app_private.auth_attempt_buckets
  where key_hash=repeat('0',63)||'1' and window_start>bucket-96);
end $$;
create or replace function public.release_auth_attempt(p_ip_hash text,p_identifier_hash text) returns void
 language plpgsql security invoker set search_path='' as $$
declare bucket bigint:=floor(extract(epoch from now())/900);
begin
 delete from app_private.auth_attempt_buckets where window_start=bucket and key_hash in (p_ip_hash,p_identifier_hash) and attempts=1;
 update app_private.auth_attempt_buckets set attempts=attempts-1 where window_start=bucket and key_hash in (p_ip_hash,p_identifier_hash) and attempts>1;
end $$;

-- A login that was prepared for a member and never opened. Without a confirmed address nobody can sign in to it.
create or replace function app_private.login_unused(p_member uuid) returns boolean
 language sql stable set search_path='' as $$
 select exists(select 1 from app_private.account_links l join auth.users u on u.id=l.auth_user_id
  where l.member_id=p_member and u.email_confirmed_at is null)
$$;
-- Leads people or manages something in the app: an appointment, a manager grant or one of the modules' own grants.
create or replace function app_private.holds_authority(p_member uuid) returns boolean
 language sql stable set search_path='' as $$
 select exists(select 1 from app_private.role_assignments where member_id=p_member and ended_at is null)
  or exists(select 1 from app_private.module_access_grants where member_id=p_member and permission='manager' and ended_at is null)
  or exists(select 1 from app_private.worship_service_editor_grants where member_id=p_member and ended_at is null)
  or exists(select 1 from app_private.worship_song_editor_grants where member_id=p_member and ended_at is null)
  or exists(select 1 from gp_private.capability_grants where member_id=p_member and ended_at is null)
  or exists(select 1 from mpg_private.team_leaders where member_id=p_member and ended_at is null)
  or exists(select 1 from mpg_private.grants where member_id=p_member and ended_at is null
   and capability in ('review_requests','manage_schedule','edit_materials','publish_materials'))
$$;
-- A name as plain words: no title, accent, apostrophe or suffix.
create or replace function app_private.name_words(p text) returns text[]
 language sql immutable set search_path='' as $$
 select coalesce(array_agg(w order by n) filter (where w<>'' and w not in ('jr','sr','ii','iii')),'{}') from
  regexp_split_to_table(regexp_replace(regexp_replace(regexp_replace(
   translate(lower(btrim(coalesce(p,''))),'áàâäãåéèêëíìîïóòôöõúùûüñç','aaaaaaeeeeiiiiooooouuuunc'),
   '^([a-z]\.\s*|(pastor|missionary|elder|deacon|deaconess|brother|sister)\s+)',''),
   '[''`’‘ʻ.]','','g'),'[^a-z]+',' ','g'),'\s+') with ordinality t(w,n)
$$;
revoke all on function app_private.login_unused(uuid),app_private.holds_authority(uuid),app_private.name_words(text) from public,anon,authenticated,service_role;

create or replace function public.signup_matches() returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=app_private.organization_member_id();
begin
 if not app_private.merge_reviewer(actor) then raise exception 'Not authorized' using errcode='42501';end if;
 return (with waiting as (
   select m.id,app_private.name_words(m.display_name) w,lower(btrim(c.email)) email
   from public.members m join app_private.self_service_enrollments e on e.member_id=m.id and e.decision='pending'
   left join app_private.member_private_contacts c on c.member_id=m.id
   where m.status='intake' and app_private.has_member_account(m.id)),
  free as (
   select m.id,m.display_name,app_private.name_words(m.display_name) w,app_private.onboarding_place(m.id) place,
    app_private.holds_authority(m.id) leads,app_private.login_unused(m.id) prepared
   from public.members m
   where m.status in ('active','intake') and not exists(select 1 from app_private.self_service_enrollments e where e.member_id=m.id and m.status='intake')
    and (not exists(select 1 from app_private.account_links l where l.member_id=m.id) or app_private.login_unused(m.id))),
  hits as (
   select s.id signup,f.*,case
     when s.w=f.w then 1
     when least(cardinality(s.w),cardinality(f.w))>1 and (s.w<@f.w or f.w<@s.w) then 2
     when cardinality(s.w)>1 and cardinality(f.w)>1 and s.w[cardinality(s.w)]=f.w[cardinality(f.w)] and left(s.w[1],3)=left(f.w[1],3) then 2
     when cardinality(f.w)=1 and f.w[1]=any(s.w) then 3
     when s.w[1]=f.w[1] then 4 end rank
   from waiting s cross join free f where cardinality(s.w)>0 and cardinality(f.w)>0),
  ranked as (select h.*,row_number() over(partition by signup order by rank,leads desc,display_name) n from hits h where rank is not null)
  select jsonb_build_object('owner',app_private.is_owner(actor),
   'waiting',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,
     'concert',(select jsonb_build_object('name',btrim(i.first_name||' '||i.last_name),'leader',nullif(btrim(coalesce(i.leader_name,'')),''))
       from app_private.concert_registration_intake i where lower(btrim(i.email))=s.email order by i.ticket_id limit 1),
     'matches',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',r.display_name,'place',r.place,'leads',r.leads,'prepared',r.prepared,
       'why',case r.rank when 1 then 'same' when 2 then 'close' when 3 then 'only-first' else 'first' end) order by r.n)
       from ranked r where r.signup=s.id and r.n<=3),'[]'::jsonb))) from waiting s),'[]'::jsonb),
   'records',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'name',f.display_name,'place',f.place,'leads',f.leads,'prepared',f.prepared) order by f.display_name) from free f),'[]'::jsonb)));
end $$;

-- The merge from 20261218171500, with the two changes in point 4.
create or replace function public.member_merge_command(p_command jsonb) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare
 actor uuid;act text;req uuid;k text;allowed text[];why text;receipt app_private.command_receipts%rowtype;
 keep_id uuid;dup_id uuid;keep_row public.members%rowtype;dup_row public.members%rowtype;
 blockers text[];moved jsonb;at_time timestamptz:=clock_timestamp();out_data jsonb;mid uuid;
 link app_private.account_links%rowtype;unused app_private.account_links%rowtype;pl public.member_placements%rowtype;ids uuid[];g app_private.member_merges%rowtype;
begin
 perform pg_advisory_xact_lock(741085);
 actor:=app_private.organization_member_id();
 if not app_private.merge_reviewer(actor) then raise exception 'Not authorized' using errcode='42501';end if;
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>4096 then raise exception 'Invalid command' using errcode='22023';end if;
 act:=p_command->>'action';
 allowed:=case act when 'merge' then array['keepId','mergeId','reason','checked'] when 'undo' then array['mergeId','reason'] end;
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
  -- A sign-up may also be matched to an Unassigned record a leader added without a login.
  if keep_row.status<>'active' and not (keep_row.status='intake' and dup_row.status='intake'
   and not exists(select 1 from app_private.self_service_enrollments where member_id=keep_id)) then raise exception 'Keep an active record' using errcode='22023';end if;
  if dup_row.status not in ('active','intake') then raise exception 'That record is already inactive' using errcode='22023';end if;
  if exists(select 1 from app_private.member_merges where undone_at is null and (merged_member in (keep_id,dup_id) or kept_member=dup_id))
  then raise exception 'One of these records is part of another merge. Undo that one first' using errcode='22023';end if;
  if exists(select 1 from app_private.account_links where member_id=dup_id) then
   if app_private.holds_authority(keep_id) then
    if not app_private.is_owner(actor) then raise exception 'This record leads or manages in the app. Only the owner can connect a login to it' using errcode='22023';end if;
    if p_command->'checked' is distinct from 'true'::jsonb then
     raise exception 'Check in person first: this record leads or manages in the app, and this login would get everything it can do' using errcode='22023';end if;
   end if;
   if app_private.login_unused(keep_id) and not app_private.login_unused(dup_id) and p_command->'checked' is distinct from 'true'::jsonb then
    raise exception 'Check in person first: this person already has a sign-in ready under another email. Using that one at First time here is the right way' using errcode='22023';end if;
  end if;
  -- A prepared login nobody has used gives way to the one the member really uses. The kept record's goes first.
  if exists(select 1 from app_private.account_links where member_id=keep_id) and exists(select 1 from app_private.account_links where member_id=dup_id) then
   select l.* into unused from app_private.account_links l where l.member_id in (keep_id,dup_id) and app_private.login_unused(l.member_id)
    order by (l.member_id=keep_id) desc limit 1 for update;
   if unused.member_id is null
   then raise exception 'Both records have a login. Ask the person which login they use, then suspend the other record' using errcode='22023';end if;
   delete from app_private.account_links where member_id=unused.member_id;
  end if;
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
  if unused.member_id is not null then
   moved:=moved||jsonb_build_object('unusedLogin',jsonb_build_object('memberId',unused.member_id,'authUser',unused.auth_user_id,'username',unused.username,'enabled',unused.enabled));
  end if;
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
    jsonb_build_object('merge',mid,'keptMember',keep_id,'status','inactive','moved',moved-'authUser'-'unusedLogin'));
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
  -- An unused prepared login comes back when its place is still free.
  if g.moved ? 'unusedLogin' and exists(select 1 from auth.users where id=(g.moved#>>'{unusedLogin,authUser}')::uuid)
   and not exists(select 1 from app_private.account_links where member_id=(g.moved#>>'{unusedLogin,memberId}')::uuid
    or auth_user_id=(g.moved#>>'{unusedLogin,authUser}')::uuid) then
   insert into app_private.account_links(member_id,auth_user_id,username,enabled)
    values((g.moved#>>'{unusedLogin,memberId}')::uuid,(g.moved#>>'{unusedLogin,authUser}')::uuid,g.moved#>>'{unusedLogin,username}',(g.moved#>>'{unusedLogin,enabled}')::boolean);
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

revoke all on function public.consume_link_limits(text,text),public.release_auth_attempt(text,text),public.consume_new_link(),public.mail_refused(boolean),public.signup_matches() from public,anon,authenticated;
grant execute on function public.consume_link_limits(text,text),public.release_auth_attempt(text,text),public.consume_new_link(),public.mail_refused(boolean) to service_role;
grant execute on function public.signup_matches() to authenticated;
revoke all on function public.member_merge_command(jsonb) from public,anon;
grant execute on function public.member_merge_command(jsonb) to authenticated;

notify pgrst,'reload schema';
commit;
