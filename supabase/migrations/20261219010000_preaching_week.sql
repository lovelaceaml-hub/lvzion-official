-- Preaching slice 3: publish a whole week in one step (one app plan, Preaching tab). Notes: docs/preaching/README.md.
-- Suggest teams and Cast lots run on the leader's screen (lib/preaching/suggest.ts) and only fill an ordinary plan
-- for members the leader leads, which starts as a proposal; nothing new is stored for them.
-- week.publish takes the proposals the leader chose, each with the version they saw, and publishes all or none:
-- every item goes through the same checks as session.publish, and any failure undoes the whole step.
-- Data: starts empty. Hosted: apply only when the coordinator releases it, after 20261219000000_preaching_places.
-- Rollback: delete the week.publish action row and drop preach_act_week_publish.

create function app_private.preach_act_week_publish(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare item jsonb;ids uuid[]:='{}';first uuid;n integer:=0;begin
 perform app_private.preach_keys(p,array['sessions']);
 if jsonb_typeof(p->'sessions')<>'array' or jsonb_array_length(p->'sessions') not between 1 and 40 then raise exception 'PR_INVALID' using errcode='22023';end if;
 for item in select x from jsonb_array_elements(p->'sessions') x loop
  if jsonb_typeof(item)<>'object' then raise exception 'PR_INVALID' using errcode='22023';end if;
  if app_private.preach_uuid(item->'id')=any(ids) then raise exception 'PR_INVALID' using errcode='22023';end if;
  ids:=ids||app_private.preach_uuid(item->'id');
  -- Authority for every item first; the publish checks (phase, time, place, placement, version) follow.
  perform app_private.preach_act_session_publish(a,item,true);
 end loop;
 if p_check then return null;end if;
 for item in select x from jsonb_array_elements(p->'sessions') x loop
  perform app_private.preach_act_session_publish(a,item,false);
  n:=n+1;
 end loop;
 first:=ids[1];
 -- The receipt names the first session; the version is how many were published.
 return jsonb_build_object('id',first,'version',n);
end $$;

revoke all on function app_private.preach_act_week_publish(uuid,jsonb,boolean) from public,anon,authenticated,service_role;
insert into app_private.preach_actions values('week.publish','preach_act_week_publish');
