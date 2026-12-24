-- Worship Duty switch day: bring the copied roster up to date, settle what is left, and an optional Sheet export.
-- Everything here is for the server key only. Nothing runs by itself and no real record is changed by applying it.
begin;

-- What a copied duty said before it was changed, emptied or opened, so a run can be read back and undone.
create table app_private.worship_roster_hold_changes (
 id bigint generated always as identity primary key,
 service_id uuid not null references app_private.worship_services(id) on delete restrict,
 duty_id text not null, source_name text not null,
 reason text not null check(reason in ('changed','emptied','service-gone','unmatched')),
 changed_at timestamptz not null default clock_timestamp()
);
create index worship_roster_hold_changes_service on app_private.worship_roster_hold_changes(service_id,duty_id);
alter table app_private.worship_roster_hold_changes enable row level security;
revoke all on app_private.worship_roster_hold_changes from public,anon,authenticated,service_role;

-- A held duty is released once its label is attached to a member, as before, or once its label row is gone.
-- Only the functions below remove a label row, and each one records it first.
create or replace function app_private.worship_roster_hold_guard() returns trigger
 language plpgsql set search_path='' as $$
begin
 if not old.legacy_held then
  if tg_op='DELETE' then return old; end if;
  return new;
 end if;
 if tg_op='UPDATE' and not new.legacy_held and new.member_id is null
    and (new.service_id,new.duty_id)=(old.service_id,old.duty_id)
    and not exists(select 1 from app_private.worship_roster_holds h where h.service_id=old.service_id and h.duty_id=old.duty_id and h.attached_at is null) then
  return new;
 end if;
 raise exception 'This legacy assignment is waiting for a match.' using errcode='23514';
end $$;

create function app_private.worship_roster_hold_open(p_service uuid,p_duty text,p_reason text) returns void
 language plpgsql set search_path='' as $$
begin
 insert into app_private.worship_roster_hold_changes(service_id,duty_id,source_name,reason)
  select h.service_id,h.duty_id,h.source_name,p_reason from app_private.worship_roster_holds h
  where h.service_id=p_service and h.duty_id=p_duty and h.attached_at is null;
 if not found then raise exception 'The held duty changed.' using errcode='40001'; end if;
 delete from app_private.worship_roster_holds where service_id=p_service and duty_id=p_duty;
 update app_private.worship_assignments set legacy_held=false,version=version+1,updated_at=clock_timestamp()
  where service_id=p_service and duty_id=p_duty and legacy_held;
end $$;

-- Makes the copy equal the source for one date range: new, moved and removed services, and changed, emptied and
-- new duties. The first loader refuses any difference; this one applies it. It never touches a duty that belongs
-- to a member. Such a difference is a conflict, listed without names, and a real run stops on it.
create function app_private.worship_roster_hold_refresh(p jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare dry boolean; d_from date; d_to date; reg record; item jsonb; cell record; label text; start_at timestamptz;
 conflicts jsonb:='[]'::jsonb; loaded jsonb; touched boolean;
 c_changed integer:=0; c_emptied integer:=0; c_gone integer:=0; c_moved integer:=0;
begin
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>8388608
   or exists(select 1 from jsonb_object_keys(p) k where k not in ('dryRun','from','to','services'))
   or jsonb_typeof(p->'services') is distinct from 'array'
   or (p?'dryRun' and jsonb_typeof(p->'dryRun') is distinct from 'boolean')
   or coalesce(p->>'from','')!~'^\d{4}-\d{2}-\d{2}$' or coalesce(p->>'to','')!~'^\d{4}-\d{2}-\d{2}$' then
  raise exception 'Invalid roster refresh.' using errcode='22023';
 end if;
 dry:=coalesce((p->>'dryRun')::boolean,true); d_from:=(p->>'from')::date; d_to:=(p->>'to')::date;
 if d_from>d_to or jsonb_array_length(p->'services') not between 1 and 600 then
  raise exception 'Invalid refresh range.' using errcode='22023';
 end if;
 if exists(select 1 from jsonb_array_elements(p->'services') s
   where coalesce(s->>'date','')!~'^\d{4}-\d{2}-\d{2}$' or (s->>'date')::date not between d_from and d_to
     or jsonb_typeof(s->'duties') is distinct from 'array') then
  raise exception 'A service is outside the refresh range.' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(741085);
 begin
  perform set_config('lvz.worship_history_import','on',true);
  for reg in
   select r.source_day,r.source_period,s.* from app_private.worship_roster_hold_services r
   join app_private.worship_services s on s.id=r.service_id
   where r.source_day between d_from and d_to and s.status<>'cancelled' order by s.begins_at for update of s
  loop
   touched:=false; item:=null;
   select x into item from jsonb_array_elements(p->'services') x
    where (x->>'date')::date=reg.source_day and x->>'label'=reg.source_period limit 1;
   if item is null then
    if exists(select 1 from app_private.worship_assignments a where a.service_id=reg.id and a.member_id is not null) then
     conflicts:=conflicts||jsonb_build_object('date',reg.source_day,'label',reg.source_period,'kind','service-gone-with-members');
     continue;
    end if;
    for cell in select h.duty_id from app_private.worship_roster_holds h where h.service_id=reg.id loop
     perform app_private.worship_roster_hold_open(reg.id,cell.duty_id,'service-gone');
    end loop;
    update app_private.worship_services set status='cancelled',version=version+1 where id=reg.id;
    c_gone:=c_gone+1; continue;
   end if;
   for cell in select h.* from app_private.worship_roster_holds h where h.service_id=reg.id order by h.duty_id loop
    select btrim(x->>'name') into label from jsonb_array_elements(item->'duties') x
     where app_private.worship_import_duty(x->>'duty')=cell.duty_id limit 1;
    if not found then label:=null; end if;
    if label is not distinct from cell.source_name then continue; end if;
    if cell.attached_at is not null then
     conflicts:=conflicts||jsonb_build_object('date',reg.source_day,'label',reg.source_period,'duty',cell.duty_id,'kind','already-attached');
    elsif label is null then
     perform app_private.worship_roster_hold_open(reg.id,cell.duty_id,'emptied');
     c_emptied:=c_emptied+1; touched:=true;
    else
     insert into app_private.worship_roster_hold_changes(service_id,duty_id,source_name,reason) values(reg.id,cell.duty_id,cell.source_name,'changed');
     update app_private.worship_roster_holds set source_name=label,match_key=app_private.onboarding_name_key(label)
      where service_id=reg.id and duty_id=cell.duty_id;
     c_changed:=c_changed+1; touched:=true;
    end if;
   end loop;
   conflicts:=conflicts||coalesce((select jsonb_agg(jsonb_build_object('date',reg.source_day,'label',reg.source_period,'duty',a.duty_id,'kind','assigned-here') order by a.duty_id)
     from app_private.worship_assignments a where a.service_id=reg.id and a.member_id is not null
      and not exists(select 1 from app_private.worship_roster_holds h where h.service_id=a.service_id and h.duty_id=a.duty_id)
      and exists(select 1 from jsonb_array_elements(item->'duties') x where app_private.worship_import_duty(x->>'duty')=a.duty_id)),'[]'::jsonb);
   start_at:=app_private.church_local_instant(reg.source_day,item->>'time');
   if (start_at,btrim(item->>'worship')) is distinct from (reg.begins_at,reg.worship_type) then
    if exists(select 1 from app_private.worship_assignments a where a.service_id=reg.id and a.member_id is not null) then
     conflicts:=conflicts||jsonb_build_object('date',reg.source_day,'label',reg.source_period,'kind','service-moved-with-members');
    else
     update app_private.worship_services set begins_at=start_at,ends_at=start_at+(reg.ends_at-reg.begins_at),
      worship_type=btrim(item->>'worship') where id=reg.id;
     c_moved:=c_moved+1; touched:=true;
    end if;
   end if;
   if touched then update app_private.worship_services set version=version+1 where id=reg.id; end if;
  end loop;
  perform set_config('lvz.worship_history_import','',true);
  if jsonb_array_length(conflicts)=0 then
   -- The first loader checks every service and cell, then adds the ones that are new.
   loaded:=app_private.worship_roster_hold_load(jsonb_build_object('dryRun',false,'services',p->'services'));
  elsif not dry then
   raise exception 'The copy has conflicts. Review a dry run first.' using errcode='23514';
  end if;
  if dry then raise exception 'roster_refresh_preview' using errcode='P0001'; end if;
 exception when sqlstate 'P0001' then
  if sqlerrm<>'roster_refresh_preview' then raise; end if;
 end;
 return jsonb_build_object('dryRun',dry,'changed',c_changed,'emptied',c_emptied,'servicesGone',c_gone,'servicesMoved',c_moved,
  'servicesAdded',loaded->'servicesCreated','dutiesAdded',loaded->'holdsCreated','conflicts',conflicts);
end $$;

-- After the switch no other schedule can correct a leftover label, and leaders cannot edit a held duty. Opens the
-- upcoming ones whose name was never confirmed, so a leader can fill them. History keeps its labels.
create function app_private.worship_roster_hold_release(p_dry_run boolean default true) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare dry boolean:=coalesce(p_dry_run,true); cell record; opened jsonb:='[]'::jsonb;
begin
 perform pg_advisory_xact_lock(741085);
 begin
  for cell in
   select h.service_id,h.duty_id,s.period,(s.begins_at at time zone 'America/Los_Angeles')::date as service_day
   from app_private.worship_roster_holds h join app_private.worship_services s on s.id=h.service_id
   where h.attached_at is null and s.begins_at>clock_timestamp() and s.status<>'cancelled'
     and not exists(select 1 from app_private.onboarding_matches m where m.source='worship-duty' and m.state='confirmed' and m.name_key=h.match_key)
   order by s.begins_at,h.duty_id
  loop
   perform app_private.worship_roster_hold_open(cell.service_id,cell.duty_id,'unmatched');
   update app_private.worship_services set version=version+1 where id=cell.service_id;
   opened:=opened||jsonb_build_object('date',cell.service_day,'label',cell.period,'duty',cell.duty_id);
  end loop;
  if dry then raise exception 'roster_release_preview' using errcode='P0001'; end if;
 exception when sqlstate 'P0001' then
  if sqlerrm<>'roster_release_preview' then raise; end if;
 end;
 return jsonb_build_object('dryRun',dry,'opened',opened);
end $$;

-- The settled match list for the switch scripts: the setup import uses these decisions instead of matching names again.
create function app_private.worship_switch_matches() returns jsonb
 language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'version',m.version,'name',m.source_name,'state',m.state,'memberId',m.member_id,
   'held',(select count(*) from app_private.worship_roster_holds h where h.match_key=m.name_key and h.attached_at is null)) order by m.id),'[]'::jsonb)
 from app_private.onboarding_matches m where m.source='worship-duty'
$$;

-- One-way copy of the schedule for the church's Sheet (plan choice wd-d01 a): one row per service, one column per duty.
create function app_private.worship_sheet_export(p_from date,p_to date) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
begin
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>400 then raise exception 'invalid_range' using errcode='22023'; end if;
 return jsonb_build_object(
  'duties',(select coalesce(jsonb_agg(d.label order by w.sort_order,d.sort_order,d.id),'[]'::jsonb)
    from app_private.worship_duties d join app_private.worship_departments w on w.department_key=d.department_key where d.active and w.active),
  'rows',coalesce((select jsonb_agg(jsonb_build_object(
    'date',to_char(s.begins_at at time zone 'America/Los_Angeles','YYYY-MM-DD'),'time',to_char(s.begins_at at time zone 'America/Los_Angeles','HH24:MI'),
    'service',s.period,'worship',s.worship_type,
    'choirSong',(select ws.code||' '||ws.title from app_private.worship_program_items i join app_private.worship_songs ws on ws.id=i.song_id where i.service_id=s.id and i.section='choir' and i.position=1),
    'names',(select jsonb_agg(coalesce(case when a.legacy_held then h.source_name else m.display_name end,'') order by w.sort_order,d.sort_order,d.id)
      from app_private.worship_duties d join app_private.worship_departments w on w.department_key=d.department_key
      left join app_private.worship_assignments a on a.service_id=s.id and a.duty_id=d.id
      left join app_private.worship_roster_holds h on h.service_id=s.id and h.duty_id=d.id
      left join public.members m on m.id=a.member_id
      where d.active and w.active)) order by s.begins_at,s.id)
   from app_private.worship_services s where s.status='published'
    and s.begins_at>=(p_from::timestamp at time zone 'America/Los_Angeles') and s.begins_at<((p_to+1)::timestamp at time zone 'America/Los_Angeles')),'[]'::jsonb));
end $$;

create function public.worship_roster_hold_refresh(p jsonb) returns jsonb
 language sql volatile security invoker set search_path='' as $$select app_private.worship_roster_hold_refresh(p)$$;
create function public.worship_roster_hold_release(p_dry_run boolean default true) returns jsonb
 language sql volatile security invoker set search_path='' as $$select app_private.worship_roster_hold_release(p_dry_run)$$;
create function public.worship_switch_matches() returns jsonb
 language sql stable security invoker set search_path='' as $$select app_private.worship_switch_matches()$$;
create function public.worship_sheet_export(p_from date,p_to date) returns jsonb
 language sql stable security invoker set search_path='' as $$select app_private.worship_sheet_export(p_from,p_to)$$;

revoke all on function app_private.worship_roster_hold_open(uuid,text,text) from public,anon,authenticated,service_role;
revoke all on function app_private.worship_roster_hold_refresh(jsonb),app_private.worship_roster_hold_release(boolean),app_private.worship_switch_matches(),app_private.worship_sheet_export(date,date),
 public.worship_roster_hold_refresh(jsonb),public.worship_roster_hold_release(boolean),public.worship_switch_matches(),public.worship_sheet_export(date,date)
 from public,anon,authenticated,service_role;
grant execute on function app_private.worship_roster_hold_refresh(jsonb),app_private.worship_roster_hold_release(boolean),app_private.worship_switch_matches(),app_private.worship_sheet_export(date,date),
 public.worship_roster_hold_refresh(jsonb),public.worship_roster_hold_release(boolean),public.worship_switch_matches(),public.worship_sheet_export(date,date)
 to service_role;
notify pgrst,'reload schema';
commit;
