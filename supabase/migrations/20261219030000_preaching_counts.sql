-- Preaching slice 5a: people preached to, in the 20 categories of the old Preaching Companion, saved with the shared
-- result version (a correction keeps every earlier version). Notes: docs/preaching/README.md.
-- Categories: men and women by decade (20s to 70s), young adults (office worker or university student, man or woman)
-- and students (high or middle school, boy or girl). Each count is 0 to 99; categories left out count as 0 and are
-- not stored, and a result carries at most 999 people in all (what Our Group keeps). A Not held result carries no counts.
-- Slice 5b (plan choices s02 yes and pr-d09 a): every saved result, first or corrected, fills that day's Our Group
-- numbers through app_private.gg_fill_from_preaching (20261219020000_group_merge). Each partner who confirmed the
-- current plan and did not answer Cannot go on the day gets 1 time, the session's minutes and the people preached to
-- (each partner was there for all of them). A Not held result removes the session's entries. Our Group shows them
-- as From Preaching and locks them.
-- Data: starts empty. Hosted: apply only when the coordinator releases it, after 20261219021000_preaching_day and
-- 20261219020000_group_merge.
-- Rollback: re-create preach_act_report_save from 20261218220000_preaching_module and drop preach_group_fill,
-- preach_counts and preach_count_keys (stored counts stay in preach_reports.counts; entries already in Our Group
-- stay until removed there by an owner).
begin;

create function app_private.preach_count_keys() returns text[] language sql immutable set search_path='' as $$
 select array['men_20s','men_30s','men_40s','men_50s','men_60s','men_70s','women_20s','women_30s','women_40s','women_50s','women_60s','women_70s',
  'office_worker_m','office_worker_f','university_student_m','university_student_f','high_school_m','high_school_f','middle_school_m','middle_school_f'] $$;

-- Checks a counts object and keeps only the categories above zero; null when there is nothing to keep.
create function app_private.preach_counts(p jsonb,p_outcome text) returns jsonb language plpgsql set search_path='' as $$
declare out jsonb:='{}'::jsonb;k text;n integer;begin
 if p is null or p='null'::jsonb then return null;end if;
 if jsonb_typeof(p)<>'object' then raise exception 'PR_INVALID' using errcode='22023';end if;
 for k in select jsonb_object_keys(p) loop
  if not(k=any(app_private.preach_count_keys())) then raise exception 'PR_INVALID' using errcode='22023';end if;
  n:=app_private.preach_natural(p->k);
  if n>99 then raise exception 'PR_INVALID' using errcode='22023';end if;
  if n>0 then out:=out||jsonb_build_object(k,n);end if;
 end loop;
 if out='{}'::jsonb then return null;end if;
 -- Our Group keeps up to 999 people a day per member, so a result carries at most 999 in all.
 if (select sum(value::int) from jsonb_each_text(out))>999 then raise exception 'PR_INVALID' using errcode='22023';end if;
 if p_outcome<>'completed' then raise exception 'PR_INVALID' using errcode='22023';end if;
 return out;
end $$;

-- Who counts for a session's result: the partners who confirmed the current version and did not say Cannot go.
create function app_private.preach_group_fill(p_session uuid) returns integer language plpgsql set search_path='' as $$
declare s app_private.preach_sessions;r app_private.preach_reports;people integer:=0;mins integer;c jsonb:='{}'::jsonb;m uuid;begin
 select * into s from app_private.preach_sessions where id=p_session;
 select * into r from app_private.preach_reports where session_id=s.id and version=s.report_version;
 if found and r.outcome='completed' then
  select coalesce(sum(value::int),0) into people from jsonb_each_text(coalesce(r.counts,'{}'::jsonb));
  mins:=least(1440,greatest(0,ceil(extract(epoch from s.ends_at-s.starts_at)/60)::int));
  for m in select x.id from unnest(app_private.preach_current(s.id)) x(id)
   where exists(select 1 from app_private.preach_responses q where q.session_id=s.id and q.session_version=s.version and q.member_id=x.id and q.response='accepted')
    and not exists(select 1 from app_private.preach_day_checks d where d.session_id=s.id and d.session_version=s.version and d.member_id=x.id and d.answer='cannot')
  loop
   c:=c||jsonb_build_object(m::text,jsonb_build_object('times',1,'minutes',mins,'people',people));
  end loop;
 end if;
 return app_private.gg_fill_from_preaching(s.id,(s.starts_at at time zone 'America/Los_Angeles')::date,c);
end $$;

create or replace function app_private.preach_act_report_save(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare s app_private.preach_sessions;v integer;cnt jsonb;begin
 perform app_private.preach_keys(p,array['id','expected','expectedReport','outcome','note'],array['reason','counts']);
 s:=app_private.preach_session(p,not p_check);
 if not app_private.preach_in_session(a,s.id) then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_check then return null;end if;
 perform app_private.preach_expect(s,p);
 if s.phase<>'published' or s.ends_at>clock_timestamp() then raise exception 'PR_CLOSED' using errcode='55000';end if;
 if not exists(select 1 from app_private.preach_responses r where r.session_id=s.id and r.session_version=s.version and r.member_id=a and r.response='accepted') then
  raise exception 'PR_DENIED' using errcode='42501';end if;
 if s.report_version<>app_private.preach_natural(p->'expectedReport') then raise exception 'PR_STALE_REPORT' using errcode='40001';end if;
 if jsonb_typeof(p->'outcome')<>'string' or p->>'outcome' not in ('completed','not-held') then raise exception 'PR_INVALID' using errcode='22023';end if;
 cnt:=app_private.preach_counts(p->'counts',p->>'outcome');
 v:=s.report_version+1;
 insert into app_private.preach_reports(session_id,version,session_version,author_id,outcome,note,counts,correction_reason)
  values(s.id,v,s.version,a,p->>'outcome',app_private.preach_words(p->'note',1200,false),cnt,
   case when v=1 then (case when p ? 'reason' then app_private.preach_words(p->'reason',600,false) else '' end) else app_private.preach_words(p->'reason',600,true) end);
 update app_private.preach_sessions set report_version=v,updated_at=clock_timestamp() where id=s.id;
 perform app_private.preach_group_fill(s.id);
 return jsonb_build_object('id',s.id,'version',v);
end $$;

revoke all on function app_private.preach_group_fill(uuid),app_private.preach_count_keys(),app_private.preach_counts(jsonb,text),app_private.preach_act_report_save(uuid,jsonb,boolean)
 from public,anon,authenticated,service_role;

commit;
