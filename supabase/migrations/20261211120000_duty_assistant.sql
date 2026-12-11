-- LV Zion assistant: private chats, messages, Yes/No proposals and the 30-per-day question limit.
-- Covers every app area the signed-in member can use. Seeds nothing.
--
-- Rules enforced here, not in the browser:
--  * Every row belongs to one member; only that member's own session reaches it, through the
--    functions below. Tables have RLS on and no API-role grants.
--  * A proposal can be carried out only after assistant_answer(...,'yes') claims it, once. The server
--    then runs that module's own command function with the member's own session, so each module's
--    existing permission checks apply at save time, and records the outcome with assistant_settle.
--    'no' writes nothing.
--  * 30 questions per member per America/Los_Angeles day, reserved atomically.
--  * Chats with no activity for 3 days are archived on read (never deleted).
begin;

create table app_private.assistant_chats(
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.members(id) on delete cascade,
 title text not null check(char_length(title) between 1 and 80),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 archived_at timestamptz
);
create index assistant_chats_member_updated on app_private.assistant_chats(member_id,updated_at desc);

create table app_private.assistant_messages(
 id bigint generated always as identity primary key,
 chat_id uuid not null references app_private.assistant_chats(id) on delete cascade,
 role text not null check(role in ('member','assistant')),
 body text not null check(char_length(body) between 1 and 4000),
 created_at timestamptz not null default now()
);
create index assistant_messages_chat on app_private.assistant_messages(chat_id,id);

create table app_private.assistant_proposals(
 id uuid primary key default gen_random_uuid(),
 chat_id uuid not null references app_private.assistant_chats(id) on delete cascade,
 message_id bigint not null references app_private.assistant_messages(id) on delete cascade,
 member_id uuid not null references public.members(id) on delete cascade,
 summary text not null check(char_length(summary) between 1 and 300),
 changes jsonb not null check(jsonb_typeof(changes)='array'),
 command jsonb not null check(jsonb_typeof(command)='object'),
 status text not null default 'pending' check(status in ('pending','running','accepted','declined','expired','failed')),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '24 hours',
 answered_at timestamptz,
 failure_code text
);
create index assistant_proposals_chat on app_private.assistant_proposals(chat_id,status);

create table app_private.assistant_daily_usage(
 member_id uuid not null references public.members(id) on delete cascade,
 day date not null,
 questions integer not null default 0 check(questions between 0 and 30),
 primary key(member_id,day)
);

-- Defense in depth: RLS allows only the member's own rows even if a grant is ever added.
alter table app_private.assistant_chats enable row level security;
alter table app_private.assistant_messages enable row level security;
alter table app_private.assistant_proposals enable row level security;
alter table app_private.assistant_daily_usage enable row level security;
create policy assistant_chats_own on app_private.assistant_chats for all to authenticated
 using(member_id=app_private.current_member_id()) with check(member_id=app_private.current_member_id());
create policy assistant_messages_own on app_private.assistant_messages for all to authenticated
 using(exists(select 1 from app_private.assistant_chats c where c.id=chat_id and c.member_id=app_private.current_member_id()))
 with check(exists(select 1 from app_private.assistant_chats c where c.id=chat_id and c.member_id=app_private.current_member_id()));
create policy assistant_proposals_own on app_private.assistant_proposals for all to authenticated
 using(member_id=app_private.current_member_id()) with check(member_id=app_private.current_member_id());
create policy assistant_usage_own on app_private.assistant_daily_usage for all to authenticated
 using(member_id=app_private.current_member_id()) with check(member_id=app_private.current_member_id());
revoke all on app_private.assistant_chats,app_private.assistant_messages,app_private.assistant_proposals,app_private.assistant_daily_usage from public,anon,authenticated;

-- Error codes the server maps to HTTP: LVZ29 daily limit (429), LVZ04 not found (404), LVZ09 stale (409).
create function app_private.assistant_actor() returns uuid language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();
begin
 -- Any signed-in member with a linked account. What each area shows or allows is decided by that
 -- area's own functions, which the server calls with the member's session.
 if v_actor is null then raise exception 'Not authorized' using errcode='42501';end if;
 return v_actor;
end $$;

create function app_private.assistant_today() returns date language sql stable set search_path='' as $$
 select (now() at time zone 'America/Los_Angeles')::date
$$;

create function app_private.assistant_remaining(p_actor uuid) returns integer language sql stable set search_path='' as $$
 select 30-coalesce((select questions from app_private.assistant_daily_usage where member_id=p_actor and day=app_private.assistant_today()),0)
$$;

-- Start a question: check the chat, reserve one of today's 30, record the member's message.
-- Returns the chat id, what is left today, and this chat's recent messages for context.
create function app_private.assistant_begin(p_chat uuid,p_message text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid:=app_private.assistant_actor();v_chat uuid:=p_chat;v_text text:=btrim(coalesce(p_message,''));v_used integer;
begin
 if char_length(v_text) not between 1 and 500 then raise exception 'Invalid message' using errcode='22023';end if;
 if v_chat is not null and not exists(select 1 from app_private.assistant_chats where id=v_chat and member_id=v_actor) then
  raise exception 'Chat not found' using errcode='LVZ04';
 end if;
 insert into app_private.assistant_daily_usage as u(member_id,day,questions) values(v_actor,app_private.assistant_today(),1)
 on conflict(member_id,day) do update set questions=u.questions+1 where u.questions<30
 returning questions into v_used;
 if v_used is null then raise exception 'Daily question limit reached' using errcode='LVZ29';end if;
 if v_chat is null then
  insert into app_private.assistant_chats(member_id,title) values(v_actor,left(regexp_replace(v_text,'\s+',' ','g'),80)) returning id into v_chat;
 else
  update app_private.assistant_chats set updated_at=now(),archived_at=null where id=v_chat;
  -- A new question supersedes an unanswered proposal in the same chat.
  update app_private.assistant_proposals set status='expired',answered_at=now() where chat_id=v_chat and status='pending';
 end if;
 insert into app_private.assistant_messages(chat_id,role,body) values(v_chat,'member',v_text);
 return jsonb_build_object('chatId',v_chat,'remaining',30-v_used,'history',coalesce((
  select jsonb_agg(jsonb_build_object('role',m.role,'text',m.body,'at',m.created_at) order by m.id)
  from (select * from app_private.assistant_messages where chat_id=v_chat order by id desc limit 21) m),'[]'::jsonb));
end $$;

-- Give back a reserved question when no answer could be produced (AI unavailable).
create function app_private.assistant_release(p_chat uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid:=app_private.assistant_actor();
begin
 if not exists(select 1 from app_private.assistant_chats where id=p_chat and member_id=v_actor) then raise exception 'Chat not found' using errcode='LVZ04';end if;
 update app_private.assistant_daily_usage set questions=greatest(questions-1,0) where member_id=v_actor and day=app_private.assistant_today();
 return jsonb_build_object('remaining',app_private.assistant_remaining(v_actor));
end $$;

-- Record the assistant's answer, with an optional pending proposal. Nothing is saved to the schedule here.
create function app_private.assistant_reply(p_chat uuid,p_text text,p_proposal jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid:=app_private.assistant_actor();v_message bigint;v_proposal uuid;
begin
 if not exists(select 1 from app_private.assistant_chats where id=p_chat and member_id=v_actor) then raise exception 'Chat not found' using errcode='LVZ04';end if;
 if char_length(btrim(coalesce(p_text,''))) not between 1 and 4000 then raise exception 'Invalid reply' using errcode='22023';end if;
 insert into app_private.assistant_messages(chat_id,role,body) values(p_chat,'assistant',btrim(p_text)) returning id into v_message;
 update app_private.assistant_chats set updated_at=now(),archived_at=null where id=p_chat;
 if p_proposal is not null and jsonb_typeof(p_proposal)='object' then
  if octet_length(p_proposal::text)>12000 or jsonb_typeof(p_proposal->'command') is distinct from 'object'
   or jsonb_typeof(p_proposal->'command'->'area') is distinct from 'string'
   or jsonb_typeof(p_proposal->'changes') is distinct from 'array' or char_length(coalesce(p_proposal->>'summary','')) not between 1 and 300 then
   raise exception 'Invalid proposal' using errcode='22023';
  end if;
  insert into app_private.assistant_proposals(chat_id,message_id,member_id,summary,changes,command)
  values(p_chat,v_message,v_actor,p_proposal->>'summary',p_proposal->'changes',p_proposal->'command') returning id into v_proposal;
 end if;
 return jsonb_build_object('proposalId',v_proposal,'remaining',app_private.assistant_remaining(v_actor));
end $$;

-- The member's Yes or No. Yes claims the proposal once and hands back the stored command; the server
-- then runs it with the member's own session and reports the result through assistant_settle.
create function app_private.assistant_answer(p_proposal uuid,p_answer text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid:=app_private.assistant_actor();v_row app_private.assistant_proposals;
begin
 if p_answer is null or p_answer not in ('yes','no') then raise exception 'Invalid answer' using errcode='22023';end if;
 select * into v_row from app_private.assistant_proposals where id=p_proposal and member_id=v_actor for update;
 if not found then raise exception 'Proposal not found' using errcode='LVZ04';end if;
 if v_row.status='pending' and v_row.expires_at<=now() then
  update app_private.assistant_proposals set status='expired',answered_at=now() where id=v_row.id;
  return jsonb_build_object('summary',v_row.summary,'status','expired','remaining',app_private.assistant_remaining(v_actor));
 end if;
 if v_row.status<>'pending' then raise exception 'Proposal already answered' using errcode='LVZ09';end if;
 update app_private.assistant_proposals set status=case when p_answer='yes' then 'running' else 'declined' end,answered_at=now() where id=v_row.id;
 return jsonb_build_object('summary',v_row.summary,'status',case when p_answer='yes' then 'running' else 'declined' end,
  'command',case when p_answer='yes' then v_row.command end,'remaining',app_private.assistant_remaining(v_actor));
end $$;

-- Outcome of a claimed Yes: p_code null means the module accepted the command.
create function app_private.assistant_settle(p_proposal uuid,p_code text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid:=app_private.assistant_actor();v_status text:=case when p_code is null then 'accepted' else 'failed' end;
begin
 update app_private.assistant_proposals set status=v_status,failure_code=left(p_code,16) where id=p_proposal and member_id=v_actor and status='running';
 if not found then raise exception 'Proposal not running' using errcode='LVZ09';end if;
 return jsonb_build_object('status',v_status,'remaining',app_private.assistant_remaining(v_actor));
end $$;

-- Add a short assistant note to a chat (the outcome of a Yes or No), so the history keeps it.
create function app_private.assistant_note(p_proposal uuid,p_text text) returns void
language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid:=app_private.assistant_actor();v_chat uuid;
begin
 select chat_id into v_chat from app_private.assistant_proposals where id=p_proposal and member_id=v_actor and status<>'pending';
 if v_chat is null then raise exception 'Proposal not found' using errcode='LVZ04';end if;
 insert into app_private.assistant_messages(chat_id,role,body) values(v_chat,'assistant',left(btrim(p_text),4000));
 update app_private.assistant_chats set updated_at=now(),archived_at=null where id=v_chat;
end $$;

-- Recent (last 3 days) and archived chats. Archiving happens here, on read; nothing is deleted.
create function app_private.assistant_chat_list() returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid:=app_private.assistant_actor();
begin
 update app_private.assistant_chats set archived_at=now() where member_id=v_actor and archived_at is null and updated_at<now()-interval '3 days';
 return jsonb_build_object(
  'recent',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'updatedAt',updated_at) order by updated_at desc)
   from app_private.assistant_chats where member_id=v_actor and archived_at is null),'[]'::jsonb),
  'archived',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'updatedAt',updated_at) order by updated_at desc)
   from (select * from app_private.assistant_chats where member_id=v_actor and archived_at is not null order by updated_at desc limit 100) c),'[]'::jsonb),
  'remaining',app_private.assistant_remaining(v_actor));
end $$;

create function app_private.assistant_chat_detail(p_chat uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid:=app_private.assistant_actor();v_row app_private.assistant_chats;
begin
 update app_private.assistant_chats set archived_at=now() where id=p_chat and member_id=v_actor and archived_at is null and updated_at<now()-interval '3 days';
 select * into v_row from app_private.assistant_chats where id=p_chat and member_id=v_actor;
 if not found then raise exception 'Chat not found' using errcode='LVZ04';end if;
 update app_private.assistant_proposals set status='expired',answered_at=now() where chat_id=p_chat and status='pending' and expires_at<=now();
 return jsonb_build_object('id',v_row.id,'title',v_row.title,'archived',v_row.archived_at is not null,'messages',coalesce((
  select jsonb_agg(jsonb_build_object('role',m.role,'text',m.body,'at',m.created_at)||coalesce((
    select jsonb_build_object('proposal',jsonb_build_object('id',p.id,'summary',p.summary,'changes',p.changes,'status',p.status))
    from app_private.assistant_proposals p where p.message_id=m.id),'{}'::jsonb) order by m.id)
  from (select * from app_private.assistant_messages where chat_id=p_chat order by id desc limit 200) m),'[]'::jsonb));
end $$;

-- Invoker wrappers: the only entry points for API roles.
create function public.assistant_begin(p_chat uuid,p_message text) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.assistant_begin(p_chat,p_message)$$;
create function public.assistant_release(p_chat uuid) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.assistant_release(p_chat)$$;
create function public.assistant_reply(p_chat uuid,p_text text,p_proposal jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.assistant_reply(p_chat,p_text,p_proposal)$$;
create function public.assistant_answer(p_proposal uuid,p_answer text) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.assistant_answer(p_proposal,p_answer)$$;
create function public.assistant_settle(p_proposal uuid,p_code text) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.assistant_settle(p_proposal,p_code)$$;
create function public.assistant_note(p_proposal uuid,p_text text) returns void language sql volatile security invoker set search_path='' as $$select app_private.assistant_note(p_proposal,p_text)$$;
create function public.assistant_chat_list() returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.assistant_chat_list()$$;
create function public.assistant_chat_detail(p_chat uuid) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.assistant_chat_detail(p_chat)$$;

do $$declare f record;begin
 for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('app_private','public') and p.proname like 'assistant_%' loop
  execute format('revoke all on function %s from public,anon,authenticated',f.signature);
 end loop;
end$$;
grant execute on function
 app_private.assistant_begin(uuid,text),app_private.assistant_release(uuid),app_private.assistant_reply(uuid,text,jsonb),
 app_private.assistant_answer(uuid,text),app_private.assistant_settle(uuid,text),app_private.assistant_note(uuid,text),app_private.assistant_chat_list(),app_private.assistant_chat_detail(uuid),
 public.assistant_begin(uuid,text),public.assistant_release(uuid),public.assistant_reply(uuid,text,jsonb),
 public.assistant_answer(uuid,text),public.assistant_settle(uuid,text),public.assistant_note(uuid,text),public.assistant_chat_list(),public.assistant_chat_detail(uuid)
 to authenticated;
commit;
