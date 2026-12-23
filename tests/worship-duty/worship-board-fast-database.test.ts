import test from 'node:test';
import assert from 'node:assert/strict';
import {everyone,scheduleBefore} from './fast-read-fixture.ts';

// Migration 20261225040000_worship_board_fast must change speed only: every kind of member gets the identical
// board before and after, over a short and a long window. Never connects to Supabase or any hosted service.
test('the Worship Duty board is the same before and after the faster version',async()=>{
 const {db,read,apply}=await scheduleBefore('20261225040000_worship_board_fast.sql');
 const snapshot=async()=>{
  const out:Record<string,unknown>={};
  for(const n of everyone){
   out[n+' month']=await read(n,'select public.worship_board(current_date-3,current_date+30) v');
   out[n+' week']=await read(n,'select public.worship_board(current_date,current_date+6) v');
   out[n+' asks']=await read(n,'select public.worship_cover_asks_read() v');
  }
  return out;
 };
 try{
  const before=await snapshot();
  await apply();
  const after=await snapshot();
  for(const key of Object.keys(before))assert.deepEqual(after[key],before[key],key);
  // The comparison only means something if the board really held every kind of cell and viewer.
  type Duty={name:string|null;isMine:boolean;needsCover:boolean;canCover:boolean;offered:boolean;askedOff:boolean;conflict:boolean;matchPending:boolean};
  type Board={answer?:{me:{manages:string[];owner:boolean};services:{canPlan:boolean;duties:Duty[]}[];swaps:unknown[];requests:unknown[]};refused?:string};
  const seen=(n:number)=>before[n+' month'] as Board,cells=(n:number)=>seen(n).answer!.services.flatMap(s=>s.duties);
  assert.ok(seen(112).refused,'a member without a login is refused');
  assert.ok(seen(111).answer!.me.owner&&seen(111).answer!.me.manages.length>seen(102).answer!.me.manages.length&&seen(102).answer!.me.manages.length>0&&seen(101).answer!.me.manages.length===0,'owner, manager and member differ');
  for(const flag of ['isMine','needsCover','canCover','offered','askedOff','matchPending'] as const)
   assert.ok(everyone.some(n=>seen(n).answer&&cells(n).some(c=>c[flag])),'some cell is '+flag);
  assert.ok(cells(111).some(c=>c.conflict),'the owner sees a conflict with time off');
  assert.ok(cells(110).some(c=>c.name==='Assigned member')&&cells(101).every(c=>c.name!=='Assigned member'),'an unplaced signup does not see names, a placed member does');
  assert.ok(everyone.some(n=>seen(n).answer&&seen(n).answer!.swaps.length>0)&&seen(101).answer!.requests.length>0,'swaps and requests are present');
  const plans=seen(101).answer!.services.map(s=>s.canPlan);assert.ok(plans.includes(true)&&plans.includes(false)&&seen(104).answer!.services.every(s=>s.canPlan),'planning differs by member');
 }finally{await db.close();}
});
