-- Mother's Love TV slide (one app plan, build thread A2, slice 4).
-- The TV renderer inside Church Display reads one public snapshot made here: the newest 100 published
-- recognitions (recipient and message only, as on the public page; never who sent them), new arrivals
-- of the last 15 minutes, the TV settings and the totals the screens draw. All 11 screens (ml-d03).
-- Quiet and Neutral send no recognitions at all. Only the server (service role) reads it.
-- TV settings (screens, their order and seconds, motion, pause arrivals, pause rotation) are changed by a
-- manager grant or the owner, with the same version check and safe retry as every Mother's Love setting.
begin;

create function app_private.ml_tv_scenes() returns text[] language sql immutable set search_path='' as $$
 select array['welcome','garden','featured','calendar','peacemakers','status','expressions','peace-in-practice','orbit','milestone','live-feed']
$$;
create function app_private.ml_tv_default_seconds(p text) returns integer language sql immutable set search_path='' as $$
 select case p when 'garden' then 180 else 60 end
$$;

-- The saved TV settings with every screen present (a screen missing from a saved list joins at the end).
create function app_private.ml_tv_settings_json() returns jsonb language sql stable set search_path='' as $$
 with s as (select * from app_private.ml_settings where singleton),
 saved as (
  select e.value->>'id' id,(e.value->>'enabled')::boolean enabled,(e.value->>'durationSeconds')::integer secs,e.ordinality n
  from s,jsonb_array_elements(case when jsonb_typeof(s.display->'playlist')='array' then s.display->'playlist' else '[]'::jsonb end) with ordinality e
  where e.value->>'id'=any(app_private.ml_tv_scenes())),
 merged as (
  select id,enabled,secs,n from saved
  union all
  select x.id,true,app_private.ml_tv_default_seconds(x.id),100+x.n from unnest(app_private.ml_tv_scenes()) with ordinality x(id,n)
  where not exists(select 1 from saved where saved.id=x.id))
 select jsonb_build_object('version',s.version,
  'motion',coalesce(case when s.display->>'motion' in ('calm','standard','lively','still') then s.display->>'motion' end,'standard'),
  'pauseArrivals',coalesce((s.display->>'pauseArrivals')::boolean,false),
  'pauseRotation',coalesce((s.display->>'pauseRotation')::boolean,false),
  'playlist',(select jsonb_agg(jsonb_build_object('id',id,'enabled',enabled,'durationSeconds',greatest(12,least(180,secs))) order by n) from merged))
 from s
$$;

create function app_private.ml_tv_aggregate(p_from date,p_to date) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('periodStart',coalesce(p_from::text,''),'periodEnd',coalesce(p_to::text,''),'recognitions',a.recognitions,
  'expressionCounts',a.counts,'expressionTotal',a.total,'revision',1)
 from (select coalesce(sum(d.recognitions),0)::integer recognitions,coalesce(sum(d.expression_total),0)::integer total,
   to_jsonb(array(select coalesce(sum(x.expression_counts[i]),0)::integer from generate_series(1,9) i
    left join app_private.ml_daily_totals x on (p_from is null or x.period_start>=p_from) and (p_to is null or x.period_start<=p_to) group by i order by i)) counts
  from app_private.ml_daily_totals d where (p_from is null or d.period_start>=p_from) and (p_to is null or d.period_start<=p_to)) a
$$;

create function app_private.ml_tv_snapshot() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date:=app_private.ml_today();week_start date;prev_start date;month_start date;s app_private.ml_settings;
 prior integer[];cur integer[];focus integer:=1;others integer[];target integer;normal boolean;now_at timestamptz:=clock_timestamp();
begin
 select * into s from app_private.ml_settings where singleton;
 week_start:=today-extract(dow from today)::integer;prev_start:=week_start-7;month_start:=date_trunc('month',today)::date;
 -- The week's focus is the expression used least last week (ties take the first of the nine); its goal is one
 -- above the fourth highest of the other eight this week. The same rule as the old TV.
 prior:=array(select coalesce(sum(x.expression_counts[i]),0)::integer from generate_series(1,9) i
  left join app_private.ml_daily_totals x on x.period_start between prev_start and week_start-1 group by i order by i);
 cur:=array(select coalesce(sum(x.expression_counts[i]),0)::integer from generate_series(1,9) i
  left join app_private.ml_daily_totals x on x.period_start between week_start and today group by i order by i);
 for i in 2..9 loop if prior[i]<prior[focus] then focus:=i;end if;end loop;
 others:=array(select v from unnest(cur) with ordinality u(v,n) where n<>focus order by v desc);
 target:=greatest(1,coalesce(others[4],0)+1);
 normal:=app_private.ml_live() and s.mode='normal';
 return jsonb_build_object(
  'serverTime',now_at,'revision',s.version,
  'settings',app_private.ml_tv_settings_json()||jsonb_build_object('mode',s.mode,'collectionOpen',s.collection_open and app_private.ml_live()),
  'presentation',jsonb_build_object('version','color-polish-v6','enabled',app_private.ml_live(),'playlist',app_private.ml_tv_settings_json()->'playlist'),
  'recognitions',case when normal then coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'recipient',r.recipient,'message',r.message,
    'expressionIds',to_jsonb(app_private.ml_ids(r.id)),'status','published','createdAt',r.created_at,'firstPublishedAt',r.first_published_at,
    -- Kept forever. The TV wants an expiry; a fixed one far ahead keeps each record the same between polls,
    -- so screens and arrivals are not rebuilt every five seconds.
    'expiresAt',r.first_published_at+interval '100 years','hearts',app_private.ml_heart_count(r.id)) order by r.first_published_at desc,r.id desc)
   from (select * from app_private.ml_recognitions where status='published' order by first_published_at desc,id desc limit 100) r),'[]'::jsonb) else '[]'::jsonb end,
  'arrivals',case when normal then coalesce((select jsonb_agg(jsonb_build_object('eventId','ml-'||r.id,'recognitionId',r.id,'publishedAt',r.first_published_at) order by r.first_published_at)
   from app_private.ml_recognitions r where r.status='published' and r.first_published_at>now_at-interval '15 minutes'),'[]'::jsonb) else '[]'::jsonb end,
  'hearts',case when normal then (select count(*)::integer from app_private.ml_hearts h join app_private.ml_recognitions r on r.id=h.recognition_id and r.status='published') else 0 end,
  'insights',jsonb_build_object(
   'calendar',coalesce((select jsonb_agg(app_private.ml_tv_aggregate(g.dd::date,g.dd::date) order by g.dd) from generate_series(month_start,today,interval '1 day') g(dd)),'[]'::jsonb),
   'currentWeek',app_private.ml_tv_aggregate(week_start,today),
   'previousWeek',app_private.ml_tv_aggregate(prev_start,week_start-1),
   'month',app_private.ml_tv_aggregate(month_start,today),
   'campaign',app_private.ml_tv_aggregate(null,today),
   'goal',jsonb_build_object('weekStart',week_start,'weekEnd',week_start+6,'expressionId',focus,'value',cur[focus],'target',target,'achieved',cur[focus]>=target)));
end;
$$;

-- TV settings: a manager grant or the owner. Version-checked against the shared settings row, safe to repeat.
create function app_private.ml_tv_command(p jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();req uuid;ev integer;result jsonb;s app_private.ml_settings;d jsonb;pl jsonb;
begin
 if not app_private.ml_settings_manager(a) then raise exception 'ML_DENIED' using errcode='42501';end if;
 begin req:=(p->>'requestId')::uuid;ev:=(p->>'expectedVersion')::integer;exception when others then raise exception 'ML_INVALID' using errcode='22023';end;
 if req is null or ev is null or ev<1 then raise exception 'ML_INVALID' using errcode='22023';end if;
 select x.result into result from app_private.ml_receipts x where x.actor_id=a and x.request_id=req;
 if found then return result;end if;
 if exists(select 1 from jsonb_object_keys(p) k where k not in ('requestId','expectedVersion','playlist','motion','pauseArrivals','pauseRotation'))
  or (p ? 'motion' and coalesce(p->>'motion','') not in ('calm','standard','lively','still'))
  or (p ? 'pauseArrivals' and jsonb_typeof(p->'pauseArrivals')<>'boolean')
  or (p ? 'pauseRotation' and jsonb_typeof(p->'pauseRotation')<>'boolean') then raise exception 'ML_INVALID' using errcode='22023';end if;
 if p ? 'playlist' then
  pl:=p->'playlist';
  if jsonb_typeof(pl)<>'array' or jsonb_array_length(pl)<>cardinality(app_private.ml_tv_scenes())
   or exists(select 1 from jsonb_array_elements(pl) e where jsonb_typeof(e)<>'object' or not (e->>'id'=any(app_private.ml_tv_scenes()))
     or jsonb_typeof(e->'enabled')<>'boolean' or jsonb_typeof(e->'durationSeconds')<>'number'
     or (e->>'durationSeconds')::numeric<>floor((e->>'durationSeconds')::numeric) or (e->>'durationSeconds')::integer not between 12 and 180
     or exists(select 1 from jsonb_object_keys(e) k where k not in ('id','enabled','durationSeconds')))
   or (select count(distinct e->>'id') from jsonb_array_elements(pl) e)<>cardinality(app_private.ml_tv_scenes())
   or not exists(select 1 from jsonb_array_elements(pl) e where (e->>'enabled')::boolean) then raise exception 'ML_INVALID' using errcode='22023';end if;
 end if;
 select * into s from app_private.ml_settings where singleton for update;
 if s.version<>ev then raise exception 'ML_STALE' using errcode='P0001';end if;
 d:=s.display;
 if p ? 'playlist' then d:=d||jsonb_build_object('playlist',pl);end if;
 if p ? 'motion' then d:=d||jsonb_build_object('motion',p->'motion');end if;
 if p ? 'pauseArrivals' then d:=d||jsonb_build_object('pauseArrivals',p->'pauseArrivals');end if;
 if p ? 'pauseRotation' then d:=d||jsonb_build_object('pauseRotation',p->'pauseRotation');end if;
 update app_private.ml_settings set display=d,version=version+1,updated_at=clock_timestamp(),updated_by=a where singleton;
 insert into app_private.ml_review_history(actor_member_id,action,version) values(a,'tv_settings',ev+1);
 result:=jsonb_build_object('ok',true,'tv',app_private.ml_tv_settings_json());
 insert into app_private.ml_receipts(actor_id,request_id,result) values(a,req,result);
 return result;
end;
$$;

-- Reviewers read the TV settings in Manage (managers and the owner change them).
create function app_private.ml_tv_settings() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();
begin
 if not app_private.ml_reviewer(a) then raise exception 'ML_DENIED' using errcode='42501';end if;
 return jsonb_build_object('tv',app_private.ml_tv_settings_json(),'canManage',app_private.ml_settings_manager(a));
end;
$$;

create function public.ml_tv_snapshot() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.ml_tv_snapshot()$$;
create function public.ml_tv_command(p jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.ml_tv_command(p)$$;
create function public.ml_tv_settings() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.ml_tv_settings()$$;

revoke all on function app_private.ml_tv_scenes(),app_private.ml_tv_default_seconds(text),app_private.ml_tv_settings_json(),
 app_private.ml_tv_aggregate(date,date),app_private.ml_tv_snapshot(),app_private.ml_tv_command(jsonb),app_private.ml_tv_settings()
 from public,anon,authenticated,service_role;
revoke all on function public.ml_tv_snapshot(),public.ml_tv_command(jsonb),public.ml_tv_settings() from public,anon,authenticated,service_role;
grant execute on function app_private.ml_tv_command(jsonb),app_private.ml_tv_settings() to authenticated;
grant execute on function public.ml_tv_command(jsonb),public.ml_tv_settings() to authenticated;
grant execute on function app_private.ml_tv_snapshot() to service_role;
grant execute on function public.ml_tv_snapshot() to service_role;
commit;
