import test from 'node:test';
import assert from 'node:assert/strict';
import {mid,pad,scheduleBefore} from '../worship-duty/fast-read-fixture.ts';

// The speed guard for member reads. On 2026-12-23 three reads were found that asked a permission question again
// for every row: seconds for members, quick for the owner, invisible to every check. Time is too noisy to test
// in a disposable database, so this counts something exact instead: how many times a read calls the private
// helper functions, with about as much data as the live church holds (87 member records, 52 services).
// A read that starts asking per row jumps by thousands of calls and fails here before it can be merged.
// Never connects to Supabase or any hosted service.

const monday=`date_trunc('week',(now() at time zone 'America/Los_Angeles')::date)::date`;
/** Every read a member's pages make, and the most helper calls it may make: first for a member (placed, a unit
 * leader, a group leader, an unplaced sign-up), then for a Worship Duty manager or the owner.
 * Budgets are what was measured on 2026-12-23 plus a tenth and five (the board, the leader's cover list, Talk, Our Group and
 * search were measured again on 2026-12-24, after 20261227020000 and 20261227030000). They stop a read from getting worse. The large
 * ones (the board, Home for a group leader) still do per-row work and should come down;
 * lower the budget in the same change that lowers the cost. */
const READS:Record<string,[sql:string,member:number,manager:number]>={
 member_workspace:['public.member_workspace()',2094,855],
 member_module_home:['public.member_module_home()',71,74],
 notification_settings:['public.notification_settings()',45,45],
 calendar_link:['public.calendar_link()',9,9],
 talk_unread:['public.talk_unread()',229,448],
 talk_activity:['public.talk_activity()',229,446],
 talk_inbox:['public.talk_inbox(null)',161,705],
 talk_threads:['public.talk_threads()',69,626],
 talk_preferences:['public.talk_preferences()',55,612],
 talk_alert_preferences:['public.talk_alert_preferences()',15,15],
 talk_saved_list:['public.talk_saved_list()',369,624],
 talk_scheduled_list:['public.talk_scheduled_list()',14,14],
 talk_little:['public.talk_little(null)',146,1259],
 announcements_workspace:['public.announcements_workspace()',19,19],
 announcements_acknowledgment_workspace:['public.announcements_acknowledgment_workspace()',23,23],
 group_hub_workspace:['public.group_hub_workspace(null)',30,30],
 group_goals_workspace:['public.group_goals_workspace(null)',529,846],
 gospel_planning_workspace:[`public.gospel_planning_workspace(${monday})`,56,872],
 preaching_workspace:[`public.preaching_workspace(${monday})`,959,493],
 study_room_schedule:['public.study_room_schedule(current_date)',35,35],
 ml_feed_member:['public.ml_feed_member(null,null)',33,33],
 study_room_contacts:['public.study_room_contacts()',12,12],
 app_search:["public.app_search('example')",283,473],
 church_services_list:['public.church_services_list(current_date,current_date+30)',16,16],
 worship_catalog:['public.worship_catalog()',15,15],
 worship_workspace_v2:['public.worship_workspace_v2()',42,1201],
 worship_board:['public.worship_board(current_date-3,current_date+30)',812,1429],
 worship_cover_asks_read:['public.worship_cover_asks_read()',16,1563],
 worship_cover_leader:['public.worship_cover_leader()',125,779],
 worship_feedback_read:['public.worship_feedback_read()',14,14],
};
// Zero-argument reads that are not part of a member's pages: owner and manager tools, and one-off lookups.
// Work Mission (mpg_live_home) is a member read but needs its 2027 schedule set up to answer; it is not measured here.
const NOT_MEMBER_PAGES=new Set(['mpg_live_home','media_team_view','module_switches','my_membership_id','signup_matches','members_not_signed_in','member_initials','member_duplicates','onboarding_drive',
 'studio_owner_summary','studio_owner_job_health','studio_workbench','mpg_owner_roster','ml_waiting','ml_tv_settings','talk_report_queue','talk_enable_shared_details',
 'worship_song_book','concert_attendance','concert_program_full','concert_registration_report','concert_outreach_summary','display_management_state_r2','assistant_chat_list','worship_workspace']);
// A placed member, a unit leader, a group leader, a manager, an unplaced sign-up and the owner.
const VIEWERS=[107,101,109,102,110,111],MANAGERS=[102,111];

test('no member read asks its permission questions per row',async()=>{
 const {db}=await scheduleBefore(null);
 try{
  // Grow the fixture to the size of the live church: 75 more placed members and 40 more services, all filled.
  await db.exec(`
   insert into public.members(id,display_name,status) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,'Crowd Example '||n,'active' from generate_series(300,374)n;
   insert into public.member_placements(id,member_id,group_id,unit_id,started_at)
    select gen_random_uuid(),('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,p.group_id,p.unit_id,now()-interval '5 days'
    from generate_series(300,374)n join lateral (select group_id,unit_id from public.member_placements where ended_at is null order by member_id offset n%8 limit 1) p on true;
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'crowd-'||n||'@example.invalid',now()-interval '1 day' from generate_series(300,374)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'crowd_'||n from generate_series(300,374)n;
   insert into app_private.worship_services(id,worship_type,period,begins_at,ends_at,status)
    select ('77777777-7777-4777-8777-'||lpad(n::text,12,'0'))::uuid,case when n%2=0 then 'Sabbath Day' else 'Third Day' end,(array['Morning','Afternoon','Evening'])[1+n%3],
     now()+(n-90)*interval '18 hours',now()+(n-90)*interval '18 hours'+interval '1 hour','published' from generate_series(100,139) n;
   alter table app_private.worship_assignments disable trigger user;
   insert into app_private.worship_assignments(service_id,duty_id,member_id,legacy_held)
    select s.id,d.id,case when (row_number() over())%3=0 then null else ('44444444-4444-4444-8444-'||lpad((300+(row_number() over())%75)::text,12,'0'))::uuid end,false
    from app_private.worship_services s cross join app_private.worship_duties d where s.id::text like '77777777-7777-4777-8777-0000000001%';
   alter table app_private.worship_assignments enable trigger user;
   update app_private.app_modules set status='approved',approved_at=coalesce(approved_at,now());
   set track_functions='all';
  `);
  const size=(await db.query<{members:number;services:number;cells:number}>(`select (select count(*)::int from public.members) members,
   (select count(*)::int from app_private.worship_services) services,(select count(*)::int from app_private.worship_assignments) cells`)).rows[0];
  assert.ok(size.members>=85&&size.services>=50&&size.cells>=1000,'the fixture is as large as the live church: '+JSON.stringify(size));

  const helperCalls=async()=>{
   await db.exec('select pg_stat_force_next_flush()');await db.exec('select pg_stat_clear_snapshot()');
   return Number((await db.query<{n:string}>(`select coalesce(sum(calls),0) n from pg_stat_user_functions where schemaname in ('app_private','mpg_private')`)).rows[0].n);
  };
  const cost=async(as:number,sql:string)=>{
   const before=await helperCalls();
   const outcome=await db.transaction(async tx=>{
    await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
     ['99999999-9999-4999-8999-'+pad(as),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+pad(as)})]);
    await tx.exec('set local role authenticated');
    try{await tx.query('savepoint r');await tx.query('select '+sql);return 'answered';}catch(e){if(process.env.LVZ_READ_COST_REPORT)console.log('REFUSED',as,sql.slice(0,40),String((e as Error).message).slice(0,80));await tx.query('rollback to r');return 'refused';}
   });
   return {calls:await helperCalls()-before,outcome};
  };
  const measured:Record<string,[number,number]>={},over:string[]=[],silent:string[]=[];
  for(const [name,[sql,memberBudget,managerBudget]] of Object.entries(READS)){
   let member=0,manager=0,memberAnswers=0,managerAnswers=0;
   for(const viewer of VIEWERS){
    const {calls,outcome}=await cost(viewer,sql),answered=outcome==='answered'?1:0;
    if(MANAGERS.includes(viewer)){manager=Math.max(manager,calls);managerAnswers+=answered;}else{member=Math.max(member,calls);memberAnswers+=answered;}
   }
   if(!memberAnswers||!managerAnswers)silent.push(name);
   measured[name]=[member,manager];
   if(member>memberBudget)over.push(`${name}: ${member} helper calls for a member, budget ${memberBudget}`);
   if(manager>managerBudget)over.push(`${name}: ${manager} helper calls for a manager or the owner, budget ${managerBudget}`);
  }
  if(process.env.LVZ_READ_COST_REPORT)console.log('READ COST '+JSON.stringify(measured));
  assert.deepEqual(silent,[],'These reads were refused for every member or for every manager, so nothing was measured: '+silent.join(', '));
  assert.deepEqual(over,[],'A member read now does much more permission work than its budget. Work out what depends only on the member once per read (see docs/PLATFORM.md, Read cost), or raise the budget in this file with the reason.');

  // A new zero-argument read has to be given a budget here, or named as not part of a member's pages.
  const zeroArg=(await db.query<{name:string}>(`select p.proname name from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.prokind='f' and p.pronargs-p.pronargdefaults=0 and p.provolatile<>'v' and has_function_privilege('authenticated',p.oid,'execute')`)).rows.map(r=>r.name);
  const unknown=zeroArg.filter(name=>!(name in READS)&&!NOT_MEMBER_PAGES.has(name));
  assert.deepEqual(unknown,[],'New reads need a budget in READS (or a place in NOT_MEMBER_PAGES): '+unknown.join(', '));
  assert.ok(mid(1));
 }finally{await db.close();}
});
