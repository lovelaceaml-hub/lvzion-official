import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const skip=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
const member=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const auth=(n:number)=>'99999999-9999-4999-8999-'+String(n).padStart(12,'0');
const session=(n:number)=>'aaaaaaaa-aaaa-4aaa-8aaa-'+String(n).padStart(12,'0');
const forbidden={code:'42501'};
type Team='brothers'|'sisters';

test('Work Mission teams preserve legacy reads before cutover and isolate data and permissions after it',async()=>{
 const db=new PGlite();
 const one=async<T>(sql:string,args:unknown[]=[])=> (await db.query<{v:T}>(sql,args)).rows[0].v;
 const as=<T>(actor:number,team:string|null,sql:string,args:unknown[]=[])=>db.transaction(async tx=>{
  await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true),set_config('request.headers',$3,true)",
   [auth(actor),JSON.stringify({session_id:session(actor)}),JSON.stringify(team===null?{}:{'x-lvz-work-mission-team':team})]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{v:T}>(sql,args)).rows[0].v;
 });
 const home=(actor:number,team:string|null)=>as<{team?:Team;version:number;occurrences:unknown[];materials:{key:string}[];capabilities:string[]}>(
  actor,team,"select public.mpg_live_home('2026-12-01','2026-12-31') v");
 const setMeeting=async(actor:number,team:Team|null,action:object)=>{
  const {version}=await home(actor,team);
  return as(actor,team,'select public.mpg_meeting_settings($1,$2,$3) v',[version,randomUUID(),action]);
 };
 const operator=(legacy:string,enable:boolean)=>db.query('select mpg_private.configure_work_mission_teams($1,$2)',[legacy,enable]);
 try{
  await db.exec(`create schema vault;
   create table vault.decrypted_secrets(id uuid primary key default gen_random_uuid(),decrypted_secret text not null);
   create function vault.create_secret(new_secret text) returns uuid language plpgsql as $$
    declare v uuid; begin insert into vault.decrypted_secrets(decrypted_secret) values(new_secret) returning id into v; return v; end $$;
   create function vault.update_secret(secret_id uuid,new_secret text) returns void language sql as $$
    update vault.decrypted_secrets set decrypted_secret=new_secret where id=secret_id $$;`);
  const migrations=(await readdir('supabase/migrations')).filter(file=>file.endsWith('.sql')&&!skip.test(file)).sort();
  for(const file of ['supabase/tests/bootstrap.sql',...migrations.map(f=>'supabase/migrations/'+f),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(file,'utf8'));}
   catch(error){throw Error(file+': '+(error as Error).message);}
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'team-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,104) n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,104)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'mp_teams_'||n from generate_series(101,104)n;
   insert into app_private.bootstrap_receipts(auth_user_id) values('${auth(101)}') on conflict(singleton) do update set auth_user_id=excluded.auth_user_id;
   insert into app_private.role_assignments(member_id,role_key,appointed_at) values('${member(101)}','member_administrator',now()-interval '1 day');
   update app_private.app_modules set status='approved',approved_at=coalesce(approved_at,now()) where module_key='work-mission-prayer';
   insert into mpg_private.series(module_id,name,enabled,timezone,join_window_minutes)
    select id,'Fictional legacy Work Mission',true,'America/Los_Angeles',15 from app_private.app_modules where module_key='work-mission-prayer';`);
  const legacy=await one<string>("select id v from mpg_private.series where name='Fictional legacy Work Mission'");
  const createDate=(series:string)=>one<string>(`insert into mpg_private.occurrences(series_id,original_date,local_date,timezone,starts_at,ends_at,kind,schedule_verified)
   values($1,(now() at time zone 'America/Los_Angeles')::date,(now() at time zone 'America/Los_Angeles')::date,
    'America/Los_Angeles',now()-interval '5 minutes',now()+interval '30 minutes','gathering',true) returning id v`,[series]);
  const legacyDate=await createDate(legacy);
  await db.query(`with materials as (
    insert into mpg_private.materials(series_id,material_key,kind,starts_on,ends_on)
    values($1,'pwp-2026-12-week-1','pwp','2026-12-01','2026-12-07'),($1,'pwp-2026-12-week-2','pwp','2026-12-08','2026-12-14')
    returning id
   ), versions as (
    insert into mpg_private.material_versions(material_id,revision,body,source_state,created_by)
    select id,1,'{"title":"Fictional December PWP"}','checked',$2 from materials returning id,material_id
   )
   insert into mpg_private.material_publications(material_id,version_id,published_by)
    select material_id,id,$2 from versions`,[legacy,member(101)]);
  const unscoped=await home(104,null);
  assert.equal(unscoped.materials.length,2);
  assert.equal(Object.hasOwn(unscoped,'team'),false);
  await setMeeting(101,null,{type:'set_series_meeting',url:'https://zoom.us/j/10000000001'});
  await assert.rejects(home(104,'brothers'),forbidden);
  await assert.rejects(home(104,'BROTHERS'),forbidden);
  await assert.rejects(as(101,null,'select mpg_private.configure_work_mission_teams($1,true) v',[legacy]),forbidden);

  await Promise.all([operator(legacy,true),operator(legacy,true)]);
  const series=async(team:Team)=>one<string>('select id v from mpg_private.series where team_key=$1',[team]);
  const brothers=await series('brothers'),sisters=await series('sisters');
  assert.notEqual(brothers,sisters);
  assert.equal(await one<number>('select count(*)::int v from mpg_private.grants where series_id in ($1,$2)',[brothers,sisters]),0);
  assert.equal(await one<number>('select count(*)::int v from mpg_private.occurrences where series_id in ($1,$2)',[brothers,sisters]),0);
  assert.equal(await one<number>('select count(*)::int v from mpg_private.series where id in ($1,$2) and meeting_secret_id is not null',[brothers,sisters]),0);
  for(const team of ['brothers','sisters'] as const){
   const view=await home(104,team);
   assert.equal(view.materials.length,2);
   assert.equal(view.team,team);
   assert.equal((await home(104,team)).capabilities.includes('manage_schedule'),false);
   assert.equal((await home(101,team)).capabilities.includes('manage_schedule'),true);
   const roster=await as<{members:{id:string;moduleAccess:boolean}[]}>(101,team,'select public.mpg_owner_roster() v');
   assert.equal(roster.members.find(m=>m.id===member(102))?.moduleAccess,false);
  }
  await assert.rejects(home(104,null),forbidden);
  const appointments=(team:Team)=>as<{teamLeaders:{id:string;appointed:boolean;signInReady:boolean;accountLinked:boolean}[]}>(101,team,'select public.mpg_owner_roster() v');
  const appointAt=(actor:number,team:Team,version:number,id:string,type='team_leader_appoint',key=randomUUID())=>
   as<{version:number}>(actor,team,'select public.mpg_owner_access($1,$2,$3) v',[version,key,{type,memberId:id}]);
  const appoint=async(team:Team,id:string,type?:string)=>appointAt(101,team,(await home(101,team)).version,id,type);
  const unlinked=member(105);
  const before=(await appointments('brothers')).teamLeaders.find(row=>row.id===unlinked);
  assert.deepEqual([before?.accountLinked,before?.signInReady],[false,false]);
  const v=(await home(101,'brothers')).version;
  await assert.rejects(appointAt(104,'brothers',v,unlinked),forbidden);
  const key=randomUUID();
  const saved=await appointAt(101,'brothers',v,unlinked,'team_leader_appoint',key);
  assert.deepEqual(await appointAt(101,'brothers',v,unlinked,'team_leader_appoint',key),saved);
  await assert.rejects(appointAt(101,'brothers',v,member(101)),{code:'40001'});
  const pending=(await appointments('brothers')).teamLeaders.find(row=>row.id===unlinked);
  assert.deepEqual([pending?.appointed,pending?.signInReady],[true,false]);
  await assert.rejects(home(105,'brothers'),forbidden);
  await appoint('sisters',member(101));
  await appoint('sisters',member(101),'team_leader_remove');
  assert.equal((await home(101,'sisters')).capabilities.includes('manage_schedule'),true);

  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) values('${auth(105)}','later@example.invalid',now());
   insert into auth.sessions(id,user_id,created_at) values('${session(105)}','${auth(105)}',now());
   insert into app_private.account_links(member_id,auth_user_id,username) values('${unlinked}','${auth(105)}','later_signup');`);
  for(const capability of ['manage_schedule','review_requests','edit_materials','publish_materials']){
   assert.equal((await home(105,'brothers')).capabilities.includes(capability),true);
   assert.equal((await home(105,'sisters')).capabilities.includes(capability),false);
  }
  await assert.rejects(as(105,'brothers','select public.mpg_owner_roster() v'),forbidden);
  await setMeeting(105,'brothers',{type:'set_series_meeting',url:'https://zoom.us/j/10000000004'});
  await assert.rejects(setMeeting(105,'sisters',{type:'set_series_meeting',url:'https://zoom.us/j/10000000004'}),forbidden);
  await db.query('update app_private.account_links set technical_enabled=false where member_id=$1',[unlinked]);
  await assert.rejects(home(105,'brothers'),forbidden);
  await db.query('update app_private.account_links set technical_enabled=true where member_id=$1',[unlinked]);
  const placement=await one<string>('select id v from public.member_placements where member_id=$1 and ended_at is null',[unlinked]);
  await db.transaction(async tx=>{
   await tx.query("update public.members set status='intake' where id=$1",[unlinked]);
   await tx.query('update public.member_placements set ended_at=clock_timestamp() where id=$1',[placement]);
  });
  assert.equal((await home(105,'brothers')).capabilities.includes('manage_schedule'),false);
  await db.transaction(async tx=>{
   await tx.query('update public.member_placements set ended_at=null where id=$1',[placement]);
   await tx.query("update public.members set status='active' where id=$1",[unlinked]);
  });
  await appoint('sisters',unlinked);
  await appoint('brothers',unlinked,'team_leader_remove');
  assert.equal((await home(105,'brothers')).capabilities.includes('manage_schedule'),false);
  assert.equal((await home(105,'sisters')).capabilities.includes('manage_schedule'),true);

  await assert.rejects(as(101,null,'select public.mpg_live_setup(1,gen_random_uuid(),$1) v',[{type:'create_occurrence'}]),forbidden);
  await assert.rejects(as(101,'brothers',"select public.mpg_workspace($1,'2026-12-01','2026-12-02') v",[sisters]),forbidden);
  await assert.rejects(as(101,'brothers','select public.mpg_command($1,1,gen_random_uuid(),$2) v',[sisters,{type:'assign'}]),forbidden);

  const grant=async(team:Team,type:'grant'|'revoke')=>{
   const current=(await home(101,team)).version;
   return as(101,team,'select public.mpg_owner_access($1,$2,$3) v',[current,randomUUID(),{
    type,memberId:member(102),...(type==='grant'?{capabilities:['view_schedule','manage_schedule','review_requests','edit_materials','publish_materials']}:{}),
   }]);
  };
  const grantBoth=await Promise.all([grant('brothers','grant'),grant('sisters','grant')]);
  assert.equal(grantBoth.length,2);
  const brosDate=await createDate(brothers),sisDate=await createDate(sisters);
  for(const [team,ownDate,otherDate] of [['brothers',brosDate,sisDate],['sisters',sisDate,brosDate]] as const){
   const scoped=await as<{team:Team;occurrences:{id:string}[]}>(104,team,
    "select public.mpg_live_home((now() at time zone 'America/Los_Angeles')::date,(now() at time zone 'America/Los_Angeles')::date) v");
   assert.equal(scoped.team,team);
   assert.ok(scoped.occurrences.some(item=>item.id===ownDate));
   assert.ok(!scoped.occurrences.some(item=>item.id===otherDate));
  }
  const date=await one<string>("select ((now() at time zone 'America/Los_Angeles')::date+7)::text v");
  const rows=[{date,host:{kind:'open'},eventLabel:'',readingRef:'',readingTitle:'',readingUrl:''}];
  const preview=(team:Team)=>as<{version:number;rows:{reviewKey:string}[]}>(102,team,'select public.mpg_import_preview($1) v',[JSON.stringify(rows)]);
  const [leftReview,rightReview]=await Promise.all([preview('brothers'),preview('sisters')]);
  assert.notEqual(leftReview.rows[0].reviewKey,rightReview.rows[0].reviewKey);
  await assert.rejects(as(102,'sisters','select public.mpg_import_command($1,gen_random_uuid(),$2) v',
   [rightReview.version,{type:'schedule_import',checked:true,rows,reviewed:[leftReview.rows[0].reviewKey]}]),{code:'40001'});
  for(const [team,url] of [['brothers','https://zoom.us/j/10000000002'],['sisters','https://zoom.us/j/10000000003']] as const){
   await setMeeting(102,team,{type:'set_window',windowMinutes:15});
   await setMeeting(102,team,{type:'set_series_meeting',url});
  }
  const join=(team:Team|null,id:string)=>as<{joinUrl:string}>(104,team,'select public.mpg_live_join($1) v',[id]);
  assert.equal((await join('brothers',brosDate)).joinUrl,'https://zoom.us/j/10000000002');
  assert.equal((await join('sisters',sisDate)).joinUrl,'https://zoom.us/j/10000000003');
  await assert.rejects(join('brothers',sisDate),forbidden);
  await assert.rejects(join('sisters',legacyDate),forbidden);
  await assert.rejects(join(null,brosDate),forbidden);
  await assert.rejects(as(104,'brothers','select public.mpg_join_ready($1) v',[sisDate]),forbidden);
  await assert.rejects(setMeeting(102,'brothers',{type:'revoke_meeting',occurrenceId:sisDate}),forbidden);
  const brotherVersion=(await home(102,'brothers')).version;
  await assert.rejects(as(102,'brothers','select public.mpg_details_command($1,gen_random_uuid(),$2) v',[
   brotherVersion,{type:'date_details',occurrenceId:sisDate,eventLabel:'Fictional',readingRef:'',readingTitle:'',readingUrl:''},
  ]),forbidden);

  // Existing calendar feeds remain personal and skip disabled series without choosing a team.
  await db.query('update mpg_private.occurrences set host_id=$1 where id in ($2,$3)',[member(104),brosDate,legacyDate]);
  const link=await as<{token:string}>(104,null,'select public.calendar_link_command($1) v',[{op:'create'}]);
  const calendar=()=>one<{uid:string}[] | null>('select app_private.calendar_feed($1) v',[link.token]);
  const upcoming=JSON.stringify(await calendar());
  assert.match(upcoming,new RegExp(brosDate));
  assert.doesNotMatch(upcoming,new RegExp(legacyDate+'|'+sisDate+'|zoom'));


  await grant('brothers','revoke');
  await assert.rejects(setMeeting(102,'brothers',{type:'stop_series_meeting'}),forbidden);
  assert.equal((await home(102,'sisters')).capabilities.includes('manage_schedule'),true);
  await setMeeting(101,'brothers',{type:'stop_series_meeting'});
  await assert.rejects(join('brothers',brosDate),forbidden);
  assert.equal((await join('sisters',sisDate)).joinUrl,'https://zoom.us/j/10000000003');
  const roster=await as<{members:{id:string;moduleAccess:boolean}[]}>(101,'sisters','select public.mpg_owner_roster() v');
  assert.equal(roster.members.find(m=>m.id===member(102))?.moduleAccess,true);

  await operator(legacy,false);
  assert.equal(Object.hasOwn(await home(104,null),'team'),false);
  assert.equal((await join(null,legacyDate)).joinUrl,'https://zoom.us/j/10000000001');
  const rolledBack=JSON.stringify(await calendar());
  assert.match(rolledBack,new RegExp(legacyDate));
  assert.doesNotMatch(rolledBack,new RegExp(brosDate+'|zoom'));
  await assert.rejects(home(104,'sisters'),forbidden);
  await operator(legacy,true);
  assert.equal(await series('brothers'),brothers);
  assert.equal((await join('sisters',sisDate)).joinUrl,'https://zoom.us/j/10000000003');
  assert.equal((await home(104,'brothers')).materials.length,2);
 }finally{await db.close();}
});
