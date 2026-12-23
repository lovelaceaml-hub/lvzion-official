import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

// A fictional Worship Duty schedule for the "same answer before and after" tests of the speed migrations.
// 101 to 109 come from the fictional seed. 110 is a signup with no placement, 111 owns the app, 112 has no login.
export const everyone=[101,102,103,104,105,106,107,108,109,110,111,112];
export const pad=(n:number)=>String(n).padStart(12,'0');
export const mid=(n:number)=>'44444444-4444-4444-8444-'+pad(n);
const moduleId='eeeeeeee-eeee-4eee-8eee-000000000001';

/** Applies every migration before `target` (all of them when it is null), then the fictional members and schedule. Never touches a hosted service. */
export async function scheduleBefore(target:string|null){
 const db=new PGlite();
 const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
 if(target&&!all.includes(target))throw Error('migration missing: '+target);
 for(const path of ['supabase/tests/bootstrap.sql',...all.filter(p=>!target||p<target).map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
  try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
 }
 await db.exec(`
   insert into public.members(id,display_name,status) values('${mid(110)}','Jo Example','intake'),('${mid(111)}','Lee Example','intake'),('${mid(112)}','Kit Example','intake');
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'duty-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,111)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,111)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'duty_'||n from generate_series(101,111)n;
   insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-${pad(111)}');
   insert into app_private.role_assignments(member_id,role_key,appointed_at) values('${mid(111)}','member_administrator',now()-interval '1 day');
   insert into app_private.app_modules(id,module_key,display_name,short_name,route_path,status,approved_at) values('${moduleId}','worship-duty','Fictional Worship Duty','Duties','/modules/worship-duty','approved',now()-interval '1 day');
   insert into app_private.module_access_grants(member_id,module_id,permission,granted_at,reason) values('${mid(102)}','${moduleId}','manager',now()-interval '1 day','Disposable fictional test grant');
   update app_private.worship_departments set department_id='66666666-6666-4666-8666-000000000001' where department_key='Usher Brothers';
   update app_private.worship_departments set department_id='66666666-6666-4666-8666-000000000002' where department_key='Worship';
   insert into public.department_memberships(member_id,department_id,started_at) select m.id,d.id,now()-interval '1 day' from public.members m cross join public.departments d where m.status='active' on conflict do nothing;
   insert into app_private.worship_qualifications(member_id,duty_id) select m.id,d.id from public.members m cross join app_private.worship_duties d where m.status='active';
   insert into app_private.role_assignments(member_id,role_key,department_id,appointed_at) values('${mid(102)}','department_manager','66666666-6666-4666-8666-000000000002',now()-interval '1 day');
   insert into app_private.worship_song_editor_grants(member_id,granted_at,granted_by,reason) values('${mid(104)}',now()-interval '1 day','${mid(111)}','Disposable fictional test grant');
   insert into app_private.worship_services(id,worship_type,period,begins_at,ends_at,status)
    select ('77777777-7777-4777-8777-'||lpad(n::text,12,'0'))::uuid,case when n%2=0 then 'Sabbath Day' else 'Third Day' end,(array['Morning','Afternoon','Evening'])[1+n%3],
     now()+n*interval '1 day'-interval '2 days',now()+n*interval '1 day'-interval '2 days'+interval '1 hour',case when n%7=0 then 'draft' else 'published' end from generate_series(1,12) n;
   -- The write rules (who may hold which duty together) are not under test here, only what is read back.
   alter table app_private.worship_assignments disable trigger user;
   -- Each service: a presider (so someone may plan it), three more duties, some empty, some held by a name only.
   with d as (select id,row_number() over(order by sort_order) k from app_private.worship_duties where id<>'presider'),
    s as (select id,row_number() over(order by begins_at) n from app_private.worship_services)
   insert into app_private.worship_assignments(service_id,duty_id,member_id,legacy_held)
    select s.id,'presider',('44444444-4444-4444-8444-'||lpad((101+s.n%9)::text,12,'0'))::uuid,false from s
    union all select s.id,d.id,case when (s.n+d.k)%4=0 then null else ('44444444-4444-4444-8444-'||lpad((101+(s.n*3+d.k)%9)::text,12,'0'))::uuid end,(s.n+d.k)%4=0 and d.k%2=0
     from s join d on d.k in (1+s.n%5,7+s.n%5,13+s.n%5,19+s.n%5);
   alter table app_private.worship_assignments enable trigger user;
   -- Requests to step down (seen by the asker and by whoever manages that duty) and song programs (seen by planners).
   insert into app_private.worship_requests(service_id,duty_id,requested_by,assignment_version,status,created_at)
    select service_id,duty_id,member_id,greatest(version,1),case when row_number() over(order by service_id,duty_id)%3=0 then 'withdrawn' else 'pending' end,
     now()-row_number() over(order by service_id,duty_id)*interval '1 minute' -- distinct times: the order of ties is not defined
    from app_private.worship_assignments where member_id is not null and duty_id<>'presider';
   insert into app_private.worship_songs(id,code,title,duration_seconds) values('ffffffff-ffff-4fff-8fff-000000000001','TEST-01','Fictional test song',180);
   insert into app_private.worship_programs(service_id,status,version) select id,'draft',1 from app_private.worship_services;
   insert into app_private.worship_program_items(service_id,section,position,song_id) select id,'glory',1,'ffffffff-ffff-4fff-8fff-000000000001' from app_private.worship_services;
   insert into app_private.worship_roster_hold_services(source_day,source_period,service_id) select (begins_at at time zone 'America/Los_Angeles')::date,period,id from app_private.worship_services;
   insert into app_private.worship_roster_holds(service_id,duty_id,source_name,match_key)
    select service_id,duty_id,'Held Example '||row_number() over(),'held example '||row_number() over() from app_private.worship_assignments where legacy_held;
   -- Cover: two open asks, an offer, a swap waiting for a leader, and time off, so the board has every kind of cell.
   insert into app_private.worship_cover_requests(request_id,cover_open,reason) select id,row_number() over(order by created_at)%2=0,'travel' from app_private.worship_requests where status='pending';
   insert into app_private.worship_cover_offers(service_id,duty_id,member_id,request_id,assignment_version)
    select r.service_id,r.duty_id,'${mid(101)}',r.id,r.assignment_version from app_private.worship_requests r join app_private.worship_cover_requests c on c.request_id=r.id and c.cover_open where r.requested_by<>'${mid(101)}' limit 2;
   insert into app_private.worship_swaps(service_id,duty_id,from_member,to_member,from_version,status)
    select service_id,duty_id,member_id,case when member_id='${mid(103)}' then '${mid(105)}'::uuid else '${mid(103)}'::uuid end,greatest(version,1),case when row_number() over(order by service_id,duty_id)%2=0 then 'accepted' else 'pending' end
    from app_private.worship_assignments where member_id is not null and duty_id<>'presider' order by service_id,duty_id limit 6;
   insert into app_private.worship_days_off(member_id,day) values('${mid(101)}',current_date+3),('${mid(107)}',current_date+5);
   insert into app_private.worship_weekly_unavailable(member_id,period) values('${mid(109)}','Evening');
   insert into app_private.worship_service_availability(member_id,service_id,available) select '${mid(105)}',id,false from app_private.worship_services order by begins_at limit 2;
 `);
 /** One read as one member: the answer without its clock, or the refusal code. */
 const read=async(as:number,sql:string)=>{
  try{
   return{answer:await db.transaction(async tx=>{
    await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
     ['99999999-9999-4999-8999-'+pad(as),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+pad(as)})]);
    await tx.exec('set local role authenticated');
    const value=(await tx.query<{v:Record<string,unknown>}>(sql)).rows[0].v;
    delete value.now;return value;
   })};
  }catch(e){return{refused:(e as {code?:string}).code??String(e)};}
 };
 return {db,read,apply:async()=>db.exec(await readFile('supabase/migrations/'+target,'utf8'))};
}
