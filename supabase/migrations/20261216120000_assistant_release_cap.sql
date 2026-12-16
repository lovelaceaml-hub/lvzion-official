-- Little Assistant: cap how many questions can be given back per day.
-- public.assistant_release is executable by every signed-in member (needed by the server on AI
-- failure), so a member holding their own session token could call it directly after each answer
-- and get unlimited AI questions. Allow at most 3 give-backs per member per Las Vegas day, so the
-- hard ceiling is 33 AI calls per member per day. Nothing else changes.
begin;
alter table app_private.assistant_daily_usage
 add column if not exists released integer not null default 0 check(released between 0 and 3);

create or replace function app_private.assistant_release(p_chat uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid:=app_private.assistant_actor();
begin
 if not exists(select 1 from app_private.assistant_chats where id=p_chat and member_id=v_actor) then raise exception 'Chat not found' using errcode='LVZ04';end if;
 update app_private.assistant_daily_usage set questions=greatest(questions-1,0),released=released+1
  where member_id=v_actor and day=app_private.assistant_today() and released<3 and questions>0;
 return jsonb_build_object('remaining',app_private.assistant_remaining(v_actor));
end $$;
revoke all on function app_private.assistant_release(uuid) from public,anon;
grant execute on function app_private.assistant_release(uuid) to authenticated;
commit;
