-- Undo of supabase/migrations/20261226050000_worship_switch_day.sql.
-- Puts back the earlier guard on held duties and the earlier loader check (20261224050000), and removes the switch day functions. It stops if any
-- held label was already changed or opened, because worship_roster_hold_changes is then the only record of what it said:
-- save that table first. Afterwards, mark the migration as reverted in the ledger.
begin;
lock table app_private.worship_roster_hold_changes in access exclusive mode;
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
do $patch$
declare fn regprocedure:='app_private.worship_roster_hold_load(jsonb)'::regprocedure; body text:=pg_get_functiondef(fn);
 is_now text:=$t$c.starts_at=start_at and c.place='Main Sanctuary' and c.status<>'cancelled')$t$;
begin
 if position(is_now in body)=0 then raise exception 'The roster loader changed. Review this undo.'; end if;
 execute replace(body,is_now,$t$c.starts_at=start_at and c.place='Main Sanctuary')$t$);
end $patch$;
drop function public.worship_roster_hold_refresh(jsonb),public.worship_roster_hold_release(boolean,uuid[]),public.worship_switch_matches(),public.worship_sheet_export(date,date);
drop function app_private.worship_roster_hold_refresh(jsonb),app_private.worship_roster_hold_release(boolean,uuid[]),app_private.worship_switch_matches(),app_private.worship_sheet_export(date,date);
drop function app_private.worship_roster_hold_open(uuid,text,text),app_private.worship_roster_hold_unlisted();
drop table app_private.worship_roster_hold_changes;
notify pgrst,'reload schema';
commit;
