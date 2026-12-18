-- Additive Got it storage and RPCs. The existing workspace and both public feeds are unchanged.
begin;

create table app_private.announcement_acknowledgments (
  announcement_id uuid not null references app_private.announcements(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete restrict,
  acknowledged_at timestamptz not null default clock_timestamp(),
  primary key (announcement_id, member_id)
);
alter table app_private.announcement_acknowledgments enable row level security;
revoke all on app_private.announcement_acknowledgments from public, anon, authenticated, service_role;
comment on table app_private.announcement_acknowledgments is
  'merge: stays. Acknowledgment history stays with the member record that performed the action.';

create function app_private.announcements_acknowledge(p_announcement_id uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  actor uuid := app_private.current_member_id();
  today date := app_private.announcements_today();
begin
  if actor is null or not app_private.module_allowed(actor, app_private.announcements_module_id()) then
    raise exception 'ANN_DENIED' using errcode='42501';
  end if;

  -- Use audience membership alone. Management and authorship can broaden reads, not acknowledgments.
  -- Hold a share lock until the receipt commits so removal cannot race between the check and write.
  perform 1 from app_private.announcements n
  where n.id = p_announcement_id and n.removed_at is null
    and (n.starts_on is null or n.starts_on <= today)
    and (n.ends_on is null or n.ends_on >= today)
    and app_private.announcement_visible(actor, false, n.audience, n.group_id, n.unit_id, n.department_id, null) is true
  for share;
  if not found then
    raise exception 'ANN_NOT_FOUND' using errcode='P0002';
  end if;

  insert into app_private.announcement_acknowledgments(announcement_id, member_id)
  values(p_announcement_id, actor)
  on conflict (announcement_id, member_id) do nothing;
  return jsonb_build_object('ok', true, 'id', p_announcement_id);
end $$;

create function app_private.announcements_acknowledgment_workspace()
returns jsonb language sql stable security definer set search_path='' as $$
  with workspace as materialized (
    select app_private.announcements_workspace() as data,
           app_private.current_member_id() as actor,
           app_private.announcements_today() as today
  )
  select jsonb_set(w.data, '{items}', coalesce((
    select jsonb_agg(i.item || jsonb_build_object(
      'canAcknowledge', eligibility.allowed,
      'acknowledged', eligibility.allowed and exists (
        select 1 from app_private.announcement_acknowledgments a
        where a.announcement_id=n.id and a.member_id=w.actor
      )
    ) || case when (w.data->>'canPostEveryone')::boolean then jsonb_build_object(
      'acknowledgmentCount', (select count(*) from app_private.announcement_acknowledgments a where a.announcement_id=n.id)
    ) else '{}'::jsonb end order by i.position)
    from jsonb_array_elements(w.data->'items') with ordinality i(item, position)
    join app_private.announcements n on n.id = (i.item->>'id')::uuid
    cross join lateral (select (
      (n.starts_on is null or n.starts_on <= w.today)
      and app_private.announcement_visible(w.actor, false, n.audience, n.group_id, n.unit_id, n.department_id, null) is true
    ) as allowed) eligibility
  ), '[]'::jsonb))
  from workspace w
$$;

create function public.announcements_acknowledge(p_announcement_id uuid)
returns jsonb language sql volatile security invoker set search_path='' as $$
  select app_private.announcements_acknowledge(p_announcement_id)
$$;
create function public.announcements_acknowledgment_workspace()
returns jsonb language sql stable security invoker set search_path='' as $$
  select app_private.announcements_acknowledgment_workspace()
$$;

revoke all on function app_private.announcements_acknowledge(uuid), public.announcements_acknowledge(uuid),
  app_private.announcements_acknowledgment_workspace(), public.announcements_acknowledgment_workspace()
  from public, anon, authenticated, service_role;
grant execute on function app_private.announcements_acknowledge(uuid), public.announcements_acknowledge(uuid),
  app_private.announcements_acknowledgment_workspace(), public.announcements_acknowledgment_workspace()
  to authenticated;

commit;
