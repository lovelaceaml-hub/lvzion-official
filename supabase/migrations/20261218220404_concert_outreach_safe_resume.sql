begin;

-- Existing failure rows have no proof of SMTP rejection. Only new, explicit
-- transient rejections are replayable. An interrupted in-flight send is held.
alter table app_private.concert_outreach
  add column safe_retry boolean not null default false;

create or replace function app_private.concert_outreach_claim(p_event_id uuid, p_kind text, p_limit integer) returns jsonb
language sql security definer set search_path = '' as $$
  with picked as (
    select o.id from app_private.concert_outreach o
    where o.event_id = p_event_id and o.kind = p_kind and o.attempts < 3
      and (o.status = 'pending'
           or (o.status = 'failed' and o.safe_retry and o.updated_at < now() - interval '1 hour'))
    order by o.created_at, o.id
    limit least(greatest(p_limit, 1), 50)
    for update skip locked
  ), claimed as (
    update app_private.concert_outreach o set status = 'sending', attempts = o.attempts + 1, safe_retry = false, updated_at = now()
    from picked where o.id = picked.id
    returning o.id, o.recipient, o.payload, o.attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', recipient, 'payload', payload, 'attempt', attempts)), '[]'::jsonb)
  from claimed
$$;

create function app_private.concert_outreach_resolve(p_id uuid, p_attempt integer, p_outcome text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_outcome is null or p_outcome not in ('accepted','transient_rejection','terminal_failure') then
    raise exception 'Unknown outreach outcome' using errcode = '22023';
  end if;
  update app_private.concert_outreach
  set status = case when p_outcome = 'accepted' then 'sent' else 'failed' end,
      safe_retry = p_outcome = 'transient_rejection', updated_at = now()
  where id = p_id and attempts = p_attempt and status = 'sending';
  return found;
end;
$$;
create function public.concert_outreach_resolve(p_id uuid, p_attempt integer, p_outcome text) returns boolean
language sql security invoker set search_path = '' as $$
  select app_private.concert_outreach_resolve(p_id, p_attempt, p_outcome)
$$;

create function app_private.concert_outreach_waiting(p_event_id uuid, p_kind text) returns integer
language sql security definer set search_path = '' as $$
  select count(*)::integer from app_private.concert_outreach
  where event_id = p_event_id and kind = p_kind and status <> 'sent'
$$;
create function public.concert_outreach_waiting(p_event_id uuid, p_kind text) returns integer
language sql security invoker set search_path = '' as $$
  select app_private.concert_outreach_waiting(p_event_id, p_kind)
$$;

revoke all on function app_private.concert_outreach_resolve(uuid,integer,text),
  public.concert_outreach_resolve(uuid,integer,text), app_private.concert_outreach_waiting(uuid,text),
  public.concert_outreach_waiting(uuid,text) from public, anon, authenticated;
grant execute on function app_private.concert_outreach_resolve(uuid,integer,text),
  public.concert_outreach_resolve(uuid,integer,text), app_private.concert_outreach_waiting(uuid,text),
  public.concert_outreach_waiting(uuid,text) to service_role;

commit;
