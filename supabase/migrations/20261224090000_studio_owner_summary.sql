-- Cookie-authenticated owner overview. Only fixed aggregates leave the database.
begin;

create function public.studio_owner_summary() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 today date := (statement_timestamp() at time zone 'America/Los_Angeles')::date;
begin
 if app_private.is_owner(app_private.current_member_id()) is not true then
  raise exception 'Owner required' using errcode='42501';
 end if;

 return jsonb_build_object(
  'modules',(
   select coalesce(jsonb_agg(jsonb_build_object('name',m.display_name,'status',m.status)
     order by lower(m.display_name),m.module_key),'[]'::jsonb)
   from app_private.app_modules m where m.module_key <> 'guidance-teachers'
  ),
  'members',(
   select jsonb_build_object(
    'active',count(*),
    'withSignIn',count(*) filter (where app_private.has_member_account(m.id))
   ) from public.members m where m.status='active'
  ),
  'matching',(
   select jsonb_build_object(
    'confirmed',count(*) filter (where state='confirmed'),
    'open',count(*) filter (where state='open'),
    'exceptions',count(*) filter (where state='exception'),
    'skipped',count(*) filter (where state='skipped')
   ) from app_private.onboarding_matches where source='worship-duty'
  ),
  'worshipDuty',(
   select jsonb_build_object(
    'unfilledAssignments',count(*) filter (where a.member_id is null and not coalesce(a.legacy_held,false)),
    'pendingMatches',count(*) filter (where a.legacy_held)
   )
   from app_private.worship_services s
   join app_private.worship_duties d on app_private.worship_has_duty(s.worship_type,s.period,d.id)
   left join app_private.worship_assignments a on a.service_id=s.id and a.duty_id=d.id
   where s.status<>'cancelled' and s.begins_at>=statement_timestamp()
  ),
  'studyRooms',(
   select jsonb_build_object('nextBookingDate',min(book_day),'upcomingBookings',count(*))
   from app_private.study_bookings
   where state='confirmed' and book_day>=today
  ),
  'workMission',(
   select coalesce(jsonb_agg(jsonb_build_object(
    'team',s.team_key,'enabled',s.enabled,
    'nextGatheringDate',dates.next_date,'upcomingGatherings',dates.total,
    'seriesLinkConfigured',s.meeting_secret_id is not null and s.meeting_set_at is not null,
    'readyLeaders',(
     select count(*) from mpg_private.team_leaders t
     where t.series_id=s.id and t.ended_at is null and t.appointed_at<=statement_timestamp()
       and app_private.has_member_account(t.member_id) and mpg_private.team_leader_placed(t.member_id)
    )
   ) order by s.team_key),'[]'::jsonb)
   from mpg_private.series s
   join app_private.app_modules m on m.id=s.module_id
   cross join lateral (
    select min(o.local_date) as next_date,count(*) as total
    from mpg_private.occurrences o
    where o.series_id=s.id and o.kind='gathering' and o.schedule_verified
      and o.starts_at>=statement_timestamp()
   ) dates
   where m.module_key='work-mission-prayer' and s.team_key is not null
  ),
  'mothersLove',(
   select jsonb_build_object('held',count(*) filter (where status='held'),
    'published',count(*) filter (where status='published'))
   from app_private.ml_recognitions
  ),
  'talk',jsonb_build_object('openReports',(select count(*) from app_private.talk_reports where closed_at is null)),
  'mediaTeam',jsonb_build_object('tasksInReview',(select count(*) from app_private.media_team_tasks where state='review')),
  'concert',(
   select jsonb_build_object('activeEvents',count(*),'nextEventDate',min(event_date))
   from app_private.concert_events where status='active' and event_date>=today
  )
 );
end
$$;

revoke all on function public.studio_owner_summary() from public,anon,authenticated,service_role;
grant execute on function public.studio_owner_summary() to authenticated;
commit;
