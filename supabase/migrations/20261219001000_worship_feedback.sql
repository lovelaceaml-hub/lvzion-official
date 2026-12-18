-- Worship Duty rebuilt in lvz.app, Slice 5: feedback (one app plan, thread A1, wd-p07, December 19, 2026).
-- The duty app's "Send feedback" (its feedback collection) ported: any member who can open Worship Duty sends a
-- short note, by hand or through Little after they tap Yes; the owner reads every note in Manage and marks it read
-- or done; each member sees only their own notes. Retry-safe by requestId, at most 10 notes a member a day, audited
-- without the text. Needs 20261218190000 to 20261218235500.
begin;

create table app_private.worship_feedback (
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.members on delete cascade,
 request_id uuid not null,
 body text not null check(char_length(body) between 3 and 1000),
 topic text not null default 'app' check(topic in ('app','schedule','duties','manage','songs','little')),
 via_little boolean not null default false,
 status text not null default 'new' check(status in ('new','read','done')),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 unique(member_id,request_id)
);
create index worship_feedback_newest on app_private.worship_feedback(created_at desc);
alter table app_private.worship_feedback enable row level security;
revoke all on app_private.worship_feedback from public,anon,authenticated,service_role;

-- send {op,text,topic?,via?,requestId}: any member who can open Worship Duty.
-- mark {op,id,status}: the owner only.
create function app_private.worship_feedback_command(p_command jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();v_op text;v_text text;v_topic text;v_id uuid;v_req uuid;v_before jsonb;v_keys text[];
begin
 if v_actor is null or not app_private.module_allowed(v_actor,app_private.worship_module_id()) then raise exception 'Not authorized' using errcode='42501';end if;
 if jsonb_typeof(p_command) is distinct from 'object' or octet_length(p_command::text)>6144 then raise exception 'Invalid input' using errcode='22023';end if;
 v_op:=p_command->>'op';
 v_keys:=case v_op when 'send' then array['op','text','topic','via','requestId'] when 'mark' then array['op','id','status'] end;
 if v_keys is null then raise exception 'Unknown operation' using errcode='22023';end if;
 if exists(select 1 from jsonb_object_keys(p_command) k where k<>all(v_keys)) then raise exception 'Invalid fields' using errcode='22023';end if;
 if v_op='send' then
  if coalesce(p_command->>'requestId','')!~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Invalid fields' using errcode='22023';end if;
  v_req:=(p_command->>'requestId')::uuid;
  select id into v_id from app_private.worship_feedback where member_id=v_actor and request_id=v_req;
  if found then return jsonb_build_object('outcome','already','id',v_id);end if;
  v_text:=btrim(regexp_replace(coalesce(p_command->>'text',''),'[[:cntrl:]]+',' ','g'));
  if jsonb_typeof(p_command->'text') is distinct from 'string' or char_length(v_text)<3 then raise exception 'Write a few words first' using errcode='22023';end if;
  if char_length(v_text)>1000 then raise exception 'Keep it under 1000 letters' using errcode='22023';end if;
  v_topic:=coalesce(p_command->>'topic','app');
  if v_topic not in ('app','schedule','duties','manage','songs','little') then raise exception 'Invalid fields' using errcode='22023';end if;
  if p_command?'via' and p_command->>'via' is distinct from 'little' then raise exception 'Invalid fields' using errcode='22023';end if;
  perform pg_advisory_xact_lock(741087,hashtext(v_actor::text));
  if (select count(*) from app_private.worship_feedback where member_id=v_actor and created_at>clock_timestamp()-interval '1 day')>=10 then
   raise exception 'You have sent a lot of feedback today. Try again tomorrow' using errcode='23514';
  end if;
  insert into app_private.worship_feedback(member_id,request_id,body,topic,via_little) values(v_actor,v_req,v_text,v_topic,coalesce(p_command->>'via','')='little') returning id into v_id;
  insert into app_private.worship_audit(actor_id,operation,before_data,after_data) values(v_actor,'feedback.send',null,jsonb_build_object('id',v_id,'topic',v_topic));
  return jsonb_build_object('outcome','sent','id',v_id);
 end if;
 if not app_private.is_owner(v_actor) then raise exception 'Only the owner reads feedback' using errcode='42501';end if;
 if coalesce(p_command->>'id','')!~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or p_command->>'status' not in ('new','read','done') then raise exception 'Invalid fields' using errcode='22023';end if;
 select jsonb_build_object('status',status) into v_before from app_private.worship_feedback where id=(p_command->>'id')::uuid for update;
 if not found then raise exception 'That note is gone' using errcode='22023';end if;
 update app_private.worship_feedback set status=p_command->>'status',updated_at=clock_timestamp() where id=(p_command->>'id')::uuid;
 insert into app_private.worship_audit(actor_id,operation,before_data,after_data) values(v_actor,'feedback.mark',v_before,jsonb_build_object('id',p_command->>'id','status',p_command->>'status'));
 return jsonb_build_object('outcome','marked');
end $$;

-- The owner sees the newest 100 notes with who sent them; everyone else sees only their own newest 20.
create function app_private.worship_feedback_read() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();v_owner boolean;
begin
 if v_actor is null or not app_private.module_allowed(v_actor,app_private.worship_module_id()) then raise exception 'Not authorized' using errcode='42501';end if;
 v_owner:=app_private.is_owner(v_actor);
 return jsonb_build_object('owner',v_owner,
  'today',(select count(*) from app_private.worship_feedback where member_id=v_actor and created_at>clock_timestamp()-interval '1 day'),
  'notes',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'text',f.body,'topic',f.topic,'viaLittle',f.via_little,'status',f.status,'createdAt',f.created_at,
    'mine',f.member_id=v_actor,'from',case when v_owner then m.display_name end) order by f.created_at desc,f.id)
   from (select * from app_private.worship_feedback x where v_owner or x.member_id=v_actor order by x.created_at desc,x.id limit case when v_owner then 100 else 20 end) f
   join public.members m on m.id=f.member_id),'[]'::jsonb));
end $$;

create function public.worship_feedback_command(p_command jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.worship_feedback_command(p_command)$$;
create function public.worship_feedback_read() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_feedback_read()$$;
revoke all on function app_private.worship_feedback_command(jsonb),app_private.worship_feedback_read(),public.worship_feedback_command(jsonb),public.worship_feedback_read() from public,anon,authenticated;
grant execute on function app_private.worship_feedback_command(jsonb),app_private.worship_feedback_read(),public.worship_feedback_command(jsonb),public.worship_feedback_read() to authenticated;
notify pgrst,'reload schema';
commit;
