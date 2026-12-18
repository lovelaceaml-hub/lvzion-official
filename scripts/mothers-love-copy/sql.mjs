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
