-- Refresh Talk's department header and existing cards after service changes.
begin;
create function app_private.talk_department_signal_service()
returns trigger language plpgsql security definer set search_path='' as $$
declare
 v_space uuid;
begin
 -- Version-only updates are covered by the existing duty-level signals.
 if tg_op='UPDATE' and
    (old.worship_type,old.period,old.begins_at,old.status)
      is not distinct from (new.worship_type,new.period,new.begins_at,new.status) then
  return null;
 end if;

 for v_space in
  select s.id
  from app_private.talk_spaces s
  where s.kind='department' and (
   exists (
    select 1 from app_private.worship_duties d
    where d.department_key=s.department_key and (
     (old.status='published' and app_private.worship_has_duty(old.worship_type,old.period,d.id))
     or (new.status='published' and app_private.worship_has_duty(new.worship_type,new.period,d.id))
    )
   )
   or exists (
    select 1 from app_private.talk_cards c
    where c.space_id=s.id and c.card='cover' and c.service_id in (old.id,new.id)
   )
  )
 loop
  perform app_private.talk_signal(v_space);
 end loop;
 return null;
end $$;

revoke all on function app_private.talk_department_signal_service() from public,anon,authenticated,service_role;
create trigger talk_department_signal_service
 after insert or update or delete on app_private.worship_services
 for each row execute function app_private.talk_department_signal_service();
commit;
