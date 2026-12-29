-- Only project coordinators can mark private text snapshots as published production guides.
begin;
create or replace function app_private.media_team_guard_production_guide() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 actor uuid := app_private.current_member_id();
begin
 if (TG_OP='UPDATE' and old.metadata->>'guideFormat'='lvz.production-guide/1') or new.metadata->>'guideFormat'='lvz.production-guide/1' then
   if app_private.media_team_role(actor) is distinct from 'manager' or not app_private.media_team_can_read(actor,new.event_id) then
     raise exception 'Not authorized to publish guide.' using errcode='42501';
   end if;
   if TG_OP='UPDATE' then
     raise exception 'Published guide snapshots are immutable; publish a new revision.' using errcode='22023';
   end if;
   if new.source <> 'upload' or new.mime_type <> 'text/plain' or new.category <> 'planning' or new.media_kind <> 'document'
      or new.file_size is null or new.file_size < 1 or new.file_size > 5242880
      or coalesce(new.metadata->>'guideDigest','') !~ '^[a-f0-9]{64}
      or coalesce(new.metadata->>'guideSource','') !~ '^https://drive\.google\.com/file/d/[A-Za-z0-9_-]{10,}/(?:view|preview)?$'
      or char_length(coalesce(new.metadata->>'guideRevision','')) not between 1 and 100 then
     raise exception 'Invalid guide publication.' using errcode='22023';
   end if;
 end if;
 return new;
end $$;
revoke all on function app_private.media_team_guard_production_guide() from public,anon,authenticated;
create trigger media_team_production_guide_guard before insert or update on app_private.media_team_assets
for each row execute function app_private.media_team_guard_production_guide();
create unique index media_team_guide_digest_unique on app_private.media_team_assets(event_id,(metadata->>'guideDigest'))
where metadata->>'guideFormat'='lvz.production-guide/1';
create or replace function public.media_team_guide_publish_ready(p_event uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(app_private.media_team_role(app_private.current_member_id())='manager' and app_private.media_team_can_read(app_private.current_member_id(),p_event),false)
$$;
revoke all on function public.media_team_guide_publish_ready(uuid) from public,anon;
grant execute on function public.media_team_guide_publish_ready(uuid) to authenticated;
commit;

      or coalesce(new.metadata->>'guideSnapshotDigest','') !~ '^[a-f0-9]{64}
      or coalesce(new.metadata->>'guideSource','') !~ '^https://drive\.google\.com/file/d/[A-Za-z0-9_-]{10,}/(?:view|preview)?$'
      or char_length(coalesce(new.metadata->>'guideRevision','')) not between 1 and 100 then
     raise exception 'Invalid guide publication.' using errcode='22023';
   end if;
 end if;
 return new;
end $$;
revoke all on function app_private.media_team_guard_production_guide() from public,anon,authenticated;
create trigger media_team_production_guide_guard before insert or update on app_private.media_team_assets
for each row execute function app_private.media_team_guard_production_guide();
create unique index media_team_guide_digest_unique on app_private.media_team_assets(event_id,(metadata->>'guideDigest'))
where metadata->>'guideFormat'='lvz.production-guide/1';
create or replace function public.media_team_guide_publish_ready(p_event uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(app_private.media_team_role(app_private.current_member_id())='manager' and app_private.media_team_can_read(app_private.current_member_id(),p_event),false)
$$;
revoke all on function public.media_team_guide_publish_ready(uuid) from public,anon;
grant execute on function public.media_team_guide_publish_ready(uuid) to authenticated;
commit;

      or coalesce(new.metadata->>'guideSource','') !~ '^https://drive\.google\.com/file/d/[A-Za-z0-9_-]{10,}/(?:view|preview)?$'
      or char_length(coalesce(new.metadata->>'guideRevision','')) not between 1 and 100 then
     raise exception 'Invalid guide publication.' using errcode='22023';
   end if;
 end if;
 return new;
end $$;
revoke all on function app_private.media_team_guard_production_guide() from public,anon,authenticated;
create trigger media_team_production_guide_guard before insert or update on app_private.media_team_assets
for each row execute function app_private.media_team_guard_production_guide();
create unique index media_team_guide_digest_unique on app_private.media_team_assets(event_id,(metadata->>'guideDigest'))
where metadata->>'guideFormat'='lvz.production-guide/1';
create or replace function public.media_team_guide_publish_ready(p_event uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(app_private.media_team_role(app_private.current_member_id())='manager' and app_private.media_team_can_read(app_private.current_member_id(),p_event),false)
$$;
revoke all on function public.media_team_guide_publish_ready(uuid) from public,anon;
grant execute on function public.media_team_guide_publish_ready(uuid) to authenticated;
commit;
