import test from 'node:test';
import assert from 'node:assert/strict';
import {everyone,scheduleBefore} from './fast-read-fixture.ts';

// Migration 20261225030000_worship_workspace_fast must change speed only. This builds a fictional schedule on
// every earlier migration, records what each kind of member is shown, applies the migration and reads again:
// every answer has to be identical. Never connects to Supabase or any hosted service.
test('the Worship Duty schedule read is the same before and after the faster version',async()=>{
 const {db,read,apply}=await scheduleBefore('20261225030000_worship_workspace_fast.sql');
 const snapshot=async()=>{
  const out:Record<string,unknown>={};
  for(const n of everyone){out[n+' v1']=await read(n,'select public.worship_workspace() v');out[n+' v2']=await read(n,'select public.worship_workspace_v2() v');}
  return out;
 };
 try{
  const before=await snapshot();
  await apply();
  const after=await snapshot();
  for(const key of Object.keys(before))assert.deepEqual(after[key],before[key],key);
  // The comparison only means something if the members really saw different things.
  type Seen={answer?:{requests:{isMine:boolean}[];programs:unknown[];services:{canPlan:boolean;assignments:{name:string;isMine:boolean;canManage?:boolean}[]}[];manageDepartments:unknown[]};refused?:string};
  const seen=(n:number)=>before[n+' v1'] as Seen;
  assert.equal(seen(112).refused!==undefined,true,'a member without a login is refused');
  assert.ok(seen(111).answer!.manageDepartments.length>seen(102).answer!.manageDepartments.length,'the owner manages more than a department manager');
  assert.ok(seen(102).answer!.manageDepartments.length>0&&seen(101).answer!.manageDepartments.length===0,'a manager and an ordinary member differ');
  assert.ok(seen(101).answer!.services.some(s=>s.assignments.some(a=>a.isMine)),'a member sees their own duty');
  assert.ok(seen(104).answer!.services.every(s=>s.canPlan),'a song editor may plan every service');
  const plans=seen(101).answer!.services.map(s=>s.canPlan);assert.ok(plans.includes(true)&&plans.includes(false),'a presider may plan only their own service');
  assert.ok(seen(111).answer!.requests.length>seen(102).answer!.requests.length&&seen(102).answer!.requests.some(r=>!r.isMine),'a manager sees requests for the duties they manage, the owner sees all');
  assert.ok(seen(101).answer!.requests.length>0&&seen(101).answer!.requests.every(r=>r.isMine),'an ordinary member sees only their own requests');
  assert.ok(seen(104).answer!.programs.length>seen(101).answer!.programs.length&&seen(101).answer!.programs.length>0&&seen(110).answer!.programs.length===0,'programs follow who may plan');
  assert.notDeepEqual(before['110 v1'],before['101 v1'],'an unplaced signup and a placed member differ');
 }finally{await db.close();}
});
