-- Undo of supabase/migrations/20261226050000_worship_switch_day.sql.
-- Puts back the earlier guard on held duties (20261224050000) and removes the switch day functions. It stops if any
-- held label was already changed or opened, because worship_roster_hold_changes is then the only record of what it said:
-- save that table first. Afterwards, mark the migration as reverted in the ledger.
begin;
do $$ begin
 if exists(select 1 from app_private.worship_roster_hold_changes) then raise exception 'Save worship_roster_hold_changes first.'; end if;
end $$;
create or replace function app_private.worship_roster_hold_guard() returns trigger
 language plpgsql set search_path='' as $$
begin
 if not old.legacy_held then
  if tg_op='DELETE' then return old; end if;
  return new;
 end if;
 if tg_op='UPDATE' and not new.legacy_held and new.member_id is null
    and (new.service_id,new.duty_id)=(old.service_id,old.duty_id)
    and exists(select 1 from app_private.worship_roster_holds h where h.service_id=old.service_id and h.duty_id=old.duty_id and h.attached_at is not null) then
  return new;
 end if;
 raise exception 'This legacy assignment is waiting for a match.' using errcode='23514';
end $$;
drop function public.worship_roster_hold_refresh(jsonb),public.worship_roster_hold_release(boolean),public.worship_switch_matches(),public.worship_sheet_export(date,date);
drop function app_private.worship_roster_hold_refresh(jsonb),app_private.worship_roster_hold_release(boolean),app_private.worship_switch_matches(),app_private.worship_sheet_export(date,date);
drop function app_private.worship_roster_hold_open(uuid,text,text);
drop table app_private.worship_roster_hold_changes;
notify pgrst,'reload schema';
commit;
