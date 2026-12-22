begin;

create or replace function public.assistant_begin_v2(p_chat uuid,p_message text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare result jsonb; question bigint; chat uuid; actor uuid;
begin
 -- An existing chat is locked before daily usage in both reservation and refund.
 -- A new chat is not visible to a refund until its creating transaction commits.
 if p_chat is not null then
  actor:=app_private.assistant_actor();
  perform 1 from app_private.assistant_chats where id=p_chat and member_id=actor for update;
  if not found then raise exception 'Chat not found' using errcode='LVZ04';end if;
 end if;
 result:=app_private.assistant_begin(p_chat,p_message);
 chat:=(result->>'chatId')::uuid;
 select id into strict question from app_private.assistant_messages
  where chat_id=chat and role='member' order by id desc limit 1;
 update app_private.assistant_messages set question_state='open',question_day=app_private.assistant_today() where id=question;
 return result||jsonb_build_object('questionId',question::text);
end $$;

commit;
