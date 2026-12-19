-- Serialize overlapping reviewer retries before reading the request receipt.
begin;

create or replace function app_private.ml_command(p jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();op text:=p->>'op';req uuid;result jsonb;r app_private.ml_recognitions;ev integer;
 reason text:=nullif(p->>'reason','');ids smallint[];f jsonb;nm text;rc text;ms text;s app_private.ml_settings;day date;
begin
 if not app_private.ml_reviewer(a) then raise exception 'ML_DENIED' using errcode='42501';end if;
 begin req:=(p->>'requestId')::uuid;exception when others then raise exception 'ML_INVALID' using errcode='22023';end;
 if req is null then raise exception 'ML_INVALID' using errcode='22023';end if;
 -- A second transaction with the same actor and request ID must wait before reading the receipt.
 perform pg_advisory_xact_lock(hashtextextended('ml-command:'||a::text||':'||req::text,0));
 select x.result into result from app_private.ml_receipts x where x.actor_id=a and x.request_id=req;
 if found then return result;end if;
 if reason is not null and reason not in ('privacy','recipient_request','spam','duplicate','test','safety','correction','other') then raise exception 'ML_INVALID' using errcode='22023';end if;
 begin ev:=(p->>'expectedVersion')::integer;exception when others then raise exception 'ML_INVALID' using errcode='22023';end;
 if ev is null or ev<1 then raise exception 'ML_INVALID' using errcode='22023';end if;

 if op='settings' then
  select * into s from app_private.ml_settings where singleton for update;
  if s.version<>ev then raise exception 'ML_STALE' using errcode='P0001';end if;
  if p ? 'collectionOpen' and not app_private.ml_settings_manager(a) then raise exception 'ML_DENIED' using errcode='42501';end if;
  if (p ? 'collectionOpen' and jsonb_typeof(p->'collectionOpen')<>'boolean') or (p ? 'mode' and coalesce(p->>'mode','') not in ('normal','quiet','neutral')) then raise exception 'ML_INVALID' using errcode='22023';end if;
  update app_private.ml_settings set mode=coalesce(p->>'mode',mode),collection_open=coalesce((p->>'collectionOpen')::boolean,collection_open),
   version=version+1,updated_at=clock_timestamp(),updated_by=a where singleton;
  insert into app_private.ml_review_history(actor_member_id,action,version) values(a,'settings',ev+1);
  result:=jsonb_build_object('ok',true,'settings',app_private.ml_settings_json());
  insert into app_private.ml_receipts(actor_id,request_id,result) values(a,req,result);
  return result;
 end if;

 begin select * into r from app_private.ml_recognitions where id=(p->>'id')::uuid for update;exception when others then raise exception 'ML_INVALID' using errcode='22023';end;
 if not found then raise exception 'ML_NOT_FOUND' using errcode='P0002';end if;
 if r.version<>ev then raise exception 'ML_STALE' using errcode='P0001';end if;
 if op in ('hide','restore','invalidate','edit','delete') and reason is null then raise exception 'ML_REASON' using errcode='22023';end if;
 day:=coalesce((select period_start from app_private.ml_contributions where recognition_id=r.id),app_private.ml_day(coalesce(r.first_published_at,clock_timestamp())));

 if op='publish' then
  if r.status='published' then raise exception 'ML_STATE' using errcode='P0001';end if;
  if r.status<>'held' then raise exception 'ML_STATE' using errcode='P0001';end if;
  update app_private.ml_recognitions set status='published',first_published_at=clock_timestamp(),reason_category=null,version=version+1,updated_at=clock_timestamp() where id=r.id;
  delete from app_private.ml_contributions where recognition_id=r.id;
  perform app_private.ml_set_contribution(r.id,app_private.ml_today(),app_private.ml_vector(app_private.ml_ids(r.id)));
 elsif op='hide' then
  if r.status not in ('published','held') then raise exception 'ML_STATE' using errcode='P0001';end if;
  update app_private.ml_recognitions set status='hidden',reason_category=reason,version=version+1,updated_at=clock_timestamp() where id=r.id;
 elsif op='invalidate' then
  if r.status='invalid' then raise exception 'ML_STATE' using errcode='P0001';end if;
  perform app_private.ml_set_contribution(r.id,day,app_private.ml_zero());
  update app_private.ml_recognitions set status='invalid',reason_category=reason,featured=false,version=version+1,updated_at=clock_timestamp() where id=r.id;
 elsif op='restore' then
  if r.status not in ('hidden','invalid') then raise exception 'ML_STATE' using errcode='P0001';end if;
  if r.first_published_at is null then
   update app_private.ml_recognitions set status='held',reason_category=null,version=version+1,updated_at=clock_timestamp() where id=r.id;
  else
   perform app_private.ml_set_contribution(r.id,day,app_private.ml_vector(app_private.ml_ids(r.id)));
   update app_private.ml_recognitions set status='published',reason_category=null,version=version+1,updated_at=clock_timestamp() where id=r.id;
  end if;
 elsif op in ('feature','unfeature') then
  if r.status<>'published' then raise exception 'ML_STATE' using errcode='P0001';end if;
  update app_private.ml_recognitions set featured=(op='feature'),version=version+1,updated_at=clock_timestamp() where id=r.id;
 elsif op='edit' then
  f:=p->'fields';
  if jsonb_typeof(f)<>'object' then raise exception 'ML_INVALID' using errcode='22023';end if;
  nm:=btrim(coalesce(f->>'submittedName',r.submitted_name));rc:=btrim(coalesce(f->>'recipient',r.recipient));ms:=btrim(coalesce(f->>'message',r.message));
  if f ? 'expressionIds' then
   if jsonb_typeof(f->'expressionIds')<>'array' then raise exception 'ML_INVALID' using errcode='22023';end if;
   begin select array_agg(distinct x::smallint order by x::smallint) into ids from jsonb_array_elements_text(f->'expressionIds') x;
   exception when others then raise exception 'ML_INVALID' using errcode='22023';end;
  else ids:=app_private.ml_ids(r.id);end if;
  if ids is null or cardinality(ids) not between 1 and 9 or exists(select 1 from unnest(ids) i where i not between 1 and 9)
   or length(nm) not between 1 and 400 or length(rc) not between 1 and 400 or length(ms) not between 1 and 4000 then raise exception 'ML_INVALID' using errcode='22023';end if;
  -- An edit may not put bad language into something people can see.
  if r.status='published' and app_private.public_text_needs_hold(concat_ws(E'\n',nm,rc,ms)) then raise exception 'ML_HOLD' using errcode='P0001';end if;
  update app_private.ml_recognitions set submitted_name=nm,recipient=rc,message=ms,reason_category=reason,version=version+1,updated_at=clock_timestamp() where id=r.id;
  delete from app_private.ml_recognition_expressions where recognition_id=r.id;
  insert into app_private.ml_recognition_expressions select r.id,i from unnest(ids) i;
  -- Edits count on the first day: only a recognition that counts now has its counts changed.
  if exists(select 1 from app_private.ml_contributions where recognition_id=r.id and contribution[1]<>0) then
   perform app_private.ml_set_contribution(r.id,day,app_private.ml_vector(ids));
  end if;
 elsif op='delete' then
  if not app_private.is_owner(a) then raise exception 'ML_OWNER' using errcode='42501';end if;
  perform app_private.ml_set_contribution(r.id,day,app_private.ml_zero());
  update app_private.ml_review_history set target_id=null where target_id=r.id;
  -- Earlier command receipts held a copy of the recognition; a permanent delete removes that copy too.
  update app_private.ml_receipts x set result=jsonb_build_object('ok',true,'id',r.id,'deleted',true) where x.result->'recognition'->>'id'=r.id::text;
  delete from app_private.ml_recognitions where id=r.id;
  insert into app_private.ml_review_history(actor_member_id,action,reason_category,version) values(a,'delete',reason,r.version);
  result:=jsonb_build_object('ok',true,'id',r.id,'deleted',true);
  insert into app_private.ml_receipts(actor_id,request_id,result) values(a,req,result);
  return result;
 else
  raise exception 'ML_INVALID' using errcode='22023';
 end if;
 select * into r from app_private.ml_recognitions where id=r.id;
 insert into app_private.ml_review_history(actor_member_id,action,target_id,reason_category,version) values(a,op,r.id,reason,r.version);
 result:=jsonb_build_object('ok',true,'recognition',app_private.ml_admin_item(r));
 insert into app_private.ml_receipts(actor_id,request_id,result) values(a,req,result);
 return result;
end $$;

commit;
