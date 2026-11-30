begin;

-- Anthony, 2026-11-30: a failed concert email waits for the next daily run instead of
-- being retried at once. Before this, a brief mail outage could use all three attempts
-- within one run, and the next day's catch-up could not queue the message again.
-- A failed row becomes claimable again an hour after its last attempt, so only a later
-- run (the cron runs once a day) retries it. Stuck 'sending' rows still recover after
-- ten minutes. Same signature, so existing grants stay in place.
create or replace function app_private.concert_outreach_claim(p_event_id uuid, p_kind text, p_limit integer) returns jsonb
language sql security definer set search_path = '' as $$
  with picked as (
    select o.id from app_private.concert_outreach o
    where o.event_id = p_event_id and o.kind = p_kind and o.attempts < 3
      and (o.status = 'pending'
           or (o.status = 'failed' and o.updated_at < now() - interval '1 hour')
           or (o.status = 'sending' and o.updated_at < now() - interval '10 minutes'))
    order by o.created_at, o.id
    limit least(greatest(p_limit, 1), 50)
    for update skip locked
  ), claimed as (
    update app_private.concert_outreach o set status = 'sending', attempts = o.attempts + 1, updated_at = now()
    from picked where o.id = picked.id
    returning o.id, o.recipient, o.payload, o.attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', recipient, 'payload', payload, 'attempt', attempts)), '[]'::jsonb)
  from claimed
$$;

commit;
