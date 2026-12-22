-- Member-only Talk Activity links. Requires 20261220080000_talk_preferences.
-- Rollback: drop public.talk_activity() and app_private.talk_activity().
begin;

create function app_private.talk_activity() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 actor uuid:=app_private.talk_actor();
begin
 return (
  with spaces as (
   select s as space,s.id,coalesce(r.read_at,'-infinity') as board_read
   from app_private.talk_my_spaces(actor) s
   left join app_private.talk_space_preferences p on p.space_id=s.id and p.member_id=actor
   left join app_private.talk_reads r on r.space_id=s.id and r.member_id=actor
   where p.level is distinct from 'muted'
  ), readable_messages as not materialized (
   select m as message,m.id,m.space_id,m.parent_id,m.author_id,m.created_at,
    coalesce(m.parent_id,m.id) as thread_root,s.space,s.board_read
   from spaces s
   join app_private.talk_messages m on m.space_id=s.id and m.deleted_at is null
   left join app_private.talk_messages parent on parent.id=m.parent_id and parent.space_id=m.space_id
    and parent.parent_id is null and parent.deleted_at is null
   where m.parent_id is null or parent.id is not null
  ), message_events as (
   select 'message:'||m.id as id,case when addressed.named then 'mention' else 'reply' end as kind,
    m.space_id,m.id as message_id,m.parent_id,m.author_id,m.created_at as occurred_at
   from readable_messages m
   left join app_private.talk_thread_reads t on t.member_id=actor and t.message_id=m.thread_root
   cross join lateral (select app_private.talk_names(actor,m.message,m.space) as named) addressed
   where m.author_id is distinct from actor
    and m.created_at>coalesce(t.read_at,'-infinity')
    and case when m.parent_id is null then addressed.named and m.created_at>m.board_read
     else addressed.named or app_private.talk_follows(actor,m.thread_root) end
  ), reaction_events as (
   -- Multiple emoji from one person on one message make a single in-app line.
   select 'reaction:'||md5(m.id::text||':'||r.member_id::text) as id,'reaction' as kind,
    m.space_id,m.id as message_id,m.parent_id,r.member_id as author_id,max(r.created_at) as occurred_at
   from readable_messages m
   join app_private.talk_reactions r on r.message_id=m.id and r.member_id<>actor
   where m.author_id=actor
    and not exists(select 1 from app_private.talk_thread_mutes t where t.member_id=actor and t.message_id=m.thread_root)
   group by m.space_id,m.id,m.parent_id,r.member_id
  ), recent as (
   select * from message_events
   union all
   select * from reaction_events
   order by occurred_at desc,id
   limit 51
  ), page as (
   select * from recent order by occurred_at desc,id limit 50
  )
  select jsonb_build_object('items',coalesce((
   select jsonb_agg(jsonb_build_object(
    'id',e.id,'kind',e.kind,'spaceId',e.space_id,'spaceName',app_private.talk_space_name(s.space),
    'messageId',e.message_id,'threadId',e.parent_id,'actorName',coalesce(m.display_name,'Member'),
    'occurredAt',e.occurred_at,'href','/talk/'||e.space_id||case when e.parent_id is null
     then '#m-'||e.message_id else '#thread-'||e.parent_id end
   ) order by e.occurred_at desc,e.id)
   from page e join spaces s on s.id=e.space_id left join public.members m on m.id=e.author_id
  ),'[]'::jsonb),'hasMore',(select count(*)>50 from recent))
 );
end $$;

create function public.talk_activity() returns jsonb
language sql stable security invoker set search_path='' as $$
 select app_private.talk_activity()
$$;

revoke all on function app_private.talk_activity(),public.talk_activity() from public,anon,authenticated,service_role;
grant execute on function app_private.talk_activity(),public.talk_activity() to authenticated;
commit;
