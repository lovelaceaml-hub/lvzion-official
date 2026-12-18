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

/**
 * One transaction on lvz.app: refuses if anything was copied before; brings every recognition over with its id,
 * times, status, reason, version and featured flag (origin 'copied'), its expressions, its counting record and
 * the old daily totals (added to any day that already has new ones), every old heart as a 'legacy' heart, the
 * reviewer history (old login id kept as a reference only) and the permanent archive. With dryRun it rolls back.
 */
export function importSql(exportText,{dryRun=false}={}){
 const data=JSON.parse(exportText);
 if(data?.format!=='mothers-love-copy-v1')throw Error('Not a Mother\'s Love copy file.');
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
insert into app_private.ml_review_history(legacy_actor_ref,legacy_actor_role,action,target_id,reason_category,outcome,version,created_at)
 select h->>'actor',h->>'role',coalesce(left(nullif(btrim(regexp_replace(lower(coalesce(h->>'action','')),'[^a-z_]+','_','g'),'_'),''),40),'earlier_action'),(h->>'targetId')::uuid,nullif(h->>'reason',''),
  coalesce(h->>'outcome','success'),(h->>'version')::integer,(h->>'at')::timestamptz
 from ml_copy_src,jsonb_array_elements(j->'history') h;
insert into app_private.ml_archive(id,submitted_name,recipient,message,status,reason_category,created_at,first_published_at,expires_at,version,featured,updated_at,expression_ids,heart_count,archived_at)
 select (x->>'id')::uuid,x->>'submittedName',x->>'recipient',x->>'message',x->>'status',nullif(x->>'reason',''),(x->>'createdAt')::timestamptz,(x->>'firstPublishedAt')::timestamptz,
  (x->>'expiresAt')::timestamptz,(x->>'version')::integer,(x->>'featured')::boolean,(x->>'updatedAt')::timestamptz,
  array(select v::smallint from jsonb_array_elements_text(x->'expressionIds') v),(x->>'heartCount')::integer,(x->>'archivedAt')::timestamptz
 from ml_copy_src,jsonb_array_elements(j->'archive') x;
${dryRun?'rollback;':'commit;'}`;
}

/**
 * One by one comparison of the export against lvz.app. Returns one JSON value: counts on both sides and the ids
 * (never names or messages) of any recognition, day or heart set that differs. Read only.
 */
export function compareSql(exportText){
 return `with src as (select ${quoted(exportText)}::jsonb j),
old_r as (select r from src,jsonb_array_elements(j->'recognitions') r),
rec as (
 select r->>'id' id,
  t.id is not null as present,
  t.submitted_name is not distinct from r->>'submittedName' and t.recipient is not distinct from r->>'recipient' and t.message is not distinct from r->>'message'
  and t.status is not distinct from r->>'status' and t.reason_category is not distinct from nullif(r->>'reason','')
  and t.created_at is not distinct from (r->>'createdAt')::timestamptz and t.first_published_at is not distinct from (r->>'firstPublishedAt')::timestamptz
  and t.version is not distinct from (r->>'version')::integer and t.featured is not distinct from (r->>'featured')::boolean and t.origin='copied' as fields,
  coalesce((select array_agg(e.expression_id::integer order by e.expression_id) from app_private.ml_recognition_expressions e where e.recognition_id=t.id),'{}')
   = array(select v::integer from jsonb_array_elements_text(r->'expressionIds') v order by 1) as expressions,
  (jsonb_typeof(r->'contribution')<>'object' and not exists(select 1 from app_private.ml_contributions c where c.recognition_id=t.id))
   or exists(select 1 from app_private.ml_contributions c where c.recognition_id=t.id and c.period_start is not distinct from (r->'contribution'->>'periodStart')::date
     and c.contribution=array(select v::integer from jsonb_array_elements_text(r->'contribution'->'vector') v)) as counting,
  (select count(*) from app_private.ml_hearts h where h.recognition_id=t.id and h.source='legacy')
   =(select count(*) from src,jsonb_array_elements(j->'hearts') h where h->>'recognitionId'=r->>'id') as hearts
 from old_r left join app_private.ml_recognitions t on t.id=(r->>'id')::uuid),
copied_days as (
 select c.period_start as day,sum(c.contribution[1])::integer n,array(select coalesce(sum(c2.contribution[i+1]),0)::integer from generate_series(1,9) i
   left join app_private.ml_contributions c2 on c2.period_start=c.period_start and exists(select 1 from app_private.ml_recognitions x where x.id=c2.recognition_id and x.origin='copied') group by i order by i) counts
 from app_private.ml_contributions c join app_private.ml_recognitions x on x.id=c.recognition_id and x.origin='copied' where c.period_start is not null group by c.period_start),
days as (
 select d->>'day' as day,coalesce(cd.n,0)=(d->>'recognitions')::integer and coalesce(cd.counts,array[0,0,0,0,0,0,0,0,0])=array(select v::integer from jsonb_array_elements_text(d->'counts') v) as same
 from src,jsonb_array_elements(j->'daily') d left join copied_days cd on cd.day=(d->>'day')::date)
select json_build_object(
 'old',json_build_object('recognitions',(select jsonb_array_length(j->'recognitions') from src),
   'expressions',(select count(*) from old_r,jsonb_array_elements(r->'expressionIds')),'hearts',(select jsonb_array_length(j->'hearts') from src),
   'history',(select jsonb_array_length(j->'history') from src),'archive',(select jsonb_array_length(j->'archive') from src),'days',(select jsonb_array_length(j->'daily') from src)),
 'lvz',json_build_object('recognitions',(select count(*) from app_private.ml_recognitions where origin='copied'),
   'expressions',(select count(*) from app_private.ml_recognition_expressions e join app_private.ml_recognitions x on x.id=e.recognition_id and x.origin='copied'),
   'hearts',(select count(*) from app_private.ml_hearts where source='legacy'),'history',(select count(*) from app_private.ml_review_history where legacy_actor_ref is not null),
   'archive',(select count(*) from app_private.ml_archive),'days',(select count(*) from copied_days)),
 'checked',(select count(*) from rec),
 'missing',(select coalesce(json_agg(id),'[]') from rec where not present),
 'differentFields',(select coalesce(json_agg(id),'[]') from rec where present and not fields),
 'differentExpressions',(select coalesce(json_agg(id),'[]') from rec where present and not expressions),
 'differentCounting',(select coalesce(json_agg(id),'[]') from rec where present and not counting),
 'differentHearts',(select coalesce(json_agg(id),'[]') from rec where present and not hearts),
 'differentDays',(select coalesce(json_agg(day),'[]') from days where not same)
)::text as report`;
}

/** True when the report shows every record, day and count matching. */
export function reportMatches(report){
 const o=report.old,l=report.lvz;
 return ['recognitions','expressions','hearts','history','archive'].every(k=>o[k]===l[k])&&report.checked===o.recognitions
  &&['missing','differentFields','differentExpressions','differentCounting','differentHearts','differentDays'].every(k=>report[k].length===0);
}

/**
 * Catch-up on switch day (one app plan ml-p10): after the first copy, brings lvz.app's copied records in line with a
 * newer export of the old site, in one transaction. New old recognitions are added, changed ones updated (fields,
 * expressions, counting record through the same day-total rule the app uses), ones deleted on the old site removed,
 * legacy hearts made equal, and new history and archive rows added. Records sent on lvz.app are never touched; an
 * id that belongs to one stops the run. Afterwards compareSql on the same file must match.
 */
export function syncSql(exportText,{dryRun=false}={}){
 const data=JSON.parse(exportText);
 if(data?.format!=='mothers-love-copy-v1')throw Error('Not a Mother\'s Love copy file.');
 return `begin;
create temporary table ml_copy_src(j jsonb) on commit drop;
insert into ml_copy_src values (${quoted(exportText)}::jsonb);
do $sync$
declare j jsonb;r jsonb;t app_private.ml_recognitions;c app_private.ml_contributions;v integer[];pday date;rid uuid;
begin
 select x.j into j from ml_copy_src x;
 if not exists(select 1 from app_private.ml_recognitions where origin='copied') and not exists(select 1 from app_private.ml_archive) then
  raise exception 'ML_COPY_NOT_DONE';end if;
 if exists(select 1 from jsonb_array_elements(j->'recognitions') s join app_private.ml_recognitions x on x.id=(s->>'id')::uuid where x.origin<>'copied') then
  raise exception 'ML_COPY_ID_CLASH';end if;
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
   where id=rid and (submitted_name,recipient,message,status,reason_category,created_at,first_published_at,version,featured)
    is distinct from (r->>'submittedName',r->>'recipient',r->>'message',r->>'status',nullif(r->>'reason',''),(r->>'createdAt')::timestamptz,
     (r->>'firstPublishedAt')::timestamptz,(r->>'version')::integer,(r->>'featured')::boolean);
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
  where not exists(select 1 from app_private.ml_hearts h where h.recognition_id=(s->>'recognitionId')::uuid and h.source='legacy' and h.heart_key=s->>'key');
 insert into app_private.ml_review_history(legacy_actor_ref,legacy_actor_role,action,target_id,reason_category,outcome,version,created_at)
  select h->>'actor',h->>'role',a,(h->>'targetId')::uuid,nullif(h->>'reason',''),coalesce(h->>'outcome','success'),(h->>'version')::integer,(h->>'at')::timestamptz
  from jsonb_array_elements(j->'history') h,
   lateral (select coalesce(left(nullif(btrim(regexp_replace(lower(coalesce(h->>'action','')),'[^a-z_]+','_','g'),'_'),''),40),'earlier_action') a) n
  where not exists(select 1 from app_private.ml_review_history x where x.legacy_actor_ref is not distinct from h->>'actor' and x.action=a
   and x.created_at=(h->>'at')::timestamptz and x.target_id is not distinct from (h->>'targetId')::uuid);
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
 const data=JSON.parse(text);
 if(data?.format!=='mothers-love-copy-back-v1')throw Error('Not a Mother\'s Love copy-back file.');
 return `begin;
create temporary table ml_back_src(j jsonb) on commit drop;
insert into ml_back_src values (${quoted(text)}::jsonb);
do $back$
declare j jsonb;r jsonb;o mothers_love.recognitions;c mothers_love.contribution_state;v integer[];pday date;rid uuid;d integer[];
begin
 select x.j into j from ml_back_src x;
 for r in select * from jsonb_array_elements(j->'recognitions') loop
  rid:=(r->>'id')::uuid;
  v:=case when jsonb_typeof(r->'contribution')='object' then array(select x::integer from jsonb_array_elements_text(r->'contribution'->'vector') x) else array[0,0,0,0,0,0,0,0,0,0] end;
  pday:=(r->'contribution'->>'periodStart')::date;
  select * into o from mothers_love.recognitions where id=rid;
  if found and o.version>=(r->>'version')::integer then continue;end if;
  if not found then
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
  insert into mothers_love.contribution_state(recognition_id,period_start,contribution) values(rid,pday,v);
  if pday is not null then perform mothers_love.ml_apply_delta(pday,v,v[1]);end if;
 end loop;
 insert into mothers_love.recognition_reactions(recognition_id,visitor_hash,created_at)
  select (h->>'recognitionId')::uuid,h->>'key',(h->>'at')::timestamptz from jsonb_array_elements(j->'hearts') h
  where exists(select 1 from mothers_love.recognitions x where x.id=(h->>'recognitionId')::uuid)
  on conflict do nothing;
end $back$;
${dryRun?'rollback;':'commit;'}`;
}

/** Read on the old site after a copy-back: which lvz.app records are there at the same version, ids only. */
export function compareBackSql(text){
 return `with src as (select ${quoted(text)}::jsonb j),
b as (select r from src,jsonb_array_elements(j->'recognitions') r)
select json_build_object(
 'checked',(select count(*) from b),
 'missing',(select coalesce(json_agg(r->>'id'),'[]') from b where not exists(select 1 from mothers_love.recognitions o where o.id=(r->>'id')::uuid)),
 'olderVersion',(select coalesce(json_agg(r->>'id'),'[]') from b join mothers_love.recognitions o on o.id=(r->>'id')::uuid where o.version<(r->>'version')::integer),
 'hearts',(select jsonb_array_length(j->'hearts') from src),
 'heartsMissing',(select count(*) from src,jsonb_array_elements(j->'hearts') h where not exists(select 1 from mothers_love.recognition_reactions x
   where x.recognition_id=(h->>'recognitionId')::uuid and x.visitor_hash=h->>'key'))
)::text as report`;
}
