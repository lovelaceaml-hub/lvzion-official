begin;

create function public.studio_owner_job_health()
returns table (
 job text, started_at timestamptz, finished_at timestamptz, outcome text,
 completed integer, failed integer, waiting integer, last_success_at timestamptz, stale boolean
)
language plpgsql stable security definer set search_path='' as $$
begin
 if app_private.is_owner(app_private.current_member_id()) is not true then
  raise exception 'Owner required' using errcode='42501';
 end if;

 return query
 select expected.job, r.started_at, r.finished_at, r.outcome, r.completed, r.failed, r.waiting,
        r.last_success_at,
        -- Both jobs run daily. Allow two hours for a delayed receipt.
        coalesce(r.started_at < statement_timestamp() - interval '26 hours', false)
 from (values ('talk-maintenance', 1), ('concert-outreach', 2)) as expected(job, position)
 left join app_private.platform_cron_receipts r on r.job = expected.job
 order by expected.position;
end
$$;

revoke all on function public.studio_owner_job_health() from public,anon,authenticated,service_role;
grant execute on function public.studio_owner_job_health() to authenticated;

commit;
