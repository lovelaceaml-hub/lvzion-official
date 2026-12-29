-- Preserve all published private snapshots; remove the release's publication controls only.
begin;
drop function if exists public.media_team_guide_publish_ready(uuid);
drop trigger if exists media_team_production_guide_guard on app_private.media_team_assets;
drop function if exists app_private.media_team_guard_production_guide();
drop index if exists app_private.media_team_guide_digest_unique;
commit;
