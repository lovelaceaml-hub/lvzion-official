-- Mother's Love notices for reviewers and leaders (one app plan ml-s03 and ml-s09; build thread A2, 2026-12-18).
-- Uses the shared notification service (20261218200500_notification_channels): each notice also reaches the phones
-- of members who turned on that kind. Nothing here names a member or quotes a recognition, and no AI reads anything.
--
-- * ml-s03, daily waiting count: from 7 AM Las Vegas, when recognitions wait in review, every reviewer (ml-d09) gets
--   one "reviews" notice for the day. It is marked read once nothing waits, and an older day's notice is marked
--   read when a new day starts, so Home and the sheep only ever count today's.
-- * ml-s09, monthly totals: in the first week of a month, from 7 AM, every reviewer gets one "announcements" notice
--   with last month's totals (recognitions, expressions and the three most used expressions). Counts only.
-- * app_private.ml_queue_notices() does both and is safe to run any number of times. pg_cron runs it every hour where
--   it exists (a no-op in the PGlite test database). Undo: select cron.unschedule('lvz-mothers-love-notices');
-- * ml_waiting() gives a reviewer the waiting count for the sheep (lib/mothers-love/frame.ts); others get null.
begin;

-- Names as in lib/mothers-love/catalog.ts (tests/mothers-love-notices-database.test.ts keeps them equal).
create function app_private.ml_expression_names() returns text[] language sql immutable set search_path='' as $$
 select array['Greeting','Gratitude','Apology','Inclusiveness','Concession','Respect','Encouragement','Consideration','Compliment']::text[]
$$;

-- The one-line monthly message, at most 140 characters.
create function app_private.ml_month_summary(p_month date) returns text language plpgsql stable set search_path='' as $$
declare agg jsonb:=app_private.ml_aggregate(p_month,(p_month+interval '1 month')::date-1); top text;
begin
 if coalesce((agg->>'recognitions')::integer,0)=0 then return null;end if;
 select string_agg(x.name||' '||x.n,', ' order by x.n desc,x.i) into top from (
  select y.i,y.name,y.n from (
   select i,(app_private.ml_expression_names())[i] name,(agg->'expressionCounts'->>(i-1))::integer n from generate_series(1,9) i
  ) y where y.n>0 order by y.n desc,y.i limit 3
 ) x;
 return left(to_char(p_month,'FMMonth')||': '||(agg->>'recognitions')||' recognitions, '||(agg->>'expressionTotal')||' expressions'
  ||case when top is not null then '. Most: '||top else '' end||'.',140);
end $$;

create function app_private.ml_clear_waiting(p_day date) returns integer language plpgsql volatile security definer set search_path='' as $$
declare m uuid:=app_private.ml_module_id(); done integer;
begin
 update app_private.module_notices n set read_at=greatest(clock_timestamp(),n.created_at)
  where n.module_id=m and n.read_at is null and n.external_reference like 'ml-waiting:%'
   and (p_day is null or n.external_reference not like 'ml-waiting:'||p_day::text||':%');
 get diagnostics done=row_count;
 return done;
end $$;

create function app_private.ml_queue_notices(p_now timestamptz default clock_timestamp()) returns integer
language plpgsql volatile security definer set search_path='' as $$
declare local_now timestamp:=p_now at time zone 'America/Los_Angeles'; today date:=local_now::date;
 m uuid:=app_private.ml_module_id(); held integer; added integer:=0; c integer; month_start date; line text;
begin
 if m is null or not app_private.ml_live() then return 0;end if;
 select count(*)::integer into held from app_private.ml_recognitions where status='held';
 -- Only today's waiting notice stays unread, and none once nothing waits.
 perform app_private.ml_clear_waiting(case when held>0 then today end);
 if local_now::time<time '07:00' then return 0;end if;
 if held>0 then
  insert into app_private.module_notices(module_id,recipient_member_id,requires_action,kind,external_reference)
   select m,mem.id,true,'reviews','ml-waiting:'||today::text||':'||mem.id::text from public.members mem
   where app_private.has_member_account(mem.id) and app_private.ml_reviewer(mem.id)
   on conflict(module_id,external_reference) where external_reference is not null do nothing;
  get diagnostics c=row_count;added:=added+c;
 end if;
 if extract(day from today)<=7 then
  month_start:=(date_trunc('month',today)-interval '1 month')::date;
  line:=app_private.ml_month_summary(month_start);
  if line is not null then
   insert into app_private.module_notices(module_id,recipient_member_id,requires_action,kind,summary,external_reference)
    select m,mem.id,false,'announcements',line,'ml-month:'||to_char(month_start,'YYYY-MM')||':'||mem.id::text from public.members mem
    where app_private.has_member_account(mem.id) and app_private.ml_reviewer(mem.id)
    on conflict(module_id,external_reference) where external_reference is not null do nothing;
   get diagnostics c=row_count;added:=added+c;
  end if;
 end if;
 return added;
end $$;

-- As soon as the last waiting one is reviewed (or deleted), today's notice is marked read.
create function app_private.ml_waiting_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from app_private.ml_recognitions where status='held') then perform app_private.ml_clear_waiting(null);end if;
 return null;
exception when others then
 return null; -- never fails the review itself
end $$;
create trigger ml_waiting_changed after update or delete on app_private.ml_recognitions
 for each statement execute function app_private.ml_waiting_changed();

-- The sheep's count for reviewers; null for everyone else (so the sheep stays quiet without an error).
create function app_private.ml_waiting() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();
begin
 if not app_private.ml_reviewer(a) then return null;end if;
 return jsonb_build_object('count',(select count(*)::integer from app_private.ml_recognitions where status='held'));
end $$;
create function public.ml_waiting() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.ml_waiting()$$;

revoke all on function app_private.ml_expression_names(),app_private.ml_month_summary(date),app_private.ml_clear_waiting(date),
 app_private.ml_queue_notices(timestamptz),app_private.ml_waiting_changed(),app_private.ml_waiting() from public,anon,authenticated,service_role;
revoke all on function public.ml_waiting() from public,anon,authenticated,service_role;
grant execute on function app_private.ml_waiting() to authenticated;
grant execute on function public.ml_waiting() to authenticated;

do $outer$
begin
 if not exists(select 1 from pg_available_extensions where name='pg_cron') then
  raise notice 'pg_cron is not available; the Mother''s Love notices were not scheduled';
  return;
 end if;
 create extension if not exists pg_cron;
 perform cron.schedule('lvz-mothers-love-notices','7 * * * *','select app_private.ml_queue_notices()');
end $outer$;
commit;
