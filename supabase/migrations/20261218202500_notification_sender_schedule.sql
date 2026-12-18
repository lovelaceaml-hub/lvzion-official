-- Wakes the phone notification sender (app/api/notifications/dispatch) from the database (plan ss-f10: jobs more
-- often than daily run on the database's own scheduler). Build thread A3, 2026-12-18.
--
-- * Right after something is queued for a phone (once per statement), and every 5 minutes as a safety net and for
--   the 6 PM reminders.
-- * The address and the shared secret live in Supabase Vault as lvz_push_dispatch_url and
--   lvz_push_dispatch_secret (the same value as CRON_SECRET in Vercel). Until both exist the wake does nothing, so
--   applying this migration sends nothing. The sender itself stays off until LVZ_PUSH_ENABLED=true.
-- * Needs pg_cron and pg_net. Where they are not available (the PGlite test database) the whole file is a no-op.
-- Undo: select cron.unschedule('lvz-push-sender'); drop trigger push_outbox_wake on app_private.push_outbox;
begin;
do $outer$
begin
 if (select count(*) from pg_available_extensions where name in ('pg_cron','pg_net'))<2 then
  raise notice 'pg_cron or pg_net is not available; the notification sender schedule was not set up';
  return;
 end if;
 create extension if not exists pg_cron;
 create extension if not exists pg_net with schema extensions;

 execute $f$
  create or replace function app_private.push_wake() returns void language plpgsql security definer set search_path='' as $b$
  declare target text; secret text;
  begin
   select decrypted_secret into target from vault.decrypted_secrets where name='lvz_push_dispatch_url';
   select decrypted_secret into secret from vault.decrypted_secrets where name='lvz_push_dispatch_secret';
   if target is null or secret is null or target !~ '^https://' then return; end if;
   perform net.http_post(url:=target,body:='{}'::jsonb,
    headers:=jsonb_build_object('Authorization','Bearer '||secret,'Content-Type','application/json'),timeout_milliseconds:=10000);
  exception when others then
   return; -- a failed wake never fails the change that queued the message
  end $b$
 $f$;
 execute $f$
  create or replace function app_private.push_outbox_wake() returns trigger language plpgsql security definer set search_path='' as $b$
  begin
   if exists(select 1 from added) then perform app_private.push_wake(); end if;
   return null;
  end $b$
 $f$;
 execute 'revoke all on function app_private.push_wake(),app_private.push_outbox_wake() from public,anon,authenticated,service_role';
 execute 'drop trigger if exists push_outbox_wake on app_private.push_outbox';
 execute 'create trigger push_outbox_wake after insert on app_private.push_outbox referencing new table as added for each statement execute function app_private.push_outbox_wake()';
 perform cron.schedule('lvz-push-sender','*/5 * * * *','select app_private.push_wake()');
end $outer$;
commit;
