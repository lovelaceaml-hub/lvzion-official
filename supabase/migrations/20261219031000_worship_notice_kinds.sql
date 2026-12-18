-- Worship Duty notices and the shared phone settings (thread A1, after notifications PR 181, December 19, 2026).
-- Notices to leaders that something waits in their review queue use kind 'reviews', so a manager's "Review queues"
-- switch decides them: a swap the teammate accepted (waiting for a leader) and a cover ask that ended without
-- anyone. Member-facing notices keep the shared default (asks when an answer is needed, else changes). Only
-- Worship Duty's own rows with no kind are touched. Needs 20261218200500 and 20261218235500.
begin;
create function app_private.worship_notice_kind() returns trigger language plpgsql set search_path='' as $$
begin
 if new.kind is null and new.module_id=app_private.worship_module_id() then new.kind:='reviews';end if;
 return new;
end $$;
create trigger worship_notice_kind before insert on app_private.module_notices for each row
 when (new.external_reference like 'swap-accepted:%' or new.external_reference like 'cover-end:%') execute function app_private.worship_notice_kind();
revoke all on function app_private.worship_notice_kind() from public,anon,authenticated;
commit;
