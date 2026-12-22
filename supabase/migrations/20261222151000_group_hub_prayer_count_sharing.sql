-- Add the current group audience's named prayer counts without changing the self-only write RPC.
-- Rollback: restore group_prayer_counts from 20261222150000, which leaves the stored counts intact.
begin;

create or replace function public.group_prayer_counts(p_prayer uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 actor uuid:=app_private.current_member_id();
 prayer app_private.gg_care;
 personal jsonb;
 totals jsonb;
 result jsonb;
 people jsonb;
begin
 select * into prayer from app_private.gg_care c where c.id=p_prayer;
 if actor is null or not app_private.gg_can_count_prayer(actor,prayer) then
  raise exception 'GG_DENIED' using errcode='42501';
 end if;

 select jsonb_build_object(
  'daily',coalesce(jsonb_agg(jsonb_build_object('date',d.activity_on,'count',d.count,'version',d.version)
   order by d.activity_on),'[]'::jsonb),
  'total',coalesce(sum(d.count),0),'activeDays',count(*) filter (where d.count>0))
 into personal
 from app_private.gg_prayer_counts d where d.prayer_id=p_prayer and d.member_id=actor;

 select jsonb_build_object(
  'daily',coalesce(jsonb_agg(jsonb_build_object('date',d.activity_on,'count',d.amount)
   order by d.activity_on),'[]'::jsonb),
  'total',coalesce(sum(d.amount),0),'activeDays',count(*))
 into totals
 from (select activity_on,sum(count) as amount
       from app_private.gg_prayer_counts where prayer_id=p_prayer and count>0 group by activity_on) d;

 result:=jsonb_build_object('prayerId',p_prayer,'today',app_private.gg_today(),'personal',personal,'group',totals);
 -- A unit appointee may see a specific Care record without access to the whole group's named history.
 if not app_private.gg_sees_group(actor,prayer.group_id) then return result; end if;

 select coalesce(jsonb_agg(jsonb_build_object(
   'memberId',p.member_id,'name',p.name,'total',p.total,'activeDays',p.active_days,'daily',p.daily)
   order by lower(p.name),p.member_id),'[]'::jsonb)
 into people
 from (
  select m.id as member_id,m.display_name as name,sum(d.count) as total,count(*) as active_days,
   jsonb_agg(jsonb_build_object('date',d.activity_on,'count',d.count) order by d.activity_on) as daily
  from app_private.gg_prayer_counts d
  join public.members m on m.id=d.member_id
  where d.prayer_id=p_prayer and d.count>0 and m.status='active'
   and app_private.gg_sees_group(m.id,prayer.group_id)
  group by m.id,m.display_name
 ) p;
 return result||jsonb_build_object('people',people);
end $$;

commit;
