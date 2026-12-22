-- Talk: what Little Assistant reads to summarise a conversation (Talk plan tk-f57 "summarise", Anthony's tk-d20 c:
-- Little summarises as soon as Little is on; it is on only where the assistant is switched on for the deployment).
-- One read only function, run as the signed-in member through the assistant's own session, like every other area:
-- the member's spaces with what is new, and for one space (matched by name, or the one with the most new) the
-- messages since the member last read it, plain text only. It never marks anything read and Little never posts.
-- Needs 20261219090000_talk_departments. Rollback: drop function public.talk_little(text), app_private.talk_little(text).
begin;

create function app_private.talk_little(p_query text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.talk_actor();s app_private.talk_spaces;v_read timestamptz;v_new boolean:=false;v_q text:=nullif(btrim(coalesce(p_query,'')),'');begin
 if v_q is not null and length(v_q)>80 then raise exception 'TALK_INVALID' using errcode='22023';end if;
 -- The space asked for by name ("Demo Group A", "Usher Brothers team"), else the one with the most new, then the latest.
 select x.* into s from app_private.talk_my_spaces(a) x
  order by (v_q is not null and (lower(app_private.talk_space_name(x))=lower(v_q)
    or lower(app_private.talk_space_name(x)||case x.kind when 'group' then ' board' when 'unit' then ' chat' else ' team' end)=lower(v_q))) desc,
   (v_q is not null and strpos(lower(app_private.talk_space_name(x)),lower(v_q))>0) desc,
   app_private.talk_unread_count(a,x)+app_private.talk_for_you_count(a,x) desc,
   (select max(m.created_at) from app_private.talk_messages m where m.space_id=x.id and m.deleted_at is null) desc nulls last,x.id
  limit 1;
 if s.id is not null then
  select r.read_at into v_read from app_private.talk_reads r where r.member_id=a and r.space_id=s.id;
  v_new:=v_read is null or exists(select 1 from app_private.talk_messages n where n.space_id=s.id and n.parent_id is null and n.deleted_at is null and n.created_at>v_read);
  v_read:=coalesce(v_read,'-infinity');
 end if;
 return jsonb_build_object(
  'spaces',coalesce((select jsonb_agg(jsonb_build_object('name',app_private.talk_space_name(x),'kind',x.kind,
    'new',app_private.talk_unread_count(a,x),'forYou',app_private.talk_for_you_count(a,x)) order by x.kind,app_private.talk_space_name(x))
   from app_private.talk_my_spaces(a) x),'[]'::jsonb),
  'space',case when s.id is null then null else jsonb_build_object('name',app_private.talk_space_name(s),'kind',s.kind,'readUpTo',case when v_read='-infinity' then null else v_read end,'newOnly',v_new,
   -- What is new (up to 100), or the last 30 when nothing is.
   'messages',coalesce((select jsonb_agg(app_private.talk_little_message(m,a) order by m.created_at,m.id) from (
     select * from app_private.talk_messages m where m.space_id=s.id and m.parent_id is null and m.deleted_at is null
      and (not v_new or m.created_at>v_read)
     order by m.created_at desc,m.id desc limit case when v_new then 100 else 30 end) m),'[]'::jsonb),
   'pinned',coalesce((select jsonb_agg(jsonb_build_object('who',coalesce((select display_name from public.members where id=m.author_id),'Member'),'text',m.body) order by m.created_at desc)
    from app_private.talk_messages m where m.space_id=s.id and m.deleted_at is null and m.pinned),'[]'::jsonb)) end);
end $$;

-- One message for Little: who, when, the text, what it carries, and its newest replies. No ids, no files' contents.
create function app_private.talk_little_message(m app_private.talk_messages,p_actor uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object(
  'who',case m.kind when 'milestone' then 'Celebration' when 'card' then 'Worship Duty' else coalesce((select display_name from public.members where id=m.author_id),'Member') end,
  'mine',m.author_id=p_actor,'at',m.created_at,'text',m.body,
  'namesYou',case when app_private.talk_names(p_actor,m,s) then true end,
  'files',nullif((select count(*)::int from app_private.talk_files f where f.message_id=m.id),0),
  'poll',case when p.message_id is not null then jsonb_build_object('choices',(select jsonb_agg(jsonb_build_object('text',o.t,
    'votes',(select count(*)::int from app_private.talk_poll_votes x where x.message_id=m.id and x.choice=o.n-1)) order by o.n) from unnest(p.options) with ordinality o(t,n)),
    'closed',not app_private.talk_poll_open(p)) end,
  'card',app_private.talk_card_json(m,p_actor),
  'replies',nullif((select count(*)::int from app_private.talk_messages r where r.parent_id=m.id and r.deleted_at is null),0),
  'latestReplies',(select jsonb_agg(jsonb_build_object('who',coalesce((select display_name from public.members where id=r.author_id),'Member'),'at',r.created_at,'text',r.body) order by r.created_at)
   from (select * from app_private.talk_messages r where r.parent_id=m.id and r.deleted_at is null order by r.created_at desc,r.id desc limit 5) r)))
 from app_private.talk_spaces s left join app_private.talk_polls p on p.message_id=m.id where s.id=m.space_id $$;

create function public.talk_little(p_query text default null) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.talk_little(p_query)$$;

revoke all on function app_private.talk_little(text),app_private.talk_little_message(app_private.talk_messages,uuid),public.talk_little(text) from public,anon,authenticated,service_role;
grant execute on function app_private.talk_little(text),public.talk_little(text) to authenticated;
commit;
