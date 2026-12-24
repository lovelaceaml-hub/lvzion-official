-- One search box for the whole app (Anthony's plan choice tk-d19 a, "Yes, everything you can see"). One new read, no tables.
--
-- It finds people, announcements, Talk posts, services and songs, and answers only what the signed-in member can
-- already open, by the same rules as the pages themselves:
--   people         the directory in My Group (active members of the member's own group), and for leaders the members
--                  they manage. Names only.
--   announcements  exactly the list the Announcements page gives this member.
--   posts          messages in the member's own Talk spaces (app_private.talk_my_active_spaces). Removed messages have
--                  no text. Files, polls' choices and forwarded originals are not looked at.
--   services       published services from yesterday to 90 days ahead, for members with Worship Duty.
--   songs          number and title, for presiders, song editors and the owner (app_private.worship_song_reader).
-- Left out on purpose: Contacts, care and prayer requests and their replies, student notes, Mother's Love senders,
-- room bookings and lyrics. Nothing searched for is stored.
-- Rollback: scripts/rollback/app-search.sql.
begin;

-- The words around the first match, on one line, at most about 100 letters.
create function app_private.search_line(p_text text,p_word text) returns text
language sql immutable set search_path='' as $$
 select case when at>31 then '…' else '' end||btrim(substr(t,greatest(1,at-30),100))||case when length(t)>greatest(1,at-30)+99 then '…' else '' end
 from (select x.t,strpos(lower(translate(x.t,'’‘','''''')),p_word) at from (select btrim(regexp_replace(coalesce(p_text,''),'\s+',' ','g')) t) x) y
$$;

create function public.app_search(p_query text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();
 q text:=lower(translate(btrim(regexp_replace(coalesce(p_query,''),'\s+',' ','g')),'’‘',''''''));
 words text[];want text[];own_group uuid;leads boolean;
 people jsonb:='[]';announcements jsonb:='[]';posts jsonb:='[]';services jsonb:='[]';songs jsonb:='[]';
begin
 if a is null then raise exception 'Not authorized' using errcode='42501';end if;
 if length(q)<2 or length(q)>80 then raise exception 'SEARCH_INVALID' using errcode='22023';end if;
 words:=string_to_array(q,' ');
 -- Every word has to be there, in any order. % and _ are ordinary letters.
 want:=array(select '%'||replace(replace(replace(w,'\','\\'),'%','\%'),'_','\_')||'%' from unnest(words) w);

 -- People. Names are compared and sorted first, so the management rule is asked only until enough of them pass.
 select p.group_id into own_group from public.member_placements p where p.member_id=a and p.ended_at is null;
 leads:=app_private.org_authority(a) or app_private.actor_has(a,'group_leader') or app_private.actor_has(a,'unit_leader');
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'group',x.group_name,'managed',not x.mine) order by x.name,x.id),'[]') into people
 from (select n.id,n.display_name name,n.mine,(select g.name from public.church_groups g where g.id=n.group_id) group_name
  from (select m.id,m.display_name,p.group_id,(m.status='active' and own_group is not null and p.group_id is not distinct from own_group) mine
   from public.members m left join public.member_placements p on p.member_id=m.id and p.ended_at is null
   where m.status<>'test' and lower(translate(m.display_name,'’‘','''''')) like all(want) order by m.display_name,m.id offset 0) n
  where n.mine or (leads and app_private.manages_member(a,n.id))
  order by n.display_name,n.id limit 9) x;

 if app_private.module_allowed(a,app_private.announcements_module_id()) then
  select coalesce(jsonb_agg(jsonb_build_object('id',x.item->>'id','title',x.item->>'title','line',nullif(app_private.search_line(x.item->>'body',words[1]),''),
    'at',x.item->>'createdAt') order by x.n),'[]') into announcements
  from (select i.item,i.n from jsonb_array_elements(app_private.announcements_workspace()->'items') with ordinality i(item,n)
   where lower(translate(concat_ws(' ',i.item->>'title',i.item->>'body'),'’‘','''''')) like all(want) order by i.n limit 9) x;
 end if;

 if app_private.gg_has_access(a) then
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'parentId',x.parent_id,'spaceId',x.space_id,'kind',x.kind,'space',app_private.talk_space_name(x.space),
    'who',coalesce((select display_name from public.members where id=x.author_id),'Member'),'line',app_private.search_line(x.body,words[1]),'at',x.created_at)
    order by x.created_at desc,x.id desc),'[]') into posts
  from (select m.id,m.parent_id,m.space_id,m.author_id,m.body,m.created_at,s.kind,s space from app_private.talk_my_active_spaces(a) s
   join app_private.talk_messages m on m.space_id=s.id
   where m.kind='message' and m.deleted_at is null and lower(translate(m.body,'’‘','''''')) like all(want)
   order by m.created_at desc,m.id desc limit 9) x;
 end if;

 if app_private.module_allowed(a,app_private.worship_module_id()) then
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'title',x.worship_type,'period',x.period,'at',x.begins_at) order by x.begins_at,x.id),'[]') into services
  from (select s.id,s.worship_type,s.period,s.begins_at from app_private.worship_services s
   where s.status='published' and s.begins_at>=now()-interval '1 day' and s.begins_at<now()+interval '90 days'
    and lower(translate(concat_ws(' ',s.worship_type,s.period,to_char(s.begins_at at time zone 'America/Los_Angeles','FMDay FMMonth FMDD')),'’‘','''''')) like all(want)
   order by s.begins_at,s.id limit 9) x;
  if app_private.worship_song_reader(a) then
   select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'title',x.title) order by x.code,x.id),'[]') into songs
   from (select s.id,s.code,s.title from app_private.worship_songs s
    where s.active and lower(translate(concat_ws(' ',s.code,s.title),'’‘','''''')) like all(want) order by s.code,s.id limit 9) x;
  end if;
 end if;

 return jsonb_build_object('people',people,'announcements',announcements,'posts',posts,'services',services,'songs',songs);
end $$;

revoke all on function app_private.search_line(text,text),public.app_search(text) from public,anon,authenticated,service_role;
grant execute on function public.app_search(text) to authenticated;
commit;
