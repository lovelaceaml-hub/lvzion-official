-- Worship Duty switch readiness: counts only, read only, no names. Run any day; the go or no-go table is in
-- docs/worship-duty/SWITCH-RUNBOOK.md. Works before and after the switch day migration.
with matched as (
 select m.state,m.member_id,l.auth_user_id,u.last_sign_in_at,m.name_key from app_private.onboarding_matches m
 left join app_private.account_links l on l.member_id=m.member_id
 left join auth.users u on u.id=l.auth_user_id where m.source='worship-duty'
), upcoming as (
 select h.match_key,h.attached_at,s.begins_at from app_private.worship_roster_holds h
 join app_private.worship_services s on s.id=h.service_id where s.status='published' and s.begins_at>now()
), department as (
 select w.department_key,(select count(*) from public.department_memberships dm where dm.department_id=w.department_id) as people
 from app_private.worship_departments w where w.active
)
select
 (select count(*) from matched where state='open') as names_still_open,
 (select count(distinct h.match_key) from app_private.worship_roster_holds h join app_private.worship_services s on s.id=h.service_id
   where h.attached_at is null and s.status<>'cancelled' and not exists(select 1 from matched m where m.name_key=h.match_key)) as names_not_on_the_list,
 (select count(*) from matched where state='confirmed') as names_confirmed,
 (select count(*) from matched where state='confirmed' and auth_user_id is not null) as confirmed_with_a_login,
 (select count(*) from matched where state='confirmed' and last_sign_in_at is not null) as confirmed_who_signed_in,
 (select count(distinct u.match_key) from upcoming u) as people_on_upcoming_duties,
 (select count(distinct m.name_key) from matched m join upcoming u on u.match_key=m.name_key where m.state='confirmed' and m.last_sign_in_at is not null) as upcoming_people_who_signed_in,
 exists(select 1 from app_private.onboarding_match_approvals a where a.source='worship-duty' and a.list_digest=app_private.onboarding_digest('worship-duty')) as list_approved_by_owner,
 (select count(*) from upcoming where attached_at is null) as upcoming_duties_waiting,
 (select count(*) from upcoming where attached_at is not null) as upcoming_duties_given,
 (select count(*) from department) as departments,
 (select count(*) from department where people=0) as departments_with_nobody,
 (select count(*) from app_private.worship_qualifications) as who_takes_which_duty,
 (select count(*) from app_private.worship_duty_defaults) as duty_defaults,
 (select max(sung_on) from app_private.worship_setlists) as last_song_record;
