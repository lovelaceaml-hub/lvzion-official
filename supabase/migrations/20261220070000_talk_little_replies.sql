-- Include reply activity in Little's read-only Talk summary. Requires 20261219091000_talk_little.
-- Rollback: restore only the earlier app_private.talk_little(text) definition in a new migration.
begin;

create or replace function app_private.talk_little(p_query text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 a uuid:=app_private.talk_actor();
 s app_private.talk_spaces;
 v_read timestamptz;
 v_board_cutoff timestamptz;
 v_space jsonb;
 v_q text:=nullif(btrim(coalesce(p_query,'')),'');
begin
 if v_q is not null and length(v_q)>80 then raise exception 'TALK_INVALID' using errcode='22023';end if;

 select x.* into s from app_private.talk_my_spaces(a) x
 order by (v_q is not null and (lower(app_private.talk_space_name(x))=lower(v_q)
   or lower(app_private.talk_space_name(x)||case x.kind when 'group' then ' board' when 'unit' then ' chat' else ' team' end)=lower(v_q))) desc,
  (v_q is not null and strpos(lower(app_private.talk_space_name(x)),lower(v_q))>0) desc,
  app_private.talk_unread_count(a,x)+app_private.talk_for_you_count(a,x) desc,
  (select max(m.created_at) from app_private.talk_messages m where m.space_id=x.id and m.deleted_at is null) desc nulls last,x.id
 limit 1;

 if s.id is not null then
  select r.read_at into v_read from app_private.talk_reads r where r.member_id=a and r.space_id=s.id;
  v_board_cutoff:=coalesce(v_read,'-infinity');

  with threads as (
   select m as parent,m.id,m.created_at,m.created_at>v_board_cutoff as new_parent,
    thread_state.cutoff as thread_cutoff,thread_state.followed,activity.last_reply,activity.reply_count
   from app_private.talk_messages m
   left join app_private.talk_thread_reads t on t.message_id=m.id and t.member_id=a
   cross join lateral (
    select coalesce(t.read_at,'-infinity') as cutoff,app_private.talk_follows(a,m.id) as followed
   ) thread_state
   cross join lateral (
    select max(r.created_at) as last_reply,count(*)::int as reply_count
    from app_private.talk_messages r
    -- A board read clears general activity. Followed and addressed replies use the For you boundary.
    where r.parent_id=m.id and r.space_id=s.id and r.deleted_at is null and r.created_at>thread_state.cutoff
     and (r.created_at>v_board_cutoff
      or (r.author_id is distinct from a and (thread_state.followed or app_private.talk_names(a,r,s))))
   ) activity
   where m.space_id=s.id and m.parent_id is null and m.deleted_at is null
  ), mode as (
   select v_read is null or exists(select 1 from threads where new_parent or reply_count>0) as new_only
  ), picked as (
   select t.*,case when mode.new_only then greatest(t.created_at,t.last_reply) else t.created_at end as activity_at
   from threads t cross join mode
   where not mode.new_only or t.new_parent or t.reply_count>0
   order by activity_at desc,t.id desc
   limit (select case when new_only then 100 else 30 end from mode)
  )
  select jsonb_build_object('name',app_private.talk_space_name(s),'kind',s.kind,
   'readUpTo',v_read,'newOnly',mode.new_only,
   'messages',coalesce((
    select jsonb_agg(
     case when not mode.new_only then app_private.talk_little_message(p.parent,a)
     else
      case when p.new_parent then app_private.talk_little_message(p.parent,a)-'replies'-'latestReplies'
      else jsonb_build_object('who',coalesce(
       (select display_name from public.members where id=(p.parent).author_id),
       case (p.parent).kind when 'milestone' then 'Celebration' when 'card' then 'Worship Duty' else 'Member' end),
       'at',p.created_at) end
      || case when p.reply_count=0 then '{}'::jsonb else jsonb_build_object('replies',p.reply_count,
       'latestReplies',(
        select jsonb_agg(jsonb_build_object('who',coalesce(
         (select display_name from public.members where id=r.author_id),'Member'),
         'at',r.created_at,'text',r.body) order by r.created_at,r.id)
        from (
         select rr.id,rr.author_id,rr.created_at,rr.body from app_private.talk_messages rr
         where rr.parent_id=p.id and rr.space_id=s.id and rr.deleted_at is null and rr.created_at>p.thread_cutoff
          and (rr.created_at>v_board_cutoff
           or (rr.author_id is distinct from a and (p.followed or app_private.talk_names(a,rr,s))))
         order by rr.created_at desc,rr.id desc limit 5
        ) r
       )) end
     end order by p.activity_at,p.id)
    from picked p
   ),'[]'::jsonb),
   'pinned',coalesce((
    select jsonb_agg(jsonb_build_object('who',coalesce(
     (select display_name from public.members where id=m.author_id),'Member'),'text',m.body)
     order by m.created_at desc,m.id desc)
    from app_private.talk_messages m where m.space_id=s.id and m.deleted_at is null and m.pinned
     and (not mode.new_only or m.created_at>v_board_cutoff)
   ),'[]'::jsonb))
  into v_space from mode;
 end if;

 return jsonb_build_object(
  'spaces',coalesce((
   select jsonb_agg(jsonb_build_object('name',app_private.talk_space_name(x),'kind',x.kind,
    'new',app_private.talk_unread_count(a,x),'forYou',app_private.talk_for_you_count(a,x))
    order by x.kind,app_private.talk_space_name(x))
   from app_private.talk_my_spaces(a) x
  ),'[]'::jsonb),'space',v_space);
end $$;

commit;
