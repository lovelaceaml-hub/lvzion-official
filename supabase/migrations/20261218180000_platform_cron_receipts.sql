begin;

-- One counts-only receipt per known schedule. Not a member-facing API or replay queue.
create table app_private.platform_cron_receipts (
 job text primary key check (job in ('concert-outreach','talk-maintenance')),
 started_at timestamptz not null,
 finished_at timestamptz not null,
 outcome text not null check (outcome in ('succeeded','partial','failed')),
 completed integer check (completed >= 0),
 failed integer check (failed >= 0),
 waiting integer check (waiting >= 0),
 last_success_at timestamptz
);
alter table app_private.platform_cron_receipts enable row level security;
revoke all on app_private.platform_cron_receipts from public,anon,authenticated;
grant select,insert,update on app_private.platform_cron_receipts to service_role;

create function public.lvz_cron_receipt_record(
 p_job text,p_started_at timestamptz,p_outcome text,p_completed integer,p_failed integer,p_waiting integer
) returns void language sql security invoker set search_path='' as $$
 insert into app_private.platform_cron_receipts as prev
  (job,started_at,finished_at,outcome,completed,failed,waiting,last_success_at)
 values (p_job,p_started_at,pg_catalog.clock_timestamp(),p_outcome,p_completed,p_failed,p_waiting,
  case p_outcome when 'succeeded' then p_started_at end)
 on conflict(job) do update set
  started_at=greatest(prev.started_at,excluded.started_at),
  finished_at=case when excluded.started_at>=prev.started_at then excluded.finished_at else prev.finished_at end,
  outcome=case when excluded.started_at>=prev.started_at then excluded.outcome else prev.outcome end,
  completed=case when excluded.started_at>=prev.started_at then excluded.completed else prev.completed end,
  failed=case when excluded.started_at>=prev.started_at then excluded.failed else prev.failed end,
  waiting=case when excluded.started_at>=prev.started_at then excluded.waiting else prev.waiting end,
  last_success_at=greatest(prev.last_success_at,excluded.last_success_at)
$$;
revoke all on function public.lvz_cron_receipt_record(text,timestamptz,text,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.lvz_cron_receipt_record(text,timestamptz,text,integer,integer,integer) to service_role;

commit;
