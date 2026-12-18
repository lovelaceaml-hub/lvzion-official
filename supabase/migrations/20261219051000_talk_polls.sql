-- Talk: small polls (Talk plan suggestion "Small polls": "'Which day suits?' as a card with choices", yes in Anthony's
-- Talk answers of 2026-12-18). Notes: docs/talk/README.md (Polls).
--
-- What this adds
-- 1. A poll is a top-level message whose text is the question, with 2 to 6 choices (talk_polls). One choice each, or
--    several when the writer allows it. An optional closing time up to 30 days ahead; the writer or a leader of the
--    space can close it early.
-- 2. Votes (talk_poll_votes) are seen by everyone who can read the space: counts on the card, names on tap, like
--    reactions. Changing or clearing a vote is allowed until the poll closes.
-- 3. Removing the poll's message removes its choices and votes at once; the 90 day clean up takes them with it.
-- 4. Commands poll.create, poll.vote and poll.close go through talk_command_more (talk_cmd_poll).
-- Hosted: tested migration; the coordinator decides the release (Anthony's rule of 2026-12-18).
-- Rollback (only while no poll exists): drop talk_poll_votes, talk_polls, talk_cmd_poll, talk_poll_json,
-- talk_poll_voters (both schemas), the two signal triggers and talk_poll_clear; restore talk_command_more and
-- talk_message_json from 20261219050000.
begin;

create table app_private.talk_polls(
 message_id uuid primary key references app_private.talk_messages on delete cascade,
 options text[] not null check(cardinality(options) between 2 and 6),
 multi boolean not null default false,
 closes_at timestamptz,
 closed_at timestamptz,
 closed_by uuid references public.members on delete set null
);
create table app_private.talk_poll_votes(
 message_id uuid not null references app_private.talk_polls on delete cascade,
 member_id uuid not null references public.members on delete cascade,
 choice smallint not null check(choice between 0 and 5),
 created_at timestamptz not null default clock_timestamp(),
 primary key(message_id,member_id,choice)
);
create index talk_poll_votes_member_idx on app_private.talk_poll_votes(member_id);
alter table app_private.talk_polls enable row level security;
alter table app_private.talk_poll_votes enable row level security;
revoke all on app_private.talk_polls,app_private.talk_poll_votes from public,anon,authenticated,service_role;

-- Votes and closing show up live, through the same text free signal as reactions.
create trigger talk_signal after insert or delete on app_private.talk_poll_votes for each row execute function app_private.talk_signal_reaction();
create trigger talk_signal after update on app_private.talk_polls for each row execute function app_private.talk_signal_reaction();

-- A removed poll keeps no choices or votes.
create function app_private.talk_poll_clear() returns trigger language plpgsql security definer set search_path='' as $$
begin delete from app_private.talk_polls where message_id=new.id;return null;end $$;
create trigger talk_poll_clear after update of deleted_at on app_private.talk_messages for each row
 when (new.deleted_at is not null and old.deleted_at is null) execute function app_private.talk_poll_clear();

create function app_private.talk_poll_open(v app_private.talk_polls) returns boolean language sql stable set search_path='' as $$
 select v.closed_at is null and (v.closes_at is null or v.closes_at>clock_timestamp()) $$;

-- ---- Commands ----
-- poll.create {spaceId, question, options, multi, closesAt?}; poll.vote {messageId, choices} (empty clears);
-- poll.close {messageId}.
create function app_private.talk_cmd_poll(p_actor uuid,p jsonb) returns jsonb language plpgsql volatile set search_path='' as $$
declare a uuid:=p_actor;op text:=p->>'op';s app_private.talk_spaces;m app_private.talk_messages;v app_private.talk_polls;
 v_text text;v_opts text[];v_at timestamptz;v_choices smallint[];begin
 if op='poll.create' then
  perform app_private.gg_keys(p,array['op','requestId','spaceId','question','options','multi'],array['closesAt']);
  select * into s from app_private.talk_spaces where id=app_private.gg_uuid(p->'spaceId');
  if not found or not app_private.talk_reads_space(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  if jsonb_typeof(p->'multi') is distinct from 'boolean' or jsonb_typeof(p->'options') is distinct from 'array'
   or jsonb_array_length(p->'options') not between 2 and 6 then raise exception 'TALK_POLL' using errcode='23514';end if;
  v_text:=app_private.talk_text(p->'question',300);
  if v_text is null then raise exception 'TALK_POLL' using errcode='23514';end if;
  select array_agg(app_private.talk_text(e,80) order by n) into v_opts from jsonb_array_elements(p->'options') with ordinality x(e,n);
  if array_position(v_opts,null) is not null
   or (select count(distinct lower(o)) from unnest(v_opts) o)<>cardinality(v_opts) then raise exception 'TALK_POLL' using errcode='23514';end if;
  if p ? 'closesAt' and p->'closesAt'<>'null'::jsonb then
   if jsonb_typeof(p->'closesAt') is distinct from 'string' or (p->>'closesAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+(Z|[+-][0-9]{2}:?[0-9]{2})$' then raise exception 'TALK_INVALID' using errcode='22023';end if;
   begin v_at:=(p->>'closesAt')::timestamptz;exception when others then raise exception 'TALK_INVALID' using errcode='22023';end;
   if v_at<clock_timestamp()+interval '5 minutes' or v_at>clock_timestamp()+interval '30 days' then raise exception 'TALK_POLL_TIME' using errcode='23514';end if;
  end if;
  if (select count(*) from app_private.talk_messages where author_id=a and created_at>clock_timestamp()-interval '1 day')>=200 then raise exception 'TALK_LIMIT' using errcode='23514';end if;
  insert into app_private.talk_messages(space_id,author_id,kind,body) values(s.id,a,'message',v_text) returning * into m;
  insert into app_private.talk_polls(message_id,options,multi,closes_at) values(m.id,v_opts,(p->>'multi')::boolean,v_at);
  -- Writing means you have read what came before (as when posting).
  insert into app_private.talk_reads(member_id,space_id,read_at) values(a,s.id,m.created_at)
   on conflict(member_id,space_id) do update set read_at=greatest(app_private.talk_reads.read_at,excluded.read_at);
  return jsonb_build_object('ok',true,'id',m.id);

 elsif op='poll.vote' then
  -- Not kept in the retry log: sending the same choices again changes nothing.
  perform app_private.gg_keys(p,array['op','requestId','messageId','choices']);
  m:=app_private.talk_load_message(app_private.gg_uuid(p->'messageId'),a);
  select * into v from app_private.talk_polls where message_id=m.id for update;
  if not found then raise exception 'TALK_INVALID' using errcode='22023';end if;
  if not app_private.talk_poll_open(v) then raise exception 'TALK_POLL_CLOSED' using errcode='23514';end if;
  if jsonb_typeof(p->'choices') is distinct from 'array' or jsonb_array_length(p->'choices')>6
   or exists(select 1 from jsonb_array_elements(p->'choices') e where jsonb_typeof(e)<>'number' or e::text !~ '^[0-9]$'
    or (e::text)::int>=cardinality(v.options)) then raise exception 'TALK_INVALID' using errcode='22023';end if;
  select coalesce(array_agg(distinct (e::text)::smallint),'{}') into v_choices from jsonb_array_elements(p->'choices') e;
  if cardinality(v_choices)>1 and not v.multi then raise exception 'TALK_INVALID' using errcode='22023';end if;
  delete from app_private.talk_poll_votes where message_id=m.id and member_id=a and choice<>all(v_choices);
  insert into app_private.talk_poll_votes(message_id,member_id,choice) select m.id,a,c from unnest(v_choices) c
   on conflict do nothing;
  return jsonb_build_object('ok',true,'id',m.id,'noReceipt',true);

 elsif op='poll.close' then
  perform app_private.gg_keys(p,array['op','requestId','messageId']);
  m:=app_private.talk_load_message(app_private.gg_uuid(p->'messageId'),a);
  select * into s from app_private.talk_spaces where id=m.space_id;
  select * into v from app_private.talk_polls where message_id=m.id for update;
  if not found then raise exception 'TALK_INVALID' using errcode='22023';end if;
  if m.author_id is distinct from a and not app_private.talk_moderates(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  if app_private.talk_poll_open(v) then
   update app_private.talk_polls set closed_at=clock_timestamp(),closed_by=a where message_id=m.id;
  end if;
  return jsonb_build_object('ok',true,'id',m.id);
 end if;
 return null;
end $$;

create or replace function app_private.talk_command_more(p_actor uuid,p jsonb) returns jsonb language plpgsql volatile set search_path='' as $$
begin
 case p->>'op'
  when 'message.forward' then return app_private.talk_cmd_forward(p_actor,p);
  when 'message.save' then return app_private.talk_cmd_save(p_actor,p);
  when 'poll.create','poll.vote','poll.close' then return app_private.talk_cmd_poll(p_actor,p);
  else return null;
 end case;
end $$;

-- ---- How a poll reads ----
create function app_private.talk_poll_json(m app_private.talk_messages,p_actor uuid,p_moderates boolean) returns jsonb language sql stable set search_path='' as $$
 select case when v.message_id is null or m.deleted_at is not null then null else jsonb_build_object(
  'options',(select jsonb_agg(jsonb_build_object('text',o.t,
    'count',(select count(*)::int from app_private.talk_poll_votes x where x.message_id=m.id and x.choice=o.n-1),
    'mine',exists(select 1 from app_private.talk_poll_votes x where x.message_id=m.id and x.choice=o.n-1 and x.member_id=p_actor))
   order by o.n) from unnest(v.options) with ordinality o(t,n)),
  'multi',v.multi,'closesAt',v.closes_at,'closed',not app_private.talk_poll_open(v),
  'voters',(select count(distinct x.member_id)::int from app_private.talk_poll_votes x where x.message_id=m.id),
  'canClose',app_private.talk_poll_open(v) and (m.author_id=p_actor or p_moderates)) end
 from (select 1) one left join app_private.talk_polls v on v.message_id=m.id $$;

create or replace function app_private.talk_message_json(m app_private.talk_messages,s app_private.talk_spaces,p_actor uuid,p_moderates boolean) returns jsonb language sql stable set search_path='' as $$
 select b||jsonb_build_object('forward',fw)
  -- A card with no note has nothing of its own to edit.
  ||case when fw is not null and m.body is null then jsonb_build_object('canEdit',false) else '{}'::jsonb end
  -- Only the writer learns how many have seen their message.
  ||case when m.author_id=p_actor and m.kind='message' and m.deleted_at is null
   then jsonb_build_object('seenBy',(select count(*)::int from app_private.talk_seen_ids(m,s))) else '{}'::jsonb end
  -- Saved and its reminder are the reader's own.
  ||jsonb_build_object('saved',sv.message_id is not null,'remindAt',sv.remind_at)
  -- A poll: choices with counts and the reader's own choice.
  ||jsonb_build_object('poll',app_private.talk_poll_json(m,p_actor,p_moderates))
 from (select app_private.talk_message_json_base(m,s,p_actor,p_moderates) b,app_private.talk_forward_json(m,p_actor) fw) x
  left join app_private.talk_saved sv on sv.member_id=p_actor and sv.message_id=m.id $$;

-- Who chose what, by name, for anyone who can read the space (like reactions).
create function app_private.talk_poll_voters(p_message uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.talk_actor();m app_private.talk_messages;s app_private.talk_spaces;v app_private.talk_polls;begin
 select * into m from app_private.talk_messages where id=p_message and deleted_at is null;
 if not found then raise exception 'TALK_DENIED' using errcode='42501';end if;
 select * into s from app_private.talk_spaces where id=m.space_id;
 if not app_private.talk_reads_space(a,s) then raise exception 'TALK_DENIED' using errcode='42501';end if;
 select * into v from app_private.talk_polls where message_id=m.id;
 if not found then raise exception 'TALK_INVALID' using errcode='22023';end if;
 return jsonb_build_object('options',(select jsonb_agg(jsonb_build_object('text',o.t,'people',coalesce((
   select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name) order by p.display_name,p.id)
   from app_private.talk_poll_votes x join public.members p on p.id=x.member_id where x.message_id=m.id and x.choice=o.n-1),'[]'::jsonb))
  order by o.n) from unnest(v.options) with ordinality o(t,n)));
end $$;
create function public.talk_poll_voters(p_message uuid) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.talk_poll_voters(p_message)$$;

do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where (n.nspname='app_private' and p.proname in ('talk_cmd_poll','talk_command_more','talk_message_json','talk_poll_json','talk_poll_open','talk_poll_clear','talk_poll_voters'))
   or (n.nspname='public' and p.proname='talk_poll_voters') loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;
end $$;
grant execute on function app_private.talk_poll_voters(uuid),public.talk_poll_voters(uuid) to authenticated;
commit;
