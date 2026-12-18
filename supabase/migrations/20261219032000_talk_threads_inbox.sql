-- Talk: the threads inbox (Talk plan feature tk-f21, on in Anthony's Talk answers of 2026-12-18).
-- Notes: docs/talk/README.md (Threads).
--
-- One list of the threads a member follows, across every space on their Talk page, newest reply first, with
-- how many replies are new. Following works as in Slice 2 (wrote it, replied, named by name, or a leader named by
-- @leaders; "Stop telling me about this" takes a thread off the list). Read only: nothing is stored.
-- Hosted: tested migration; the coordinator decides the release (Anthony's rule of 2026-12-18).
-- Rollback: drop public.talk_threads() and app_private.talk_threads().
begin;

create function app_private.talk_threads() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.talk_actor();begin
 return (select jsonb_build_object(
  'threads',coalesce(jsonb_agg(x.j order by x.last_at desc,x.id) filter (where x.n<=50),'[]'::jsonb),
  'newThreads',count(*) filter (where (x.j->'message'->>'replyNew')::int>0)::int)
 from (
  select m.id,r.last_at,row_number() over (order by r.last_at desc,m.id) n,
   jsonb_build_object('spaceId',s.id,'spaceKind',s.kind,'spaceName',app_private.talk_space_name(s),
    'message',app_private.talk_message_json(m,s,a,app_private.talk_moderates(a,s))) j
  from app_private.talk_my_spaces(a) s
  join app_private.talk_messages m on m.space_id=s.id and m.parent_id is null
  cross join lateral (select max(x.created_at) last_at from app_private.talk_messages x where x.parent_id=m.id and x.deleted_at is null) r
  where r.last_at is not null and app_private.talk_follows(a,m.id)) x);
end $$;
create function public.talk_threads() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.talk_threads()$$;

revoke all on function app_private.talk_threads() from public,anon,authenticated,service_role;
revoke all on function public.talk_threads() from public,anon,authenticated,service_role;
grant execute on function app_private.talk_threads() to authenticated;
grant execute on function public.talk_threads() to authenticated;
commit;
