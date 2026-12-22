// Mother's Love one-time copy (one app plan A2, slice 5; ml-d05 "move everything"; AGENTS.md "One-time data moves").
// The SQL lives here, outside app/, components/ and lib/, so no runtime code and no migration carries it.
// Every statement is plain SQL so the same text runs in the real copy (psql) and in the PGlite rehearsal.
import {randomBytes} from 'node:crypto';

/** Read-only export of the old site's records as one JSON value. Run on the old database only. */
export const EXPORT_SQL=`select json_build_object(
 'format','mothers-love-copy-v1','exportedAt',clock_timestamp(),
 'recognitions',coalesce((select json_agg(json_build_object('id',r.id,'submittedName',r.submitted_name,'recipient',r.recipient,'message',r.message,
   'status',r.status,'reason',r.reason_category,'createdAt',r.created_at,'firstPublishedAt',r.first_published_at,'version',r.version,'featured',r.featured,
   'updatedAt',r.updated_at,
   'expressionIds',(select coalesce(json_agg(e.expression_id order by e.expression_id),'[]'::json) from mothers_love.recognition_expressions e where e.recognition_id=r.id),
   'contribution',(select json_build_object('periodStart',c.period_start,'vector',c.contribution) from mothers_love.contribution_state c where c.recognition_id=r.id))
   order by r.created_at,r.id) from mothers_love.recognitions r),'[]'::json),
 'hearts',coalesce((select json_agg(json_build_object('recognitionId',h.recognition_id,'key',h.visitor_hash,'at',h.created_at) order by h.recognition_id,h.visitor_hash)
   from mothers_love.recognition_reactions h),'[]'::json),
 'daily',coalesce((select json_agg(json_build_object('day',d.period_start,'recognitions',d.recognitions,'counts',d.expression_counts,'total',d.expression_total) order by d.period_start)
   from mothers_love.daily_aggregates d where d.period_start=d.period_end),'[]'::json),
 'history',coalesce((select json_agg(json_build_object('actor',a.actor_user_id,'role',m.role,'action',a.action_category,'targetId',a.target_id,'reason',a.reason_category,
   'outcome',a.outcome,'version',case when (a.metadata->>'version') ~ '^[0-9]{1,9}$' then (a.metadata->>'version')::integer end,'at',a.created_at) order by a.created_at,a.id)
   from mothers_love.admin_audit a left join mothers_love.admin_memberships m on m.user_id=a.actor_user_id),'[]'::json),
 'archive',coalesce((select json_agg(json_build_object('id',x.id,'submittedName',x.submitted_name,'recipient',x.recipient,'message',x.message,'status',x.status,
   'reason',x.reason_category,'createdAt',x.created_at,'firstPublishedAt',x.first_published_at,'expiresAt',x.expires_at,'version',x.version,'featured',x.featured,
   'updatedAt',x.updated_at,'expressionIds',x.expression_ids,'heartCount',x.heart_count,'archivedAt',x.archived_at) order by x.archived_at,x.id)
   from mothers_love.recognitions_archive x),'[]'::json)
)::text as export`;

/** The counts the plan expects to see, worked out from an export (no names or messages). */
export function exportCounts(data){
 return {recognitions:data.recognitions.length,expressions:data.recognitions.reduce((n,r)=>n+r.expressionIds.length,0),hearts:data.hearts.length,
  history:data.history.length,archive:data.archive.length,days:data.daily.length};
}

function quoted(text){
 let tag;do{tag='$ml_'+randomBytes(6).toString('hex')+'$';}while(text.includes(tag));
 return tag+text+tag;
}

function readCopy(text,{back=false}={}){
 let data;
 try{data=JSON.parse(text);}catch{throw Error('Invalid copy file JSON.');}
 const fields=back?['recognitions','hearts']:['recognitions','hearts','daily','history','archive'];
 const format=back?'mothers-love-copy-back-v1':'mothers-love-copy-v1';
 if(data?.format!==format || !fields.every(key=>Array.isArray(data[key]))) {
  throw Error(back?"Not a Mother's Love copy-back file.":"Not a Mother's Love copy file.");
 }
}

const historyAction=`coalesce(left(nullif(btrim(regexp_replace(lower(coalesce(h->>'action','')),'[^a-z_]+','_','g'),'_'),''),40),'earlier_action')`;
const legacyHistoryExport=`h->>'actor',h->>'role',${historyAction},(h->>'targetId')::uuid,
 nullif(h->>'reason',''),coalesce(h->>'outcome','success'),(h->>'version')::integer,(h->>'at')::timestamptz`;
const legacyHistoryColumns='legacy_actor_ref,legacy_actor_role,action,target_id,reason_category,outcome,version,created_at';

// All timestamps are compared as database instants. The copied records have no linked sender.
function sameRecognition(record,source){
 return `(${record}.submitted_name,${record}.recipient,${record}.message,${record}.status,${record}.reason_category,
  ${record}.created_at,${record}.first_published_at,${record}.version,${record}.featured,${record}.updated_at)
  is not distinct from (${source}->>'submittedName',${source}->>'recipient',${source}->>'message',${source}->>'status',nullif(${source}->>'reason',''),
  (${source}->>'createdAt')::timestamptz,(${source}->>'firstPublishedAt')::timestamptz,(${source}->>'version')::integer,
  (${source}->>'featured')::boolean,(${source}->>'updatedAt')::timestamptz)`;
}

function sameExpressions(record,source,table){
 return `array(select e.expression_id::integer from ${table} e where e.recognition_id=${record}.id order by 1)
  = array(select value::integer from jsonb_array_elements_text(${source}->'expressionIds') value order by 1)`;
}

function sameContribution(record,source,table){
 return `(case when jsonb_typeof(${source}->'contribution')='object' then exists(
   select 1 from ${table} stored where stored.recognition_id=${record}.id
   and stored.period_start is not distinct from (${source}->'contribution'->>'periodStart')::date
   and stored.contribution=array(select value::integer from jsonb_array_elements_text(${source}->'contribution'->'vector') value))
  else not exists(select 1 from ${table} stored where stored.recognition_id=${record}.id) end)`;
}

// The export supplies historic totals directly. A day can include archived activity whose contribution row is gone.
function dailyComparison(exportCte,actualRows){
 return `daily_base as (
  select (d->>'day')::date period_start,(d->>'recognitions')::integer recognitions,
    array(select v::integer from jsonb_array_elements_text(d->'counts') v) counts,(d->>'total')::integer total
  from ${exportCte},jsonb_array_elements(j->'daily') d
 ), delta_counts as (
  select c.period_start,i,sum(c.vector[i]) delta
  from day_deltas c cross join generate_series(1,10) i
  where c.period_start is not null group by c.period_start,i
 ), delta_days as (
  select period_start,max(delta) filter(where i=1) recognitions,
   array_agg(delta order by i) filter(where i>1) counts,sum(delta) filter(where i>1) total
  from delta_counts group by period_start
 ), expected_days as (
  select coalesce(b.period_start,d.period_start) period_start,coalesce(b.recognitions,0)+coalesce(d.recognitions,0) recognitions,
    array(select coalesce(b.counts[i],0)+coalesce(d.counts[i],0) from generate_series(1,9) i order by i) counts,
    coalesce(b.total,0)+coalesce(d.total,0) total
  from daily_base b full join delta_days d using(period_start)
 ), different_days as (
  select count(*) n from expected_days e full join
   (${actualRows}) a
   on a.period_start=e.period_start
  where (coalesce(e.recognitions,0),coalesce(e.counts,array[0,0,0,0,0,0,0,0,0]::bigint[]),coalesce(e.total,0))
   is distinct from (coalesce(a.recognitions,0),coalesce(a.expression_counts,array[0,0,0,0,0,0,0,0,0])::bigint[],coalesce(a.expression_total,0))
 )`;
}

/**
 * One transaction on lvz.app: refuses if anything was copied before; brings every recognition over with its id,
 * times, status, reason, version and featured flag (origin 'copied'), its expressions, its counting record and
 * the old daily totals (added to any day that already has new ones), every old heart as a 'legacy' heart, the
 * reviewer history (old login id kept as a reference only) and the permanent archive. With dryRun it rolls back.
 */
export function importSql(exportText,{dryRun=false}={}){
 readCopy(exportText);
 return `begin;
create temporary table ml_copy_src(j jsonb) on commit drop;
insert into ml_copy_src values (${quoted(exportText)}::jsonb);
do $guard$ begin
 if exists(select 1 from app_private.ml_recognitions where origin='copied') or exists(select 1 from app_private.ml_hearts where source='legacy')
  or exists(select 1 from app_private.ml_archive) then raise exception 'ML_COPY_ALREADY_DONE'; end if;
end $guard$;
insert into app_private.ml_recognitions(id,submitted_name,sender_member_id,recipient,message,status,reason_category,created_at,first_published_at,version,featured,updated_at,origin)
 select (r->>'id')::uuid,r->>'submittedName',null,r->>'recipient',r->>'message',r->>'status',nullif(r->>'reason',''),(r->>'createdAt')::timestamptz,
  (r->>'firstPublishedAt')::timestamptz,(r->>'version')::integer,(r->>'featured')::boolean,(r->>'updatedAt')::timestamptz,'copied'
 from ml_copy_src,jsonb_array_elements(j->'recognitions') r;
insert into app_private.ml_recognition_expressions(recognition_id,expression_id)
 select (r->>'id')::uuid,e::smallint from ml_copy_src,jsonb_array_elements(j->'recognitions') r,jsonb_array_elements_text(r->'expressionIds') e;
insert into app_private.ml_contributions(recognition_id,period_start,contribution)
 select (r->>'id')::uuid,(r->'contribution'->>'periodStart')::date,array(select v::integer from jsonb_array_elements_text(r->'contribution'->'vector') v)
 from ml_copy_src,jsonb_array_elements(j->'recognitions') r where jsonb_typeof(r->'contribution')='object';
insert into app_private.ml_daily_totals(period_start,recognitions,expression_counts,expression_total)
 select (d->>'day')::date,(d->>'recognitions')::integer,array(select v::integer from jsonb_array_elements_text(d->'counts') v),(d->>'total')::integer
 from ml_copy_src,jsonb_array_elements(j->'daily') d
 on conflict(period_start) do update set recognitions=app_private.ml_daily_totals.recognitions+excluded.recognitions,
  expression_counts=array(select a+b from unnest(app_private.ml_daily_totals.expression_counts,excluded.expression_counts) x(a,b)),
  expression_total=app_private.ml_daily_totals.expression_total+excluded.expression_total,revision=app_private.ml_daily_totals.revision+1,updated_at=clock_timestamp();
insert into app_private.ml_hearts(recognition_id,source,heart_key,created_at)
 select (h->>'recognitionId')::uuid,'legacy',h->>'key',(h->>'at')::timestamptz from ml_copy_src,jsonb_array_elements(j->'hearts') h;
insert into app_private.ml_review_history(${legacyHistoryColumns})
 select ${legacyHistoryExport} from ml_copy_src,jsonb_array_elements(j->'history') h;
insert into app_private.ml_archive(id,submitted_name,recipient,message,status,reason_category,created_at,first_published_at,expires_at,version,featured,updated_at,expression_ids,heart_count,archived_at)
 select (x->>'id')::uuid,x->>'submittedName',x->>'recipient',x->>'message',x->>'status',nullif(x->>'reason',''),(x->>'createdAt')::timestamptz,(x->>'firstPublishedAt')::timestamptz,
  (x->>'expiresAt')::timestamptz,(x->>'version')::integer,(x->>'featured')::boolean,(x->>'updatedAt')::timestamptz,
  array(select v::smallint from jsonb_array_elements_text(x->'expressionIds') v),(x->>'heartCount')::integer,(x->>'archivedAt')::timestamptz
 from ml_copy_src,jsonb_array_elements(j->'archive') x;
${dryRun?'rollback;':'commit;'}`;
}

/** Compare the approved source fields and the resulting stored totals. Report counts only. */
export function compareSql(exportText){
 readCopy(exportText);
 return `with src as (select ${quoted(exportText)}::jsonb j),
old_r as (select r from src,jsonb_array_elements(j->'recognitions') r),
rec as (
 select t.id is not null as present,
  (${sameRecognition('t','r')}) and t.origin='copied' and t.sender_member_id is null as fields,
  ${sameExpressions('t','r','app_private.ml_recognition_expressions')} as expressions,
  ${sameContribution('t','r','app_private.ml_contributions')} as counting
 from old_r left join app_private.ml_recognitions t on t.id=(r->>'id')::uuid
), old_hearts as (
 select (h->>'recognitionId')::uuid id,h->>'key' key,(h->>'at')::timestamptz at
 from src,jsonb_array_elements(j->'hearts') h
), copied_hearts as (
 select recognition_id id,heart_key key,created_at at from app_private.ml_hearts where source='legacy'
), different_hearts as (
 (select * from old_hearts except all select * from copied_hearts)
 union all
 (select * from copied_hearts except all select * from old_hearts)
), old_history as (
 select ${legacyHistoryExport},null::uuid from src,jsonb_array_elements(j->'history') h
), copied_history as (
 select ${legacyHistoryColumns},actor_member_id
 from app_private.ml_review_history where legacy_actor_ref is not null
), different_history as (
 (select * from old_history except all select * from copied_history)
 union all
 (select * from copied_history except all select * from old_history)
), old_archive as (select x from src,jsonb_array_elements(j->'archive') x),
different_archive as (
 select count(*) n from old_archive full join app_private.ml_archive a on a.id=(x->>'id')::uuid
 where a.id is null or x is null or not (${sameRecognition('a','x')})
  or (a.expires_at,a.expression_ids,a.heart_count,a.archived_at) is distinct from (
   (x->>'expiresAt')::timestamptz,array(select v::smallint from jsonb_array_elements_text(x->'expressionIds') v),
   (x->>'heartCount')::integer,(x->>'archivedAt')::timestamptz)
), day_deltas as (
 select c.period_start,c.contribution vector
 from app_private.ml_contributions c join app_private.ml_recognitions r on r.id=c.recognition_id
 where r.origin<>'copied'
), ${dailyComparison('src','select * from app_private.ml_daily_totals')}
select json_build_object(
 'checked',(select count(*) from rec),
 'extraRecognitions',(select count(*) from app_private.ml_recognitions t where t.origin='copied'
  and not exists(select 1 from old_r where (r->>'id')::uuid=t.id)),
 'missing',(select count(*) from rec where not present),
 'differentFields',(select count(*) from rec where present and fields is not true),
 'differentExpressions',(select count(*) from rec where present and expressions is not true),
 'differentCounting',(select count(*) from rec where present and counting is not true),
 'differentHearts',(select count(distinct id) from different_hearts),
 'differentHistoryRows',(select count(*) from different_history),
 'differentArchive',(select n from different_archive),
 'differentDays',(select n from different_days)
)::text as report`;
}

export function reportMatches(report){
 return ['extraRecognitions','missing','differentFields','differentExpressions','differentCounting',
  'differentHearts','differentHistoryRows','differentArchive','differentDays'].every(key=>report[key]===0);
}

/**
 * Catch-up on switch day (one app plan ml-p10): after the first copy, brings lvz.app's copied records in line with a
 * newer export of the old site, in one transaction. New old recognitions are added, changed ones updated (fields,
 * expressions, counting record through the same day-total rule the app uses), ones deleted on the old site removed,
 * legacy hearts made equal, and new history and archive rows added. Records sent on lvz.app are never touched; an
 * id that belongs to one stops the run. Afterwards compareSql on the same file must match.
 */
export function syncSql(exportText,{dryRun=false}={}){
 readCopy(exportText);
 return `begin;
create temporary table ml_copy_src(j jsonb) on commit drop;
insert into ml_copy_src values (${quoted(exportText)}::jsonb);
-- Keep heart writes out between the conflict check and any cascading delete.
set local lock_timeout='5s';
lock table app_private.ml_hearts in share row exclusive mode;
do $sync$
declare j jsonb;r jsonb;t app_private.ml_recognitions;c app_private.ml_contributions;v integer[];pday date;rid uuid;heart_conflicts bigint;
begin
 select x.j into j from ml_copy_src x;
 if not exists(select 1 from app_private.ml_recognitions where origin='copied') and not exists(select 1 from app_private.ml_archive) then
  raise exception 'ML_COPY_NOT_DONE';end if;
 if exists(select 1 from jsonb_array_elements(j->'recognitions') s join app_private.ml_recognitions x on x.id=(s->>'id')::uuid where x.origin<>'copied') then
  raise exception 'ML_COPY_ID_CLASH';end if;
 select count(*) into heart_conflicts
 from app_private.ml_recognitions x
 where x.origin='copied'
   and not exists(select 1 from jsonb_array_elements(j->'recognitions') s where (s->>'id')::uuid=x.id)
   and exists(select 1 from app_private.ml_hearts h where h.recognition_id=x.id and h.source<>'legacy');
 if heart_conflicts>0 then raise exception 'ML_COPY_NATIVE_HEART_CONFLICT (%)',heart_conflicts;end if;
 -- Gone from the old site: take its counts back, then remove it.
 for t in select * from app_private.ml_recognitions x where x.origin='copied'
   and not exists(select 1 from jsonb_array_elements(j->'recognitions') s where (s->>'id')::uuid=x.id) loop
  select * into c from app_private.ml_contributions where recognition_id=t.id;
  if c.period_start is not null then perform app_private.ml_set_contribution(t.id,c.period_start,app_private.ml_zero());end if;
  -- History rows keep the id as a reference, as on the old site (there is no link to break).
  delete from app_private.ml_recognitions where id=t.id;
 end loop;
 for r in select * from jsonb_array_elements(j->'recognitions') loop
  rid:=(r->>'id')::uuid;
  v:=case when jsonb_typeof(r->'contribution')='object' then array(select x::integer from jsonb_array_elements_text(r->'contribution'->'vector') x) else app_private.ml_zero() end;
  pday:=(r->'contribution'->>'periodStart')::date;
  select * into t from app_private.ml_recognitions where id=rid;
  if not found then
   insert into app_private.ml_recognitions(id,submitted_name,sender_member_id,recipient,message,status,reason_category,created_at,first_published_at,version,featured,updated_at,origin)
    values(rid,r->>'submittedName',null,r->>'recipient',r->>'message',r->>'status',nullif(r->>'reason',''),(r->>'createdAt')::timestamptz,
     (r->>'firstPublishedAt')::timestamptz,(r->>'version')::integer,(r->>'featured')::boolean,(r->>'updatedAt')::timestamptz,'copied');
  else
   update app_private.ml_recognitions set submitted_name=r->>'submittedName',recipient=r->>'recipient',message=r->>'message',status=r->>'status',
    reason_category=nullif(r->>'reason',''),created_at=(r->>'createdAt')::timestamptz,first_published_at=(r->>'firstPublishedAt')::timestamptz,
    version=(r->>'version')::integer,featured=(r->>'featured')::boolean,updated_at=(r->>'updatedAt')::timestamptz
   where id=rid and not (${sameRecognition('ml_recognitions','r')});
  end if;
  delete from app_private.ml_recognition_expressions where recognition_id=rid
   and expression_id not in (select x::smallint from jsonb_array_elements_text(r->'expressionIds') x);
  insert into app_private.ml_recognition_expressions(recognition_id,expression_id)
   select rid,x::smallint from jsonb_array_elements_text(r->'expressionIds') x
   where not exists(select 1 from app_private.ml_recognition_expressions e where e.recognition_id=rid and e.expression_id=x::smallint);
  -- Counting record: unchanged ones are left alone; a change moves the day totals by the difference.
  -- No counting record on the old site means none here either.
  select * into c from app_private.ml_contributions where recognition_id=rid;
  if jsonb_typeof(r->'contribution') is distinct from 'object' then
   if found then
    if c.period_start is not null then perform app_private.ml_set_contribution(rid,c.period_start,app_private.ml_zero());end if;
    delete from app_private.ml_contributions where recognition_id=rid;
   end if;
  elsif not found or c.period_start is distinct from pday or c.contribution<>v then
   if found and c.period_start is not null then perform app_private.ml_set_contribution(rid,c.period_start,app_private.ml_zero());end if;
   delete from app_private.ml_contributions where recognition_id=rid;
   if pday is null then insert into app_private.ml_contributions(recognition_id,period_start,contribution) values(rid,null,v);
   else perform app_private.ml_set_contribution(rid,pday,v);end if;
  end if;
 end loop;
 delete from app_private.ml_hearts h where h.source='legacy' and not exists(select 1 from jsonb_array_elements(j->'hearts') s
  where (s->>'recognitionId')::uuid=h.recognition_id and s->>'key'=h.heart_key);
 insert into app_private.ml_hearts(recognition_id,source,heart_key,created_at)
  select (s->>'recognitionId')::uuid,'legacy',s->>'key',(s->>'at')::timestamptz from jsonb_array_elements(j->'hearts') s
  on conflict(recognition_id,source,heart_key) do update set created_at=excluded.created_at
  where ml_hearts.created_at is distinct from excluded.created_at;
 insert into app_private.ml_review_history(${legacyHistoryColumns})
  select ${legacyHistoryExport} from jsonb_array_elements(j->'history') h
  except all
  select ${legacyHistoryColumns} from app_private.ml_review_history where legacy_actor_ref is not null;
 insert into app_private.ml_archive(id,submitted_name,recipient,message,status,reason_category,created_at,first_published_at,expires_at,version,featured,updated_at,expression_ids,heart_count,archived_at)
  select (x->>'id')::uuid,x->>'submittedName',x->>'recipient',x->>'message',x->>'status',nullif(x->>'reason',''),(x->>'createdAt')::timestamptz,(x->>'firstPublishedAt')::timestamptz,
   (x->>'expiresAt')::timestamptz,(x->>'version')::integer,(x->>'featured')::boolean,(x->>'updatedAt')::timestamptz,
   array(select e::smallint from jsonb_array_elements_text(x->'expressionIds') e),(x->>'heartCount')::integer,(x->>'archivedAt')::timestamptz
  from jsonb_array_elements(j->'archive') x where not exists(select 1 from app_private.ml_archive a where a.id=(x->>'id')::uuid);
end $sync$;
${dryRun?'rollback;':'commit;'}`;
}

/**
 * Copy back, for a rollback after the switch (ml-p09): read on lvz.app, everything the old site does not have.
 * Every recognition sent on lvz.app, every copied one changed on lvz.app after the switch time, and every heart
 * given on lvz.app (as a one-way fingerprint the old site can store). Never the lvz.app member it came from.
 */
export function exportBackSql(since){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(String(since)))throw Error('Give the switch time as an ISO time with a zone, for example 2027-01-10T18:00:00Z.');
 return `select json_build_object('format','mothers-love-copy-back-v1','since',${quoted(since)}::timestamptz,'exportedAt',clock_timestamp(),
 'recognitions',coalesce((select json_agg(json_build_object('id',r.id,'origin',r.origin,'submittedName',r.submitted_name,'recipient',r.recipient,'message',r.message,
   'status',r.status,'reason',r.reason_category,'createdAt',r.created_at,'firstPublishedAt',r.first_published_at,'version',r.version,'featured',r.featured,'updatedAt',r.updated_at,
   'expressionIds',(select coalesce(json_agg(e.expression_id order by e.expression_id),'[]'::json) from app_private.ml_recognition_expressions e where e.recognition_id=r.id),
   'contribution',(select json_build_object('periodStart',c.period_start,'vector',c.contribution) from app_private.ml_contributions c where c.recognition_id=r.id))
   order by r.created_at,r.id) from app_private.ml_recognitions r where r.origin<>'copied' or r.updated_at>${quoted(since)}::timestamptz),'[]'::json),
 'hearts',coalesce((select json_agg(json_build_object('recognitionId',h.recognition_id,'key',encode(sha256(convert_to('lvz:'||h.source||':'||h.heart_key,'UTF8')),'hex'),'at',h.created_at)
   order by h.recognition_id,h.created_at) from app_private.ml_hearts h where h.source<>'legacy'),'[]'::json)
)::text as export`;
}

/**
 * Writes the copy-back file into the old site in one transaction (rollback only, with Anthony's yes for that run).
 * New ones are added with the old site's never-expire rule and counted through its own day-total function; a copied
 * one is updated only when lvz.app holds a newer version; hearts are added once. Running it again changes nothing.
 */
export function importBackSql(text,{dryRun=false}={}){
 readCopy(text,{back:true});
 return `begin;
create temporary table ml_back_src(j jsonb) on commit drop;
insert into ml_back_src values (${quoted(text)}::jsonb);
set local lock_timeout='5s';
lock table mothers_love.recognitions,mothers_love.recognition_reactions in share row exclusive mode;
do $back$
declare j jsonb;r jsonb;o mothers_love.recognitions;c mothers_love.contribution_state;v integer[];pday date;rid uuid;d integer[];
begin
 select x.j into j from ml_back_src x;
 for r in select * from jsonb_array_elements(j->'recognitions') loop
  rid:=(r->>'id')::uuid;
  v:=case when jsonb_typeof(r->'contribution')='object' then array(select x::integer from jsonb_array_elements_text(r->'contribution'->'vector') x) else array[0,0,0,0,0,0,0,0,0,0] end;
  pday:=(r->'contribution'->>'periodStart')::date;
  select * into o from mothers_love.recognitions where id=rid;
  if found then
   if (${sameRecognition('o','r')})
     and (r->>'origin'='copied' or o.expires_at=o.created_at+interval '100 years')
     and ${sameExpressions('o','r','mothers_love.recognition_expressions')}
     and ${sameContribution('o','r','mothers_love.contribution_state')} then continue;end if;
   if r->>'origin' is distinct from 'copied' or o.version>=(r->>'version')::integer
    or o.updated_at>(r->>'updatedAt')::timestamptz or o.created_at is distinct from (r->>'createdAt')::timestamptz then
    raise exception 'ML_COPY_BACK_RECORD_CONFLICT';
   end if;
  elsif r->>'origin'='copied' then
   raise exception 'ML_COPY_BACK_MISSING_SOURCE';
  end if;
  if o.id is null then
   insert into mothers_love.recognitions(id,submitted_name,recipient,message,status,reason_category,created_at,first_published_at,expires_at,version,featured,updated_at)
    values(rid,r->>'submittedName',r->>'recipient',r->>'message',r->>'status',nullif(r->>'reason',''),(r->>'createdAt')::timestamptz,(r->>'firstPublishedAt')::timestamptz,
     (r->>'createdAt')::timestamptz+interval '100 years',(r->>'version')::integer,(r->>'featured')::boolean,(r->>'updatedAt')::timestamptz);
  else
   update mothers_love.recognitions set submitted_name=r->>'submittedName',recipient=r->>'recipient',message=r->>'message',status=r->>'status',
    reason_category=nullif(r->>'reason',''),first_published_at=(r->>'firstPublishedAt')::timestamptz,version=(r->>'version')::integer,
    featured=(r->>'featured')::boolean,updated_at=(r->>'updatedAt')::timestamptz where id=rid;
  end if;
  delete from mothers_love.recognition_expressions where recognition_id=rid;
  insert into mothers_love.recognition_expressions(recognition_id,expression_id) select rid,x::smallint from jsonb_array_elements_text(r->'expressionIds') x;
  select * into c from mothers_love.contribution_state where recognition_id=rid;
  if found and c.period_start is not null then
   d:=array(select -c.contribution[i] from generate_series(1,10) i order by i);perform mothers_love.ml_apply_delta(c.period_start,d,d[1]);end if;
  delete from mothers_love.contribution_state where recognition_id=rid;
  if jsonb_typeof(r->'contribution')='object' then
   insert into mothers_love.contribution_state(recognition_id,period_start,contribution) values(rid,pday,v);
   if pday is not null then perform mothers_love.ml_apply_delta(pday,v,v[1]);end if;
  end if;
 end loop;
 if exists(
  select 1 from jsonb_array_elements(j->'hearts') h
  left join mothers_love.recognitions legacy on legacy.id=(h->>'recognitionId')::uuid
  left join mothers_love.recognition_reactions heart on heart.recognition_id=legacy.id and heart.visitor_hash=h->>'key'
  where legacy.id is null or (heart.recognition_id is not null and heart.created_at is distinct from (h->>'at')::timestamptz)
 ) then raise exception 'ML_COPY_BACK_HEART_CONFLICT';end if;
 insert into mothers_love.recognition_reactions(recognition_id,visitor_hash,created_at)
  select (h->>'recognitionId')::uuid,h->>'key',(h->>'at')::timestamptz from jsonb_array_elements(j->'hearts') h
  on conflict do nothing;
end $back$;
${dryRun?'rollback;':'commit;'}`;
}

/**
 * Compare what was written back, including the resulting totals. The baseline is a frozen export of
 * the old site taken before the first copy-back attempt, so historic totals and unrelated hearts are preserved.
 */
export function compareBackSql(text,baseline){
 readCopy(text,{back:true});
 readCopy(baseline);
 return `with src as (select ${quoted(text)}::jsonb j),
baseline as (select ${quoted(baseline)}::jsonb j),
back_records as (select r from src,jsonb_array_elements(j->'recognitions') r),
expected_hearts as (
 select (h->>'recognitionId')::uuid id,h->>'key' key,(h->>'at')::timestamptz at
 from (select j from src union all select j from baseline) exports,jsonb_array_elements(j->'hearts') h
), actual_hearts as (
 select recognition_id id,visitor_hash key,created_at at from mothers_love.recognition_reactions
), different_hearts as (
 (select * from expected_hearts except select * from actual_hearts)
 union all
 (select * from actual_hearts except select * from expected_hearts)
), rec as (
 select o.id is not null as present,
  (${sameRecognition('o','r')}) and (r->>'origin'='copied' or o.expires_at=o.created_at+interval '100 years') as fields,
  ${sameExpressions('o','r','mothers_love.recognition_expressions')} as expressions,
  ${sameContribution('o','r','mothers_love.contribution_state')} as counting
 from back_records left join mothers_love.recognitions o on o.id=(r->>'id')::uuid
), day_deltas as (
 select (r->'contribution'->>'periodStart')::date period_start,
   array(select v::integer from jsonb_array_elements_text(r->'contribution'->'vector') v) vector
 from back_records where jsonb_typeof(r->'contribution')='object'
 union all
 select (old->'contribution'->>'periodStart')::date period_start,
   array(select -v::integer from jsonb_array_elements_text(old->'contribution'->'vector') v) vector
 from baseline,jsonb_array_elements(j->'recognitions') old
 where jsonb_typeof(old->'contribution')='object'
  and exists(select 1 from back_records where r->>'id'=old->>'id')
), ${dailyComparison('baseline','select * from mothers_love.daily_aggregates where period_start=period_end')}
select json_build_object(
 'checked',(select count(*) from rec),
 'missing',(select count(*) from rec where not present),
 'differentFields',(select count(*) from rec where present and fields is not true),
 'differentExpressions',(select count(*) from rec where present and expressions is not true),
 'differentCounting',(select count(*) from rec where present and counting is not true),
 'differentHearts',(select count(distinct id) from different_hearts),
 'differentDays',(select n from different_days)
)::text as report`;
}

export function reportBackMatches(report){
 return ['missing','differentFields','differentExpressions','differentCounting',
  'differentHearts','differentDays'].every(key=>report[key]===0);
}
