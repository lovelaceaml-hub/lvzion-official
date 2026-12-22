import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
// Disposable embedded PostgreSQL with fictional people only. No hosted project, URL or password.
const owner='bbbbbbbb-bbbb-4bbb-8bbb-000000000001',other='bbbbbbbb-bbbb-4bbb-8bbb-000000000002';
const sessions:Record<string,string>={[owner]:'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',[other]:'aaaaaaaa-aaaa-4aaa-8aaa-000000000002'};
type Catalog={version:number;canEdit:boolean;names:Record<string,string>;departments:{key:string;label:string;separate:boolean;active:boolean;duties:{id:string;label:string;kind:string;applies:string;active:boolean}[]}[]};
type Church={canManage:boolean;services:{id:string;date:string;kind:string;label:string;startsAt:string;endsAt:string;place:string;status:string;note:string|null;version:number;worshipServiceId:string|null}[]};

test('shared church services list and the duty catalog as settings',async t=>{
 const db=new PGlite();
 try{
  const ownerActivation=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&!ownerActivation.test(p)).sort();
  for(const p of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p)]){
   try{await db.exec(await readFile(p,'utf8'));}catch(e){throw new Error(p+': '+(e instanceof Error?e.message:String(e)));}
  }
  await db.exec(`insert into auth.users(id,email,email_confirmed_at) values('${owner}','owner@example.invalid',now()),('${other}','other@example.invalid',now());
   insert into auth.sessions(id,user_id) values('${sessions[owner]}','${owner}'),('${sessions[other]}','${other}');
   update app_private.enrollment_settings set enabled=true,allowed_email_domains=array['example.invalid'],owner_email='owner@example.invalid';`);
  const as=async(id=owner,role='authenticated')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[id,JSON.stringify({sub:id,session_id:sessions[id]})]);await db.exec(`set role ${role}`);};
  await as();await db.query("select public.complete_self_service_enrollment('Owner Example')");
  await as(other);await db.query("select public.complete_self_service_enrollment('Other Example')");await db.exec('reset role');
  for(const p of ['20261024160200_worship_duty_live_activation.sql','20261024160300_worship_duty_live_setup.sql','20261024160400_worship_duty_operations.sql'])await db.exec(await readFile('supabase/migrations/'+p,'utf8'));
  const one=async<T>(sql:string,args:unknown[]=[])=>(await db.query<{v:T}>(sql,args)).rows[0].v;
  const catalog=()=>one<Catalog>('select public.worship_catalog() v');
  const edit=(c:Record<string,unknown>)=>one('select public.worship_catalog_command($1::jsonb) v',[JSON.stringify(c)]);
  const list=(from='2026-01-01',to='2026-12-31')=>one<Church>('select public.church_services_list($1::date,$2::date) v',[from,to]);
  const church=(c:Record<string,unknown>)=>one<{id:string;version:number;status:string}>('select public.church_services_command($1::jsonb) v',[JSON.stringify(c)]);
  const deny=async(f:()=>Promise<unknown>,code:string)=>assert.rejects(f,(e:{code?:string})=>{assert.equal(e.code,code,String(e));return true;});
  const year=new Date().getUTCFullYear()+1;
  const day=(m:number,d:number)=>`${year}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;

  await t.test('the duplicate scheduler is retired and its commands are unavailable even to the owner',async()=>{
   await db.exec('reset role');
   assert.equal(await one("select status v from app_private.app_modules where module_key='guidance-teachers'"),'retired');
   await as();
   await deny(()=>one("select public.guidance_teachers_command('{}'::jsonb) v"),'42501');
   await deny(()=>one('select public.guidance_teachers_workspace(current_date) v'),'42501');
   await deny(()=>one('select public.guidance_teachers_candidates(gen_random_uuid()) v'),'42501');
   await db.exec('reset role');
  });

  await t.test('the catalog holds 9 departments and 31 duties with old names mapped',async()=>{
   await as();const c=await catalog();
   assert.equal(c.departments.length,9);
   assert.equal(c.departments.flatMap(d=>d.duties).length,31);
   const teachers=c.departments.find(d=>d.key==="Children's Teachers")!;
   assert.deepEqual(teachers.duties.map(d=>d.label),['Small Sanctuary #1','Small Sanctuary #2','Main Sanctuary #1','Main Sanctuary #2']);
   assert.equal(teachers.separate,false);
   assert.equal(c.names['Sermon'],'opening_prayer');assert.equal(c.names['Prayer of Thanks'],'thanks_prayer');
   assert.equal(c.canEdit,true);
   await db.exec('reset role');
   assert.ok(await one<string>("select department_id::text v from app_private.worship_departments where department_key='Children''s Teachers'"),'mapped to a real department');
  });
  await t.test('a teacher who also ushers is not blocked; Opening Prayer and three duties still are',async()=>{
   await db.exec('reset role');
   const ok=(d:string[])=>one<boolean>('select app_private.worship_allowed_together($1::text[]) v',[d]);
   assert.equal(await ok(['teacher_main_1','usher_door']),true);
   assert.equal(await ok(['usher_1','teacher_small_2']),true);
   assert.equal(await ok(['teacher_main_1','presider']),false);
   assert.equal(await ok(['teacher_main_1','teacher_main_2']),false);
   assert.equal(await ok(['opening_prayer','usher_door']),false);
   assert.equal(await ok(['thanks_prayer','usher_1','teacher_main_1']),false);
  });
  await t.test('applicability comes from the catalog row',async()=>{
   await db.exec('reset role');
   const has=(w:string,p:string,d:string)=>one<boolean>('select app_private.worship_has_duty($1,$2,$3) v',[w,p,d]);
   assert.equal(await has('Third Day','Morning','thanks_prayer'),false);
   assert.equal(await has('Passover','Morning','thanks_prayer'),true);
   assert.equal(await has('Passover','Evening','closing_prayer'),false);
   assert.equal(await has('Sabbath Day','Evening','teacher_small_1'),true);
  });
  await t.test('only the owner edits the catalog, with stale edits refused',async()=>{
   await as(other);
   assert.equal((await catalog()).canEdit,false);
   await deny(()=>edit({op:'duty_update',dutyId:'parking_5',label:'Parking Five',applies:'always',active:true,expectedVersion:0}),'42501');
   await as(owner,'anon');await deny(catalog,'42501');
   await as();
   await edit({op:'duty_update',dutyId:'parking_5',label:'Parking #5 (overflow)',applies:'always',active:false,expectedVersion:0});
   await deny(()=>edit({op:'duty_update',dutyId:'parking_4',label:'Parking #4',applies:'always',active:true,expectedVersion:0}),'40001');
   await deny(()=>edit({op:'duty_update',dutyId:'closing_prayer',label:'Closing Prayer',applies:'always',active:true,expectedVersion:1}),'23514');
   await edit({op:'duty_add',department:'Media',label:'Livestream',kind:'ordinary',applies:'always',expectedVersion:1});
   await deny(()=>edit({op:'duty_add',department:'Media',label:'livestream',kind:'ordinary',applies:'always',expectedVersion:2}),'23505');
   await edit({op:'duty_order',department:'Media',duties:['livestream','media_1','media_2'],expectedVersion:2});
   await edit({op:'department_update',department:"Children's Teachers",label:"Children's Teachers",separate:true,active:true,expectedVersion:3});
   const c=await catalog();assert.equal(c.version,4);
   const media=c.departments.find(d=>d.key==='Media')!;
   assert.deepEqual(media.duties.map(d=>d.id),['livestream','media_1','media_2']);
   assert.equal(c.departments.flatMap(d=>d.duties).find(d=>d.id==='parking_5')!.active,false);
   assert.equal(c.departments.find(d=>d.key==="Children's Teachers")!.separate,true);
   await db.exec('reset role');
   assert.equal(await one<boolean>("select app_private.worship_has_duty('Sabbath Day','Morning','parking_5') v"),false);
   assert.equal(await one<number>("select count(*)::int v from app_private.worship_audit where operation like 'catalog.%'"),4);
  });
  await t.test('church services: Las Vegas time, managers only, no names, stale writes refused',async()=>{
   await as(other);await deny(()=>church({op:'add',date:day(3,6),start:'10:00',end:'12:00',kind:'Sabbath Day',label:'Morning',place:null,note:null}),'42501');
   assert.equal((await list(day(1,1),day(12,31))).canManage,false);
   await as();
   await deny(()=>church({op:'add',date:day(3,14),start:'02:30',end:'04:00',kind:'Sabbath Day',label:'Early Morning',place:null,note:null}),'22023');
   const a=await church({op:'add',date:day(7,3),start:'10:00',end:'12:00',kind:'Sabbath Day',label:'Morning',place:null,note:null});
   await deny(()=>church({op:'add',date:day(7,3),start:'10:00',end:'11:00',kind:'Sabbath Day',label:'Morning',place:'Main Sanctuary',note:null}),'23505');
   let l=await list(day(1,1),day(12,31));
   assert.equal(l.services.length,1);assert.equal(l.services[0].date,day(7,3));assert.equal(l.services[0].startsAt.slice(11,16),'17:00');
   assert.equal(l.services[0].worshipServiceId,null);
   assert.ok(!JSON.stringify(l).includes('Owner Example'));
   await church({op:'update',serviceId:a.id,date:day(7,3),start:'10:30',end:'12:30',kind:'Sabbath Day',label:'Morning',place:'Main Sanctuary',note:'Fictional note',expectedVersion:1});
   await deny(()=>church({op:'cancel',serviceId:a.id,expectedVersion:1}),'40001');
   await as(other);l=await list(day(1,1),day(12,31));assert.equal(l.services[0].note,'Fictional note');
  });
  await t.test('a Worship Duty service always points at its church service, and moves with it',async()=>{
   await as();
   const starts=new Date(Date.UTC(year,7,8,17)).toISOString(),ends=new Date(Date.UTC(year,7,8,19)).toISOString();
   await one('select public.worship_setup_command($1::jsonb) v',[JSON.stringify({op:'create',worship:'Sabbath Day',period:'Morning',startsAt:starts,endsAt:ends})]);
   let l=await list(day(8,8),day(8,8));
   assert.equal(l.services.length,1);assert.ok(l.services[0].worshipServiceId);
   const id=l.services[0].id;
   await church({op:'update',serviceId:id,date:day(8,8),start:'14:30',end:'16:00',kind:'Sabbath Day',label:'Afternoon',place:'Main Sanctuary',note:null,expectedVersion:l.services[0].version});
   await db.exec('reset role');
   const w=await one<{period:string;begins_at:string;version:number}>("select to_jsonb(w) v from app_private.worship_services w where church_service_id=$1",[id]);
   assert.equal(w.period,'Afternoon');assert.equal(new Date(w.begins_at).toISOString(),new Date(Date.UTC(year,7,8,21,30)).toISOString());assert.equal(w.version,1);
   await as();l=await list(day(8,8),day(8,8));
   await church({op:'cancel',serviceId:id,expectedVersion:l.services[0].version});
   await db.exec('reset role');
   assert.equal(await one<string>("select status v from app_private.worship_services where church_service_id=$1",[id]),'cancelled');
  });
  await t.test('the repeated fall-back hour is refused and the hours around it are fine',async()=>{
   await db.exec('reset role');
   const nov1=new Date(Date.UTC(year,10,1)),sunday=1+(7-nov1.getUTCDay())%7,fall=day(11,sunday);
   const at=(t:string)=>one<string>('select app_private.church_local_instant($1::date,$2) v',[fall,t]);
   await deny(()=>at('01:30'),'22023');await deny(()=>at('01:00'),'22023');
   assert.ok(await at('00:30'));assert.ok(await at('02:00'));assert.ok(await at('02:30'));
   const mar1=new Date(Date.UTC(year,2,1)),spring=day(3,1+(7-mar1.getUTCDay())%7+7);
   await deny(()=>one('select app_private.church_local_instant($1::date,$2) v',[spring,'02:30']),'22023');
   assert.ok(await one('select app_private.church_local_instant($1::date,$2) v',[spring,'03:00']));
  });
  await t.test('moving a linked service keeps the Setup move checks',async()=>{
   await as();
   const starts=new Date(Date.UTC(year,8,12,17)).toISOString(),ends=new Date(Date.UTC(year,8,12,19)).toISOString();
   await one('select public.worship_setup_command($1::jsonb) v',[JSON.stringify({op:'create',worship:'Sabbath Day',period:'Morning',startsAt:starts,endsAt:ends})]);
   let l=await list(day(9,12),day(9,12));const c=l.services[0];
   await db.exec('reset role');
   assert.equal(await one<boolean>("select app_private.worship_has_duty('Sabbath Day','Morning','thanks_prayer') v"),true);
   assert.equal(await one<boolean>("select app_private.worship_has_duty('Sabbath Day','Afternoon','thanks_prayer') v"),false);
   await db.exec(`alter table app_private.worship_assignments disable trigger user;
    insert into app_private.worship_assignments(service_id,duty_id,member_id) select '${c.worshipServiceId}','thanks_prayer',id from public.members limit 1;
    alter table app_private.worship_assignments enable trigger user;`);
   await as();
   await deny(()=>church({op:'update',serviceId:c.id,date:day(9,12),start:'14:30',end:'16:00',kind:'Sabbath Day',label:'Afternoon',place:'Main Sanctuary',note:null,expectedVersion:c.version}),'23514');
   l=await list(day(9,12),day(9,12));assert.equal(l.services[0].label,'Morning','nothing moved');
   await church({op:'update',serviceId:c.id,date:day(9,12),start:'10:00',end:'12:00',kind:'Sabbath Day',label:'Morning',place:'Main Sanctuary',note:'Same service, new note',expectedVersion:c.version});
  });
  await t.test('private tables stay closed to browser roles',async()=>{
   await as(other);
   for(const table of ['church_services','church_services_audit','worship_duty_names','worship_catalog_versions'])await deny(()=>db.query('select * from app_private.'+table),'42501');
   await deny(()=>db.query('select app_private.worship_catalog_json()'),'42501');
  });
 }finally{await db.close();}
});
