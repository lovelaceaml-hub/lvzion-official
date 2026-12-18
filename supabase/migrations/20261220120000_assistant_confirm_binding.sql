begin;

alter table app_private.assistant_messages
 add column question_state text check(question_state in ('open','answered','released')),
 add column question_day date;
alter table app_private.assistant_proposals
 add column question_id bigint unique references app_private.assistant_messages(id) on delete cascade;
update app_private.assistant_proposals set status='expired',answered_at=now()
 where status in ('pending','running');

-- Only the verified route persists answers and consumes confirmations. Module commands still run as the member.
revoke execute on function
 public.assistant_begin(uuid,text),app_private.assistant_begin(uuid,text),
 public.assistant_release(uuid),app_private.assistant_release(uuid),
 public.assistant_reply(uuid,text,jsonb),app_private.assistant_reply(uuid,text,jsonb),
 public.assistant_answer(uuid,text),app_private.assistant_answer(uuid,text),
 public.assistant_settle(uuid,text),app_private.assistant_settle(uuid,text),
 public.assistant_note(uuid,text),app_private.assistant_note(uuid,text)
 from authenticated;

create function public.assistant_begin_v2(p_chat uuid,p_message text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare result jsonb; question bigint; chat uuid;
begin
 result:=app_private.assistant_begin(p_chat,p_message);
 chat:=(result->>'chatId')::uuid;
 select id into strict question from app_private.assistant_messages
  where chat_id=chat and role='member' order by id desc limit 1;
 update app_private.assistant_messages set question_state='open',question_day=app_private.assistant_today() where id=question;
 return result||jsonb_build_object('questionId',question::text);
end $$;

create function public.assistant_reply_v2(p_actor uuid,p_chat uuid,p_question bigint,p_text text,p_proposal jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare message bigint; proposal uuid;
begin
 perform 1 from app_private.assistant_chats where id=p_chat and member_id=p_actor for update;
 if not found then raise exception 'Chat not found' using errcode='LVZ04';end if;
 if p_question is distinct from (select max(id) from app_private.assistant_messages where chat_id=p_chat and role='member') then
  raise exception 'Question superseded' using errcode='LVZ09';
 end if;
 update app_private.assistant_messages set question_state='answered'
  where id=p_question and chat_id=p_chat and question_state='open';
 if not found then raise exception 'Question closed' using errcode='LVZ09';end if;
 insert into app_private.assistant_messages(chat_id,role,body) values(p_chat,'assistant',btrim(p_text)) returning id into message;
 update app_private.assistant_chats set updated_at=now(),archived_at=null where id=p_chat;
 if p_proposal is not null then
  if octet_length(p_proposal::text)>40000 then raise exception 'Proposal too large' using errcode='22023';end if;
  insert into app_private.assistant_proposals(chat_id,message_id,member_id,summary,changes,command,question_id)
   values(p_chat,message,p_actor,p_proposal->>'summary',p_proposal->'changes',p_proposal->'command',p_question) returning id into proposal;
 end if;
 return jsonb_build_object('proposalId',proposal,'remaining',app_private.assistant_remaining(p_actor));
end $$;

create function public.assistant_release_v2(p_actor uuid,p_chat uuid,p_question bigint) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare reserved_day date; refunded boolean:=false;
begin
 perform 1 from app_private.assistant_chats where id=p_chat and member_id=p_actor for update;
 if not found then raise exception 'Chat not found' using errcode='LVZ04';end if;
 update app_private.assistant_messages set question_state='released'
  where id=p_question and chat_id=p_chat and question_state='open' returning question_day into reserved_day;
 if found then
  update app_private.assistant_daily_usage set questions=questions-1,released=released+1
   where member_id=p_actor and day=reserved_day and released<3 and questions>0;
  refunded:=found;
 end if;
 return jsonb_build_object('refunded',refunded,'remaining',app_private.assistant_remaining(p_actor));
end $$;

create function public.assistant_answer_v2(p_actor uuid,p_proposal uuid,p_answer text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare proposal app_private.assistant_proposals; chat uuid; outcome text;
begin
 if p_answer is null or p_answer not in ('yes','no') then raise exception 'Invalid answer' using errcode='22023';end if;
 select chat_id into chat from app_private.assistant_proposals where id=p_proposal and member_id=p_actor;
 if not found then raise exception 'Proposal not found' using errcode='LVZ04';end if;
 -- Same lock order as a new question or reply.
 perform 1 from app_private.assistant_chats where id=chat and member_id=p_actor for update;
 select * into proposal from app_private.assistant_proposals where id=p_proposal and member_id=p_actor for update;
 if not found then raise exception 'Proposal not found' using errcode='LVZ04';end if;
 if proposal.status='pending' then
  if proposal.question_id is null or proposal.expires_at<=now() or proposal.question_id is distinct from
   (select max(id) from app_private.assistant_messages where chat_id=chat and role='member') then
   outcome:='expired';
  else
   outcome:=case when p_answer='yes' then 'running' else 'declined' end;
  end if;
  update app_private.assistant_proposals set status=outcome,answered_at=now() where id=p_proposal;
  return jsonb_build_object('status',outcome,'claimed',outcome='running','summary',proposal.summary,
   'command',proposal.command,'remaining',app_private.assistant_remaining(p_actor));
 end if;
 if (p_answer='yes' and proposal.status in ('running','accepted','failed')) or (p_answer='no' and proposal.status='declined') then
  return jsonb_build_object('status',proposal.status,'claimed',false,'repeated',true,'summary',proposal.summary,
   'command',proposal.command,'code',proposal.failure_code,'remaining',app_private.assistant_remaining(p_actor));
 end if;
 raise exception 'Proposal already answered' using errcode='LVZ09';
end $$;

create function public.assistant_settle_v2(p_actor uuid,p_proposal uuid,p_code text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare outcome text:=case when p_code is null then 'accepted' else 'failed' end;
begin
 update app_private.assistant_proposals set status=outcome,failure_code=left(p_code,16)
  where id=p_proposal and member_id=p_actor and status='running' and question_id is not null;
 if not found then raise exception 'Proposal not running' using errcode='LVZ09';end if;
 return jsonb_build_object('status',outcome,'remaining',app_private.assistant_remaining(p_actor));
end $$;

create function public.assistant_note_v2(p_actor uuid,p_proposal uuid,p_text text) returns void
language sql volatile security definer set search_path='' as $$
 insert into app_private.assistant_messages(chat_id,role,body)
 select chat_id,'assistant',left(btrim(p_text),4000) from app_private.assistant_proposals
 where id=p_proposal and member_id=p_actor and status in ('accepted','declined','expired','failed');
$$;

revoke all on function public.assistant_begin_v2(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.assistant_begin_v2(uuid,text) to authenticated;
revoke all on function public.assistant_reply_v2(uuid,uuid,bigint,text,jsonb),public.assistant_release_v2(uuid,uuid,bigint),
 public.assistant_answer_v2(uuid,uuid,text),public.assistant_settle_v2(uuid,uuid,text),public.assistant_note_v2(uuid,uuid,text)
 from public,anon,authenticated,service_role;
grant execute on function public.assistant_reply_v2(uuid,uuid,bigint,text,jsonb),public.assistant_release_v2(uuid,uuid,bigint),
 public.assistant_answer_v2(uuid,uuid,text),public.assistant_settle_v2(uuid,uuid,text),public.assistant_note_v2(uuid,uuid,text)
 to service_role;

commit;
