import test from 'node:test';
import assert from 'node:assert/strict';
import {everyone,mid,scheduleBefore} from './fast-read-fixture.ts';

// Migration 20261225044000_worship_manage_once must change speed only: the schedule read, the board and the
// leader's cover list are identical for every kind of member, including the two who hold only half of what
// managing takes. Never connects to Supabase or any hosted service.
test('who manages which duty is the same before and after it is worked out once',async()=>{
 const {db,read,apply}=await scheduleBefore('20261225044000_worship_manage_once.sql');
 // 103 holds the manager grant but manages no department; 104 manages a department but holds no grant.
 await db.exec(`
  insert into app_private.module_access_grants(member_id,module_id,permission,granted_at,reason)
   select '${mid(103)}',id,'manager',now()-interval '1 day','Disposable fictional test grant' from app_private.app_modules where module_key='worship-duty';
  insert into app_private.role_assignments(member_id,role_key,department_id,appointed_at) values('${mid(104)}','department_manager','66666666-6666-4666-8666-000000000001',now()-interval '1 day');
  -- Offers to cover from several members, for every cell that needs cover, so some pass every cover condition.
  insert into app_private.worship_cover_offers(service_id,duty_id,member_id,request_id,assignment_version)
   select c.service_id,c.duty_id,m.id,c.request_id,c.assignment_version from app_private.worship_cover_cells(now(),'infinity') c
    cross join public.members m where m.id in ('${mid(105)}','${mid(107)}','${mid(108)}','${mid(109)}') on conflict do nothing;
 `);
 const strip=(v:unknown)=>JSON.parse(JSON.stringify(v,(k,x)=>k==='now'?undefined:x));
 const snapshot=async()=>{
  const out:Record<string,unknown>={};
  for(const n of everyone){
   out[n+' schedule']=strip(await read(n,'select public.worship_workspace_v2() v'));
   out[n+' board']=strip(await read(n,'select public.worship_board(current_date-3,current_date+30) v'));
   out[n+' leader']=strip(await read(n,'select public.worship_cover_leader() v'));
   out[n+' asks']=strip(await read(n,'select public.worship_cover_asks_read() v'));
  }
  return out;
 };
 try{
  const before=await snapshot();
  await apply();
  const after=await snapshot();
  for(const key of Object.keys(before))assert.deepEqual(after[key],before[key],key);
  type Board={answer?:{me:{manages:string[];owner:boolean}};refused?:string};
  type Leader={answer?:{notes:unknown[];offers:unknown[]};refused?:string};
  const manages=(n:number)=>(before[n+' board'] as Board).answer!.me.manages.length,leader=(n:number)=>(before[n+' leader'] as Leader).answer!;
  assert.ok((before['112 board'] as Board).refused,'a member without a login is refused');
  assert.ok(manages(111)>manages(102)&&manages(102)>0,'the owner manages more than a department manager, who manages some');
  assert.deepEqual([manages(101),manages(103),manages(104)],[0,0,0],'a member, a grant without a department and a department without a grant manage nothing');
  assert.ok(leader(111).notes.length>leader(102).notes.length&&leader(102).notes.length>0&&leader(111).offers.length>0&&leader(101).notes.length===0&&leader(101).offers.length===0,'the leader list holds notes and offers for the owner, fewer for a manager and nothing for a member');
  await assert.rejects(apply(),/worship_manage_once/,'a second run is refused, not applied twice');
 }finally{await db.close();}
});
