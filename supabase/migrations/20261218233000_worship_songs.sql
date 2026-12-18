-- Worship Duty rebuilt in lvz.app, Slice 3: songs (one app plan, thread A1, December 18, 2026).
-- Songs live inside Worship Duty (sl-d01 b). This file adds song keys and categories to the catalog, a private
-- lyrics table searched only by presiders, song editors and the owner (sl-d02 a), sung history read by the same
-- people (sl-d03 a), setlists that stand alone (a Signal post or a song editor's record with no plan), and the
-- Signal song tool's write path (wd-d07 a), callable only by the server with its own token.
-- Rules kept from the duty app: a setlist's key is date_labelslug; a song counts once per service, whoever records
-- it first (a confirmed plan 3 hours after the service starts, a Signal post or a song editor); Signal only ever adds
-- songs (union), never removes a presider's picks. The catalog and lyrics are loaded by an owner-run script, never
-- by a migration, and no lyrics, catalog rows or names are in Git. Needs 20261218190000 to 20261218223000.
begin;

alter table app_private.worship_songs
 add column song_key text unique check(song_key ~ '^[a-z0-9][a-z0-9-]{0,119}$'),
 add column category text check(category is null or length(btrim(category)) between 1 and 40);
create function app_private.worship_song_key_fill() returns trigger language plpgsql set search_path='' as $$
begin
 if new.song_key is null then new.song_key:=btrim(regexp_replace(lower(new.code),'[^a-z0-9]+','-','g'),'-');end if;
 return new;
end $$;
create trigger worship_song_key_fill before insert or update of code,song_key on app_private.worship_songs for each row execute function app_private.worship_song_key_fill();
update app_private.worship_songs set song_key=btrim(regexp_replace(lower(code),'[^a-z0-9]+','-','g'),'-') where song_key is null;
alter table app_private.worship_songs alter column song_key set not null;

create table app_private.worship_song_lyrics (
 song_key text primary key check(song_key ~ '^[a-z0-9][a-z0-9-]{0,119}$'),
 body text not null check(length(btrim(body)) between 1 and 20000),
 updated_at timestamptz not null default clock_timestamp()
);
-- A setlist that stands alone: a Signal post, a song editor's record or a one-time move. A plan (worship_programs)
-- for the same service shares its key, so the two are one service in the history.
create table app_private.worship_setlists (
 setlist_key text primary key check(setlist_key ~ '^[a-z0-9][a-z0-9_-]{0,119}$'),
 sung_on date not null,
 service_label text not null check(length(btrim(service_label)) between 1 and 40),
 worship_type text not null check(length(btrim(worship_type)) between 1 and 120),
 source text not null check(source in ('signal','manual','import')),
 signal_sender text check(signal_sender is null or length(signal_sender) between 1 and 160),
 message_id text check(message_id is null or length(message_id) between 1 and 160),
 recorded_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp()
);
create table app_private.worship_setlist_songs (
 setlist_key text not null references app_private.worship_setlists on delete cascade,
 position smallint not null check(position between 1 and 60),
 song_key text not null check(song_key ~ '^[a-z0-9][a-z0-9-]{0,119}$'),
 primary key(setlist_key,position)
);
create index worship_setlist_songs_song on app_private.worship_setlist_songs(song_key);
create index worship_setlists_day on app_private.worship_setlists(sung_on desc);
-- What the Signal tool sent and what it changed, without the sender's name.
create table app_private.worship_song_ingest_log (
 id bigint generated always as identity primary key,
 setlist_key text not null,message_id text,created boolean not null,songs integer not null,history_added integer not null,
 at timestamptz not null default clock_timestamp()
);
alter table app_private.worship_song_lyrics enable row level security;
alter table app_private.worship_setlists enable row level security;
alter table app_private.worship_setlist_songs enable row level security;
alter table app_private.worship_song_ingest_log enable row level security;
revoke all on app_private.worship_song_lyrics,app_private.worship_setlists,app_private.worship_setlist_songs,app_private.worship_song_ingest_log from public,anon,authenticated,service_role;

-- The duty app's serviceIdFor: date + "_" + the label in lower case with every other run of characters as "-".
create function app_private.worship_setlist_key(p_day date,p_label text) returns text language sql immutable set search_path='' as $$
 select to_char(p_day,'YYYY-MM-DD')||'_'||regexp_replace(lower(coalesce(p_label,'')),'[^a-z0-9]+','-','g')
$$;

-- Every time a song was sung, once per service: stored setlists, and confirmed plans from 3 hours after the start.
create function app_private.worship_song_events() returns table(song_key text,setlist_key text,sung_on date,label text,worship text,source text)
language sql stable set search_path='' as $$
 with raw as (
  select ss.song_key,s.setlist_key,s.sung_on,s.service_label as label,s.worship_type as worship,s.source,2 as rank
   from app_private.worship_setlist_songs ss join app_private.worship_setlists s on s.setlist_key=ss.setlist_key
  union all
  select ws.song_key,app_private.worship_setlist_key((sv.begins_at at time zone 'America/Los_Angeles')::date,sv.period),
   (sv.begins_at at time zone 'America/Los_Angeles')::date,sv.period,sv.worship_type,'plan',1
   from app_private.worship_programs p join app_private.worship_services sv on sv.id=p.service_id
   join app_private.worship_program_items i on i.service_id=p.service_id join app_private.worship_songs ws on ws.id=i.song_id
   where p.status in ('confirmed','sung') and sv.status<>'cancelled' and sv.begins_at+interval '3 hours'<=now()
 )
 select distinct on (r.song_key,r.setlist_key) r.song_key,r.setlist_key,r.sung_on,r.label,r.worship,r.source from raw r order by r.song_key,r.setlist_key,r.rank
$$;

-- Presiders (a presider duty within 400 days back or 120 ahead), song editors and the owner.
create function app_private.worship_song_reader(p_actor uuid) returns boolean language sql stable set search_path='' as $$
 select p_actor is not null and app_private.module_allowed(p_actor,app_private.worship_module_id()) and (
  app_private.is_owner(p_actor)
  or exists(select 1 from app_private.worship_song_editor_grants g where g.member_id=p_actor and g.ended_at is null and g.granted_at<=now())
  or exists(select 1 from app_private.worship_assignments a join app_private.worship_services s on s.id=a.service_id
   where a.member_id=p_actor and a.duty_id='presider' and s.begins_at>now()-interval '400 days' and s.begins_at<now()+interval '120 days'))
$$;
create function app_private.worship_song_editor(p_actor uuid) returns boolean language sql stable set search_path='' as $$
 select p_actor is not null and app_private.module_allowed(p_actor,app_private.worship_module_id()) and (app_private.is_owner(p_actor)
  or exists(select 1 from app_private.worship_song_editor_grants g where g.member_id=p_actor and g.ended_at is null and g.granted_at<=now()))
$$;

-- The song book: every song with how often and when it was last sung (the age circles and the rarely sung list).
create function app_private.worship_song_book() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();
begin
 if not app_private.worship_song_reader(v_actor) then raise exception 'Presiders and song editors only' using errcode='42501';end if;
 return jsonb_build_object('now',clock_timestamp(),'canEdit',app_private.worship_song_editor(v_actor),
  'lyrics',(select count(*) from app_private.worship_song_lyrics),
  'songs',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'key',s.song_key,'code',s.code,'title',s.title,'seconds',s.duration_seconds,'category',s.category,'active',s.active,
    'times',coalesce(st.times,0),'last',st.last) order by s.code,s.id)
   from (select * from app_private.worship_songs order by code,id limit 1200) s
   left join (select e.song_key,count(*) as times,max(e.sung_on) as last from app_private.worship_song_events() e group by e.song_key) st on st.song_key=s.song_key),'[]'::jsonb));
end $$;

-- When one song was sung (newest first, up to 200), without who posted it.
create function app_private.worship_song_history(p_key text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();
begin
 if not app_private.worship_song_reader(v_actor) then raise exception 'Presiders and song editors only' using errcode='42501';end if;
 if p_key is null or p_key!~'^[a-z0-9][a-z0-9-]{0,119}$' then raise exception 'Choose a song' using errcode='22023';end if;
 return jsonb_build_object('key',p_key,'entries',coalesce((select jsonb_agg(jsonb_build_object('setlist',e.setlist_key,'date',e.sung_on,'label',e.label,'worship',e.worship,'source',e.source) order by e.sung_on desc,e.setlist_key)
  from (select * from app_private.worship_song_events() x where x.song_key=p_key order by x.sung_on desc,x.setlist_key limit 200) e),'[]'::jsonb));
end $$;

-- Services and their songs over up to 4 months, for the History list.
create function app_private.worship_setlist_history(p_from date,p_to date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();
begin
 if not app_private.worship_song_reader(v_actor) then raise exception 'Presiders and song editors only' using errcode='42501';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>124 then raise exception 'Choose up to four months' using errcode='22023';end if;
 return jsonb_build_object('from',p_from,'to',p_to,'setlists',coalesce((select jsonb_agg(jsonb_build_object('key',k.setlist_key,'date',k.sung_on,'label',k.label,'worship',k.worship,
   'sources',k.sources,'songs',k.songs) order by k.sung_on desc,k.setlist_key)
  from (select e.setlist_key,min(e.sung_on) as sung_on,min(e.label) as label,min(e.worship) as worship,jsonb_agg(distinct e.source) as sources,jsonb_agg(e.song_key order by e.song_key) as songs
   from app_private.worship_song_events() e where e.sung_on between p_from and p_to group by e.setlist_key) k),'[]'::jsonb));
end $$;

-- Lyrics search (sl-d02 a): presiders, song editors and the owner. Answers song keys and a short line around the match.
create function app_private.worship_lyrics_search(p_query text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();v_q text:=lower(btrim(regexp_replace(coalesce(p_query,''),'\s+',' ','g')));
begin
 if not app_private.worship_song_reader(v_actor) then raise exception 'Presiders and song editors only' using errcode='42501';end if;
 if length(v_q)<3 or length(v_q)>80 then raise exception 'Type 3 to 80 letters' using errcode='22023';end if;
 return jsonb_build_object('query',v_q,'matches',coalesce((select jsonb_agg(jsonb_build_object('key',m.song_key,'line',m.line) order by m.song_key)
  from (select l.song_key,btrim(substr(regexp_replace(l.body,'\s+',' ','g'),greatest(1,strpos(lower(regexp_replace(l.body,'\s+',' ','g')),v_q)-30),110)) as line
   from app_private.worship_song_lyrics l where strpos(lower(regexp_replace(l.body,'\s+',' ','g')),v_q)>0 order by l.song_key limit 40) m),'[]'::jsonb));
end $$;
create function app_private.worship_lyrics(p_key text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();
begin
 if not app_private.worship_song_reader(v_actor) then raise exception 'Presiders and song editors only' using errcode='42501';end if;
 if p_key is null or p_key!~'^[a-z0-9][a-z0-9-]{0,119}$' then raise exception 'Choose a song' using errcode='22023';end if;
 return jsonb_build_object('key',p_key,'body',(select body from app_private.worship_song_lyrics where song_key=p_key));
end $$;

-- Song editors and the owner correct the history of setlists that stand alone, audited:
--  record {date,label,worship,songs[]}  add songs to a service (union, like Signal)
--  remove {setlist,song}                take one song off a stored setlist (a plan is changed in the plan)
create function app_private.worship_song_command(p_command jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();v_op text;v_day date;v_label text;v_worship text;v_key text;v_song text;v_before jsonb;v_existing text[];v_merged text[];v_incoming text[];v_today date:=(now() at time zone 'America/Los_Angeles')::date;
begin
 if not app_private.worship_song_editor(v_actor) then raise exception 'Song editors only' using errcode='42501';end if;
 if jsonb_typeof(p_command) is distinct from 'object' or octet_length(p_command::text)>8192 then raise exception 'Invalid input' using errcode='22023';end if;
 v_op:=p_command->>'op';
 if v_op='record' then
  if exists(select 1 from jsonb_object_keys(p_command) k where k not in ('op','date','label','worship','songs')) or jsonb_typeof(p_command->'songs') is distinct from 'array'
   or coalesce(p_command->>'date','')!~'^\d{4}-\d{2}-\d{2}$' then raise exception 'Invalid fields' using errcode='22023';end if;
  v_day:=(p_command->>'date')::date;v_label:=btrim(coalesce(p_command->>'label',''));v_worship:=btrim(regexp_replace(coalesce(p_command->>'worship',''),'\s+',' ','g'));
  if v_day>v_today or v_day<v_today-3650 then raise exception 'Only services that already happened' using errcode='22023';end if;
  if v_label not in ('Early Morning','Morning','Afternoon','Evening','Commemoration') or length(v_worship) not between 1 and 120 then raise exception 'Invalid fields' using errcode='22023';end if;
  select array_agg(x order by o) into v_incoming from jsonb_array_elements_text(p_command->'songs') with ordinality t(x,o);
  if coalesce(array_length(v_incoming,1),0) not between 1 and 60 or exists(select 1 from unnest(v_incoming) x where x!~'^[a-z0-9][a-z0-9-]{0,119}$' or not exists(select 1 from app_private.worship_songs s where s.song_key=x))
   then raise exception 'Choose songs from the song book' using errcode='23514';end if;
  v_key:=app_private.worship_setlist_key(v_day,v_label);
  perform pg_advisory_xact_lock(741086,hashtext(v_key));
  select array_agg(song_key order by position) into v_existing from app_private.worship_setlist_songs where setlist_key=v_key;
  v_before:=to_jsonb(coalesce(v_existing,'{}'::text[]));
  v_merged:=coalesce(v_existing,'{}'::text[]);
  for v_song in select unnest(v_incoming) loop if not v_song=any(v_merged) then v_merged:=v_merged||v_song;end if;end loop;
  if array_length(v_merged,1)>60 then raise exception 'A service holds at most 60 songs' using errcode='23514';end if;
  insert into app_private.worship_setlists(setlist_key,sung_on,service_label,worship_type,source) values(v_key,v_day,v_label,v_worship,'manual')
   on conflict(setlist_key) do update set updated_at=clock_timestamp();
  delete from app_private.worship_setlist_songs where setlist_key=v_key;
  insert into app_private.worship_setlist_songs(setlist_key,position,song_key) select v_key,o,x from unnest(v_merged) with ordinality t(x,o);
 elsif v_op='remove' then
  if exists(select 1 from jsonb_object_keys(p_command) k where k not in ('op','setlist','song')) or coalesce(p_command->>'setlist','')!~'^[a-z0-9][a-z0-9_-]{0,119}$'
   or coalesce(p_command->>'song','')!~'^[a-z0-9][a-z0-9-]{0,119}$' then raise exception 'Invalid fields' using errcode='22023';end if;
  v_key:=p_command->>'setlist';v_song:=p_command->>'song';
  perform pg_advisory_xact_lock(741086,hashtext(v_key));
  select array_agg(song_key order by position) into v_existing from app_private.worship_setlist_songs where setlist_key=v_key;
  if v_existing is null or not v_song=any(v_existing) then raise exception 'That song is on the service plan; change the plan instead' using errcode='23514';end if;
  v_before:=to_jsonb(v_existing);
  v_merged:=array_remove(v_existing,v_song);
  delete from app_private.worship_setlist_songs where setlist_key=v_key;
  if coalesce(array_length(v_merged,1),0)=0 then delete from app_private.worship_setlists where setlist_key=v_key;
  else insert into app_private.worship_setlist_songs(setlist_key,position,song_key) select v_key,o,x from unnest(v_merged) with ordinality t(x,o);
   update app_private.worship_setlists set updated_at=clock_timestamp() where setlist_key=v_key;end if;
 else raise exception 'Unknown operation' using errcode='22023';
 end if;
 insert into app_private.worship_audit(actor_id,operation,before_data,after_data) values(v_actor,'songs.'||v_op,jsonb_build_object('setlist',v_key,'songs',v_before),jsonb_build_object('setlist',v_key,'songs',to_jsonb(v_merged)));
 return jsonb_build_object('ok',true,'setlist',v_key,'songs',to_jsonb(v_merged));
end $$;

-- The Signal song tool (server only, through /api/worship-duty/song-ingest with its own token). Accepts the payload
-- the tool already sends: setlistId, date, serviceLabel, worshipType, songs, sender, markedAt, messageId.
-- The id must be serviceIdFor(date, serviceLabel). Union only, once per service per song, replays answer success.
create function app_private.worship_song_ingest(p jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_day date;v_label text;v_worship text;v_key text;v_sender text;v_msg text;v_marked numeric;v_incoming text[];v_existing text[];v_merged text[];
 v_plan text[];v_before text[];v_after text[];v_added text[];v_created boolean;v_today date:=(now() at time zone 'America/Los_Angeles')::date;v_song text;
begin
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>65536 then raise exception 'invalid_payload' using errcode='22023';end if;
 if exists(select 1 from jsonb_object_keys(p) k where k not in ('setlistId','date','serviceLabel','worshipType','songs','sender','markedAt','messageId')) then raise exception 'invalid_payload' using errcode='22023';end if;
 if coalesce(p->>'date','')!~'^\d{4}-\d{2}-\d{2}$' then raise exception 'invalid_date' using errcode='22023';end if;
 begin v_day:=(p->>'date')::date;exception when others then raise exception 'invalid_date' using errcode='22023';end;
 if to_char(v_day,'YYYY-MM-DD')<>p->>'date' then raise exception 'invalid_date' using errcode='22023';end if;
 if v_day<v_today-400 or v_day>v_today+7 then raise exception 'date_out_of_range' using errcode='22023';end if;
 v_label:=btrim(coalesce(p->>'serviceLabel',''));
 if v_label not in ('Early Morning','Morning','Afternoon','Evening','Commemoration') then raise exception 'invalid_label' using errcode='22023';end if;
 v_worship:=btrim(regexp_replace(coalesce(p->>'worshipType',''),'\s+',' ','g'));
 if length(v_worship) not between 1 and 120 then raise exception 'invalid_worship_type' using errcode='22023';end if;
 v_key:=app_private.worship_setlist_key(v_day,v_label);
 if btrim(coalesce(p->>'setlistId',''))<>v_key then raise exception 'setlist_id_mismatch' using errcode='22023';end if;
 if jsonb_typeof(p->'songs') is distinct from 'array' then raise exception 'invalid_songs' using errcode='22023';end if;
 if jsonb_array_length(p->'songs')=0 then raise exception 'empty_setlist' using errcode='22023';end if;
 if jsonb_array_length(p->'songs')>60 then raise exception 'too_many_songs' using errcode='22023';end if;
 if exists(select 1 from jsonb_array_elements(p->'songs') x where jsonb_typeof(x)<>'string' or btrim(x#>>'{}')!~'^[a-z0-9][a-z0-9-]{0,119}$') then raise exception 'invalid_song' using errcode='22023';end if;
 select array_agg(btrim(x) order by o) into v_incoming from jsonb_array_elements_text(p->'songs') with ordinality t(x,o);
 v_sender:=nullif(btrim(coalesce(p->>'sender','')),'');
 if length(v_sender)>160 then raise exception 'invalid_sender' using errcode='22023';end if;
 v_msg:=nullif(btrim(coalesce(p->>'messageId','')),'');
 if length(v_msg)>160 then raise exception 'invalid_message_id' using errcode='22023';end if;
 if jsonb_typeof(p->'markedAt') is distinct from 'number' or (p->>'markedAt')::numeric<=0 then raise exception 'invalid_marked_at' using errcode='22023';end if;

 perform pg_advisory_xact_lock(741086,hashtext(v_key));
 select array_agg(distinct e.song_key) into v_before from app_private.worship_song_events() e where e.setlist_key=v_key;
 select array_agg(song_key order by position) into v_existing from app_private.worship_setlist_songs where setlist_key=v_key;
 v_created:=not exists(select 1 from app_private.worship_setlists where setlist_key=v_key);
 v_merged:=coalesce(v_existing,'{}'::text[]);
 foreach v_song in array v_incoming loop if not v_song=any(v_merged) then v_merged:=v_merged||v_song;end if;end loop;
 if array_length(v_merged,1)>60 then raise exception 'too_many_songs' using errcode='22023';end if;
 -- A planned service keeps its own kind of service (a feast stays a feast).
 select coalesce((select s.worship_type from app_private.worship_services s where s.status<>'cancelled' and (s.begins_at at time zone 'America/Los_Angeles')::date=v_day and s.period=v_label order by s.begins_at limit 1),
  (select worship_type from app_private.worship_setlists where setlist_key=v_key),v_worship) into v_worship;
 insert into app_private.worship_setlists(setlist_key,sung_on,service_label,worship_type,source,signal_sender,message_id) values(v_key,v_day,v_label,v_worship,'signal',v_sender,v_msg)
  on conflict(setlist_key) do update set source='signal',signal_sender=coalesce(excluded.signal_sender,app_private.worship_setlists.signal_sender),message_id=coalesce(excluded.message_id,app_private.worship_setlists.message_id),updated_at=clock_timestamp();
 if v_merged is distinct from coalesce(v_existing,'{}'::text[]) then
  delete from app_private.worship_setlist_songs where setlist_key=v_key;
  insert into app_private.worship_setlist_songs(setlist_key,position,song_key) select v_key,o,x from unnest(v_merged) with ordinality t(x,o);
 end if;
 select array_agg(distinct e.song_key) into v_after from app_private.worship_song_events() e where e.setlist_key=v_key;
 select array_agg(x order by o) into v_added from unnest(v_merged) with ordinality t(x,o) where x=any(coalesce(v_after,'{}')) and not x=any(coalesce(v_before,'{}'));
 -- The songs of the service as the tool sees them: the plan's (if confirmed) then the stored list.
 select array_agg(ws.song_key order by case i.section when 'preparation' then 1 when 'glory' then 2 when 'thanks' then 3 else 4 end,i.position) into v_plan
  from app_private.worship_services sv join app_private.worship_programs pr on pr.service_id=sv.id and pr.status in ('confirmed','sung')
  join app_private.worship_program_items i on i.service_id=sv.id join app_private.worship_songs ws on ws.id=i.song_id
  where sv.status<>'cancelled' and app_private.worship_setlist_key((sv.begins_at at time zone 'America/Los_Angeles')::date,sv.period)=v_key;
 v_after:=coalesce(v_plan,'{}'::text[]);
 foreach v_song in array v_merged loop if not v_song=any(v_after) then v_after:=v_after||v_song;end if;end loop;
 insert into app_private.worship_song_ingest_log(setlist_key,message_id,created,songs,history_added) values(v_key,v_msg,v_created,coalesce(array_length(v_merged,1),0),coalesce(array_length(v_added,1),0));
 return jsonb_build_object('ok',true,'schemaVersion',1,'setlistId',v_key,'created',v_created,'status','sung','date',to_char(v_day,'YYYY-MM-DD'),
  'songs',to_jsonb(v_after),'historyAdded',to_jsonb(coalesce(v_added,'{}'::text[])),
  'historyRows',(select count(*) from app_private.worship_song_events() e where e.setlist_key=v_key),
  'stats',coalesce((select jsonb_agg(jsonb_build_object('songKey',g.song_key,'timesSung',g.times,'lastSung',to_char(g.last,'YYYY-MM-DD')) order by g.song_key)
   from (select e.song_key,count(*) as times,max(e.sung_on) as last from app_private.worship_song_events() e where e.song_key=any(v_after) group by e.song_key) g),'[]'::jsonb));
end $$;

-- Counts only, for the tool's parity line and the switch check.
create function app_private.worship_song_ingest_counts() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('ok',true,'schemaVersion',1,'setlists',(select count(*) from app_private.worship_setlists),'setlistItems',(select count(*) from app_private.worship_setlist_songs),
  'signalSetlists',(select count(*) from app_private.worship_setlists where source='signal'),'historyRows',(select count(*) from app_private.worship_song_events()),
  'catalogSongs',(select count(*) from app_private.worship_songs where active),
  'latestSignalSetlistId',(select setlist_key from app_private.worship_song_ingest_log order by at desc,id desc limit 1),
  'latestSignalIngestedAt',(select at from app_private.worship_song_ingest_log order by at desc,id desc limit 1))
$$;
-- The catalog in the shape of the duty app's song-seed.js, so the tool can match posts against lvz.app's book.
create function app_private.worship_song_catalog() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('songs',coalesce(jsonb_agg(jsonb_build_object('id',song_key,'number',code,'category',category,'title',title,'durationSec',duration_seconds) order by code,id),'[]'::jsonb))
 from app_private.worship_songs where active
$$;

-- Owner-run loads (scripts/worship-songs-load.mjs with the server key): add or update songs by key and lyrics by key.
-- Never deletes. A sung song keeps its title (history is historical); its number, category and length may change.
create function app_private.worship_song_catalog_load(p jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;v_key text;v_row app_private.worship_songs;v_added integer:=0;v_updated integer:=0;v_same integer:=0;v_kept text[]:='{}';
begin
 if jsonb_typeof(p->'songs') is distinct from 'array' or jsonb_array_length(p->'songs') not between 1 and 1200 then raise exception 'Send 1 to 1200 songs' using errcode='22023';end if;
 perform pg_advisory_xact_lock(741085);
 for v in select value from jsonb_array_elements(p->'songs') loop
  v_key:=v->>'id';
  if coalesce(v_key,'')!~'^[a-z0-9][a-z0-9-]{0,119}$' or length(btrim(coalesce(v->>'number','')))not between 1 and 30 or length(btrim(coalesce(v->>'title',''))) not between 1 and 150
   or coalesce(v->>'durationSec','')!~'^[0-9]{1,4}$' or (v->>'durationSec')::integer not between 1 and 3600 or (v->>'category' is not null and length(btrim(v->>'category')) not between 1 and 40)
   then raise exception 'Song % is not valid',coalesce(v_key,'?') using errcode='22023';end if;
  select * into v_row from app_private.worship_songs where song_key=v_key for update;
  if not found then
   insert into app_private.worship_songs(song_key,code,title,duration_seconds,category) values(v_key,btrim(v->>'number'),btrim(v->>'title'),(v->>'durationSec')::integer,nullif(btrim(coalesce(v->>'category','')),''));
   v_added:=v_added+1;
  elsif (v_row.code,v_row.title,v_row.duration_seconds,v_row.category,v_row.active) is not distinct from (btrim(v->>'number'),btrim(v->>'title'),(v->>'durationSec')::integer,nullif(btrim(coalesce(v->>'category','')),''),true) then v_same:=v_same+1;
  else
   if v_row.title<>btrim(v->>'title') and (exists(select 1 from app_private.worship_program_items where song_id=v_row.id) or exists(select 1 from app_private.worship_setlist_songs where song_key=v_key)) then v_kept:=v_kept||v_key;end if;
   update app_private.worship_songs set code=btrim(v->>'number'),duration_seconds=(v->>'durationSec')::integer,category=nullif(btrim(coalesce(v->>'category','')),''),active=true,
    title=case when v_key=any(v_kept) then title else btrim(v->>'title') end where id=v_row.id;
   v_updated:=v_updated+1;
  end if;
 end loop;
 return jsonb_build_object('added',v_added,'updated',v_updated,'unchanged',v_same,'titlesKept',to_jsonb(v_kept),'total',(select count(*) from app_private.worship_songs));
end $$;
create function app_private.worship_song_lyrics_load(p jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;v_n integer:=0;
begin
 if jsonb_typeof(p->'lyrics') is distinct from 'array' or jsonb_array_length(p->'lyrics') not between 1 and 1200 then raise exception 'Send 1 to 1200 songs' using errcode='22023';end if;
 for v in select value from jsonb_array_elements(p->'lyrics') loop
  if coalesce(v->>'id','')!~'^[a-z0-9][a-z0-9-]{0,119}$' or length(btrim(coalesce(v->>'body',''))) not between 1 and 20000 then raise exception 'Lyrics % are not valid',coalesce(v->>'id','?') using errcode='22023';end if;
  insert into app_private.worship_song_lyrics(song_key,body) values(v->>'id',v->>'body') on conflict(song_key) do update set body=excluded.body,updated_at=clock_timestamp() where app_private.worship_song_lyrics.body<>excluded.body;
  v_n:=v_n+1;
 end loop;
 return jsonb_build_object('received',v_n,'stored',(select count(*) from app_private.worship_song_lyrics),'withoutSong',(select count(*) from app_private.worship_song_lyrics l where not exists(select 1 from app_private.worship_songs s where s.song_key=l.song_key)));
end $$;

create function public.worship_song_book() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_song_book()$$;
create function public.worship_song_history(p_key text) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_song_history(p_key)$$;
create function public.worship_setlist_history(p_from date,p_to date) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_setlist_history(p_from,p_to)$$;
create function public.worship_lyrics_search(p_query text) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_lyrics_search(p_query)$$;
create function public.worship_lyrics(p_key text) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_lyrics(p_key)$$;
create function public.worship_song_command(p_command jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.worship_song_command(p_command)$$;
create function public.worship_song_ingest(p jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.worship_song_ingest(p)$$;
create function public.worship_song_ingest_counts() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_song_ingest_counts()$$;
create function public.worship_song_catalog() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_song_catalog()$$;
create function public.worship_song_catalog_load(p jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.worship_song_catalog_load(p)$$;
create function public.worship_song_lyrics_load(p jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.worship_song_lyrics_load(p)$$;

revoke all on function app_private.worship_song_key_fill(),app_private.worship_setlist_key(date,text),app_private.worship_song_events(),app_private.worship_song_reader(uuid),app_private.worship_song_editor(uuid),
 app_private.worship_song_book(),app_private.worship_song_history(text),app_private.worship_setlist_history(date,date),app_private.worship_lyrics_search(text),app_private.worship_lyrics(text),
 app_private.worship_song_command(jsonb),app_private.worship_song_ingest(jsonb),app_private.worship_song_ingest_counts(),app_private.worship_song_catalog(),
 app_private.worship_song_catalog_load(jsonb),app_private.worship_song_lyrics_load(jsonb),
 public.worship_song_book(),public.worship_song_history(text),public.worship_setlist_history(date,date),public.worship_lyrics_search(text),public.worship_lyrics(text),
 public.worship_song_command(jsonb),public.worship_song_ingest(jsonb),public.worship_song_ingest_counts(),public.worship_song_catalog(),
 public.worship_song_catalog_load(jsonb),public.worship_song_lyrics_load(jsonb) from public,anon,authenticated,service_role;
grant execute on function app_private.worship_song_book(),app_private.worship_song_history(text),app_private.worship_setlist_history(date,date),app_private.worship_lyrics_search(text),
 app_private.worship_lyrics(text),app_private.worship_song_command(jsonb),
 public.worship_song_book(),public.worship_song_history(text),public.worship_setlist_history(date,date),public.worship_lyrics_search(text),public.worship_lyrics(text),
 public.worship_song_command(jsonb) to authenticated;
grant execute on function app_private.worship_song_ingest(jsonb),app_private.worship_song_ingest_counts(),app_private.worship_song_catalog(),
 app_private.worship_song_catalog_load(jsonb),app_private.worship_song_lyrics_load(jsonb),
 public.worship_song_ingest(jsonb),public.worship_song_ingest_counts(),public.worship_song_catalog(),public.worship_song_catalog_load(jsonb),public.worship_song_lyrics_load(jsonb) to service_role;
notify pgrst,'reload schema';
commit;
