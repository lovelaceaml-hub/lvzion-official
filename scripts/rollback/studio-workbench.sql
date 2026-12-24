-- Undo for 20261225050000_studio_workbench.sql. Read-only copy first: select * from app_private.studio_items;
-- This removes the owner's saved Studio drafts, versions and requests, so it needs his own yes once he has used it.
-- Release the app version without the workbench instead whenever that is enough: the table and functions are unused by every other page.
begin;
drop function public.studio_workbench();
drop function public.studio_workbench_save(uuid,text,text,jsonb);
drop function public.studio_workbench_archive(uuid,boolean);
drop function app_private.studio_require_owner();
drop table app_private.studio_items;
commit;
