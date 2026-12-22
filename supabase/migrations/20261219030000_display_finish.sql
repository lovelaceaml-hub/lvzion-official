-- Church Display: finish the TV for the one app plan (build item B2, 2026-12-19).
-- 1. Two new slide kinds: 'notices' (announcements marked for the TV in the Announcements app, an-p07 / cd-d03 a)
--    and 'serving' (today's services and the departments serving, never names: cd-d01 a). Durations 8 to 120 and
--    8 to 60 seconds.
-- 2. An optional 'serviceDuration' on the Mother's Love slide only (ml-s05): its length from one hour before a
--    service until one hour after it, in the same 20 to 900 second range.
-- 3. public.display_tv_services_today(): today's scheduled services (and any within an hour of today) from the shared church services list with the
--    departments that have someone on duty in a published Worship Duty service. Times, names of services and
--    departments only; no member, no duty, no id. service_role only (the TV route reads it on the server).
-- Depends on 20261218190000_worship_catalog_services (church_services, worship_departments.label) and is
-- additive. Existing playlists stay valid.
-- Rollback: re-run valid_items from 20261115150000_display_rotation.sql (only while no stored playlist uses the
-- new kinds or serviceDuration) and drop function public.display_tv_services_today().
BEGIN;

CREATE OR REPLACE FUNCTION display_private.valid_items(p_items jsonb) RETURNS boolean
 LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE item jsonb; row_value jsonb; id_value text; known text[] := '{}'; key text;
 kind text; text_kind boolean; min_seconds numeric; max_seconds numeric;
BEGIN
 IF jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)>32 THEN RETURN false; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
  IF jsonb_typeof(item)<>'object' THEN RETURN false; END IF;
  FOR key IN SELECT jsonb_object_keys(item) LOOP
   IF key NOT IN ('id','kind','style','title','body','date','time','location','rows','duration','startsAt','endsAt','media','fit','rotate','serviceDuration') THEN RETURN false; END IF;
  END LOOP;
  id_value:=item->>'id';
  IF id_value IS NULL OR id_value !~ '^[a-z0-9][a-z0-9-]{2,49}$' OR id_value=ANY(known) THEN RETURN false; END IF;
  known:=array_append(known,id_value);
  kind:=item->>'kind';
  IF kind IS NULL OR kind NOT IN ('announcement','schedule','event','campaign','image','video','rooms','mothers-love','notices','serving')
    OR (item->>'style') NOT IN ('editorial','schedule','event','campaign') THEN RETURN false; END IF;
  text_kind:=kind IN ('announcement','schedule','event','campaign');
  IF jsonb_typeof(item->'title') IS DISTINCT FROM 'string' OR length(btrim(item->>'title')) NOT BETWEEN 1 AND 74
     OR (item->>'title') ~ '[[:cntrl:]]' THEN RETURN false; END IF;
  -- Text slides need a message; picture, video and rooms slides may carry an optional caption.
  IF text_kind OR item ? 'body' THEN
   IF jsonb_typeof(item->'body') IS DISTINCT FROM 'string' OR length(btrim(item->>'body')) NOT BETWEEN 1 AND 160
      OR (item->>'body') ~ '[[:cntrl:]]' THEN RETURN false; END IF;
  END IF;
  min_seconds:=CASE kind WHEN 'image' THEN 5 WHEN 'video' THEN 5 WHEN 'mothers-love' THEN 20 ELSE 8 END;
  max_seconds:=CASE kind WHEN 'image' THEN 300 WHEN 'video' THEN 900 WHEN 'rooms' THEN 120 WHEN 'mothers-love' THEN 900 WHEN 'notices' THEN 120 ELSE 60 END;
  IF jsonb_typeof(item->'duration') IS DISTINCT FROM 'number' THEN RETURN false; END IF;
  IF (item->>'duration')::numeric NOT BETWEEN min_seconds AND max_seconds
     OR (item->>'duration')::numeric<>trunc((item->>'duration')::numeric) THEN RETURN false; END IF;
  IF kind IN ('image','video') THEN
   IF jsonb_typeof(item->'media') IS DISTINCT FROM 'string' OR (item->>'media') !~ '^[a-f0-9]{32}\.(jpg|png|webp|mp4|webm)$'
      OR (kind='video')<>((item->>'media') ~ '\.(mp4|webm)$') THEN RETURN false; END IF;
   IF item ? 'fit' AND (item->>'fit') NOT IN ('cover','contain') THEN RETURN false; END IF;
  ELSIF item ? 'media' OR item ? 'fit' THEN RETURN false;
  END IF;
  IF NOT text_kind AND (item ? 'date' OR item ? 'time' OR item ? 'location' OR item ? 'rows') THEN RETURN false; END IF;
  FOR key IN SELECT unnest(array['date','time','location']) LOOP
   IF item ? key AND (jsonb_typeof(item->key)<>'string' OR length(btrim(item->>key)) NOT BETWEEN 1 AND 72) THEN RETURN false; END IF;
  END LOOP;
  IF kind='event' AND (NOT item?'date' OR NOT item?'time' OR NOT item?'location') THEN RETURN false; END IF;
  IF kind='schedule' AND (NOT item?'date' OR NOT item?'rows') THEN RETURN false; END IF;
  IF item ? 'rows' THEN
   IF jsonb_typeof(item->'rows')<>'array' OR jsonb_array_length(item->'rows')>3 THEN RETURN false; END IF;
   FOR row_value IN SELECT value FROM jsonb_array_elements(item->'rows') LOOP
    IF jsonb_typeof(row_value)<>'object' OR (SELECT count(*) FROM jsonb_object_keys(row_value))<>2
       OR NOT row_value?'time' OR NOT row_value?'label'
       OR jsonb_typeof(row_value->'time')<>'string'
       OR jsonb_typeof(row_value->'label')<>'string'
       OR length(btrim(row_value->>'time')) NOT BETWEEN 1 AND 28
       OR length(btrim(row_value->>'label')) NOT BETWEEN 1 AND 80 THEN RETURN false; END IF;
   END LOOP;
  END IF;
  -- 'serviceDuration': the Mother's Love slide's length around services, in the same range as its duration.
  IF item ? 'serviceDuration' THEN
   IF kind<>'mothers-love' OR jsonb_typeof(item->'serviceDuration') IS DISTINCT FROM 'number'
      OR (item->>'serviceDuration')::numeric NOT BETWEEN min_seconds AND max_seconds
      OR (item->>'serviceDuration')::numeric<>trunc((item->>'serviceDuration')::numeric) THEN RETURN false; END IF;
  END IF;
  -- 'rotate': true marks a slide that takes turns with the rotating slides next to it.
  IF item ? 'rotate' AND item->'rotate' IS DISTINCT FROM 'true'::jsonb THEN RETURN false; END IF;
  IF (item ? 'startsAt')<>(item ? 'endsAt') THEN RETURN false; END IF;
  IF item ? 'startsAt' THEN
   IF jsonb_typeof(item->'startsAt')<>'string' OR jsonb_typeof(item->'endsAt')<>'string'
     OR length(item->>'startsAt')>40 OR length(item->>'endsAt')>40
     OR (item->>'startsAt')::timestamptz >= (item->>'endsAt')::timestamptz THEN RETURN false; END IF;
  END IF;
 END LOOP;
 RETURN true;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;

CREATE FUNCTION public.display_tv_services_today() RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH today AS (SELECT (now() AT TIME ZONE 'America/Los_Angeles')::date d),
 todays AS (
  -- Today's services, plus any whose hour before or after reaches into today (a service ending near midnight),
  -- so the Mother's Love service length holds across midnight. The serving board shows only today's.
  SELECT c.* FROM today JOIN app_private.church_services c
   ON c.status='scheduled'
   AND c.starts_at < ((today.d+1)::timestamp AT TIME ZONE 'America/Los_Angeles')+interval '1 hour'
   AND c.ends_at > (today.d::timestamp AT TIME ZONE 'America/Los_Angeles')-interval '1 hour'
  ORDER BY c.starts_at,c.place LIMIT 12
 )
 SELECT jsonb_build_object('date',(SELECT d::text FROM today),'services',coalesce((SELECT jsonb_agg(jsonb_build_object(
  'startsAt',to_char(t.starts_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'endsAt',to_char(t.ends_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'name',left(btrim(t.kind),80),'label',t.label,'place',left(btrim(t.place),80),
  'departments',coalesce((SELECT jsonb_agg(x.label ORDER BY x.sort_order) FROM (
    SELECT DISTINCT left(btrim(wd.label),60) label,wd.sort_order
    FROM app_private.worship_services w
    JOIN app_private.worship_assignments a ON a.service_id=w.id AND a.member_id IS NOT NULL
    JOIN app_private.worship_duties d ON d.id=a.duty_id
    JOIN app_private.worship_departments wd ON wd.department_key=d.department_key
    WHERE w.church_service_id=t.id AND w.status='published' LIMIT 12) x),'[]'::jsonb)
 ) ORDER BY t.starts_at,t.place) FROM todays t),'[]'::jsonb))
$$;
REVOKE ALL ON FUNCTION public.display_tv_services_today() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.display_tv_services_today() TO service_role;

COMMIT;
