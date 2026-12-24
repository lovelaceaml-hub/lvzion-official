import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {everyone,mid,scheduleBefore} from './fast-read-fixture.ts';

// Migration 20261227030000_worship_manage_grant_first only changes the order of two questions that must both
// hold. Who may manage which duty is identical for every member and every duty, including the two members who
// hold only one of the two, and the reads that depend on it are identical too.
// Never connects to Supabase or any hosted service.
test('who may manage which duty is the same when the grant is asked first',async()=>{
 const {db,read,apply}=await scheduleBefore('20261227030000_worship_manage_grant_first.sql');
 // 103 holds the manager grant but manages no department; 104 manages a department but holds no grant.
 await db.exec(`
  insert into app_private.module_access_grants(member_id,module_id,permission,granted_at,reason)
   select '${mid(103)}',id,'manager',now()-interval '1 day','Disposable fictional test grant' from app_private.app_modules where module_key='worship-duty';
  insert into app_private.role_assignments(member_id,role_key,department_id,appointed_at) values('${mid(104)}','department_manager','66666666-6666-4666-8666-000000000001',now()-interval '1 day');
 `);
 const table=async()=>(await db.query<{member:string;duty:string;can:boolean}>(`select m.id member,d.id duty,app_private.worship_can_manage(m.id,d.id) can
  from public.members m cross join (select id from app_private.worship_duties union all select 'no-such-duty') d order by 1,2`)).rows;
 const reads=async()=>{
  const out:Record<string,unknown>={};
  for(const n of everyone){
   out[n+' board']=await read(n,'select public.worship_board(current_date-3,current_date+30) v');
   out[n+' schedule']=await read(n,'select public.worship_workspace_v2() v');
   out[n+' leader']=await read(n,'select public.worship_cover_leader() v');
   out[n+' talk dot']=await read(n,'select public.talk_unread() v');
   out[n+' talk']=await read(n,'select public.talk_inbox(null) v');
  }
  return out;
 };
 const md5=async()=>(await db.query<{v:string}>(`select md5(pg_get_functiondef('app_private.worship_can_manage(uuid,text)'::regprocedure)) v`)).rows[0].v;
 try{
  const original=await md5(),before=await table(),readsBefore=await reads();
  await apply();
  assert.deepEqual(await table(),before);
  const readsAfter=await reads();
  for(const key of Object.keys(readsBefore))assert.deepEqual(readsAfter[key],readsBefore[key],key);
  const count=(n:number)=>before.filter(r=>r.member===mid(n)&&r.can).length;
  assert.ok(count(111)>count(102)&&count(102)>0,'the owner manages every duty and a department manager with the grant manages some');
  assert.deepEqual([count(101),count(103),count(104),count(110),count(112)],[0,0,0,0,0],'a member, the grant alone, the department alone, a signup and a member without a login manage nothing');
  assert.ok(before.every(r=>r.duty!=='no-such-duty'||!r.can),'nobody manages a duty that does not exist');
  await assert.rejects(apply(),/worship_manage_grant_first/,'a second run is refused, not applied twice');
  await db.exec('rollback');
  await db.exec(await readFile('scripts/rollback/worship-manage-grant-first.sql','utf8'));
  assert.equal(await md5(),original,'the undo restores the earlier function exactly');
  assert.deepEqual(await table(),before);
 }finally{await db.close();}
});
