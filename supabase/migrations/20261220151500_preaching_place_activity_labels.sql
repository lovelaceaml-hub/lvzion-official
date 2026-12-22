-- Refresh the generated My Week location after a Preaching place is renamed.
-- Rollback: drop the trigger and its function, then restore preach_sync_activities
-- from 20261218220000. Keep labels already refreshed to match the catalog.
begin;

create or replace function app_private.preach_sync_activities(p_session uuid) returns void language plpgsql set search_path='' as $$
declare s app_private.preach_sessions;pl app_private.preach_places;m uuid;names text;begin
 select * into s from app_private.preach_sessions where id=p_session;
 -- Serialize activity label writes with catalog renames, before touching activity rows.
 select * into pl from app_private.preach_places where id=s.place_id for share;
 update app_private.module_activities set status='cancelled'
  where module_id=app_private.preach_module_id() and external_reference like 'preach:'||s.id||':%' and status='scheduled'
   and (s.phase<>'published' or split_part(external_reference,':',3)::uuid<>all(app_private.preach_current(s.id))
    or exists(select 1 from app_private.preach_responses r where r.session_id=s.id and r.session_version=s.version
     and r.member_id=split_part(external_reference,':',3)::uuid and r.response='declined'));
 if s.phase<>'published' then return;end if;
 foreach m in array app_private.preach_current(s.id) loop
  if exists(select 1 from app_private.preach_responses r where r.session_id=s.id and r.session_version=s.version and r.member_id=m and r.response='declined') then continue;end if;
  select coalesce(string_agg(app_private.preach_name(x),', ' order by app_private.preach_name(x)),'') into names
   from unnest(app_private.preach_current(s.id)) x where x<>m;
  insert into app_private.module_activities(module_id,recipient_member_id,title,context,location_label,begins_at,ends_at,status,external_reference)
  values(app_private.preach_module_id(),m,'Preaching',left(case when names='' then 'Partner needed' else 'With '||names end,300),left(pl.label,140),s.starts_at,s.ends_at,'scheduled','preach:'||s.id||':'||m)
  on conflict (module_id,external_reference) where external_reference is not null do update
   set title=excluded.title,context=excluded.context,location_label=excluded.location_label,begins_at=excluded.begins_at,ends_at=excluded.ends_at,status='scheduled';
 end loop;
end $$;

create function app_private.preach_refresh_place_activity_labels() returns trigger
language plpgsql set search_path='' as $$
declare
 upcoming_after timestamptz := clock_timestamp();
begin
 update app_private.module_activities a
 set location_label=new.label
 from app_private.preach_sessions s
 join app_private.preach_participants p on p.session_id=s.id and p.session_version=s.version
 where s.place_id=new.id and s.phase='published' and s.starts_at>upcoming_after
   and a.module_id=app_private.preach_module_id()
   and a.recipient_member_id=p.member_id
   and a.external_reference='preach:'||s.id||':'||p.member_id
   and a.status='scheduled' and a.begins_at>upcoming_after
   and a.location_label=old.label;
 return new;
end $$;

revoke all on function app_private.preach_refresh_place_activity_labels() from public,anon,authenticated,service_role;

create trigger preach_refresh_place_activity_labels
 after update of label on app_private.preach_places
 for each row when (old.label is distinct from new.label)
 execute function app_private.preach_refresh_place_activity_labels();

commit;
