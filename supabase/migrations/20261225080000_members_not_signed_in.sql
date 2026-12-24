-- Who a leader manages and has not signed in yet (project suggestion S3, 2026-12-24). Additive: one new read.
-- It answers member ids only: no date, no email and no word on whether a sign-in was prepared. Group leaders get their
-- group, unit leaders their unit, organization authority everyone, by the same rule as the list in Manage, Members.
-- "Signed in" is the app's own test: a login whose link was opened (app_private.login_unused looks at the same field).
-- Inactive and test members are left out. Rollback: drop function public.members_not_signed_in();
begin;
create or replace function public.members_not_signed_in() returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=app_private.organization_member_id();
begin
 if actor is null or not (app_private.org_authority(actor) or app_private.actor_has(actor,'group_leader') or app_private.actor_has(actor,'unit_leader'))
 then raise exception 'Not authorized' using errcode='42501';end if;
 return (with waiting as materialized (
   select m.id from public.members m where m.status in ('active','intake') and not exists(
    select 1 from app_private.account_links l join auth.users u on u.id=l.auth_user_id
    where l.member_id=m.id and u.email_confirmed_at is not null))
  select coalesce(jsonb_agg(w.id order by w.id),'[]'::jsonb) from waiting w where app_private.manages_member(actor,w.id));
end $$;
revoke all on function public.members_not_signed_in() from public,anon,authenticated,service_role;
grant execute on function public.members_not_signed_in() to authenticated;
commit;
