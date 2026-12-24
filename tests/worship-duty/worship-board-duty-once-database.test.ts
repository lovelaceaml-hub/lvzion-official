import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {everyone,scheduleBefore} from './fast-read-fixture.ts';

// Migration 20261227020000_worship_board_duty_once must change speed only: the board is identical for every kind
// of member, with a duty switched off, a department switched off and the thanks and choir duties in play, and
// the undo puts the earlier function back exactly. Never connects to Supabase or any hosted service.
test('the board is the same once it stops asking the duty helper for every cell',async()=>{
 const {db,read,apply}=await scheduleBefore('20261227020000_worship_board_duty_once.sql');
 const board='select public.worship_board(current_date-3,current_date+30) v';
 const snapshot=async()=>{
  const out:Record<string,unknown>={};
  for(const n of everyone){
   out[n+' board']=await read(n,board);
   out[n+' schedule']=await read(n,'select public.worship_workspace_v2() v');
   out[n+' asks']=await read(n,'select public.worship_cover_asks_read() v');
   out[n+' leader']=await read(n,'select public.worship_cover_leader() v');
  }
  return out;
 };
 const md5=async()=>(await db.query<{v:string}>(`select md5(pg_get_functiondef('app_private.worship_board(date,date)'::regprocedure)||pg_get_functiondef('app_private.worship_cover_cells(timestamptz,timestamptz)'::regprocedure)) v`)).rows[0].v;
 const helperCalls=async()=>{
  await db.exec('select pg_stat_force_next_flush()');await db.exec('select pg_stat_clear_snapshot()');
  return Number((await db.query<{n:string}>(`select coalesce(sum(calls),0) n from pg_stat_user_functions where schemaname='app_private' and funcname='worship_has_duty'`)).rows[0].n);
 };
 /** Three states of the catalog: as seeded, with one duty off, then with one department off as well. */
 const states=['select 1',
  `update app_private.worship_duties set active=false where id=(select id from app_private.worship_duties where applies='always' and id<>'presider' order by sort_order limit 1)`,
  `update app_private.worship_departments set active=false where department_key=(select department_key from app_private.worship_departments order by sort_order desc limit 1)`];
 const restore='update app_private.worship_duties set active=true where not active;update app_private.worship_departments set active=true where not active';
 try{
  assert.equal((await db.query<{n:number}>('select (select count(*) from app_private.worship_duties where not active)::int+(select count(*) from app_private.worship_departments where not active)::int n')).rows[0].n,0,'the catalog starts with everything on');
  await db.exec(`set track_functions='all'`);
  const original=await md5(),before:Record<string,unknown>[]=[];
  for(const state of states){await db.exec(state);before.push(await snapshot());}
  await db.exec(restore);
  const callsBefore=await helperCalls();await read(101,board);const asked=await helperCalls()-callsBefore;

  await apply();
  for(const [i,state] of states.entries()){
   await db.exec(state);const after=await snapshot();
   for(const key of Object.keys(after))assert.deepEqual(after[key],before[i][key],`${key}, state ${i}`);
  }
  await db.exec(restore);
  const callsAfter=await helperCalls();await read(101,board);const left=await helperCalls()-callsAfter;
  assert.ok(asked>300,'the board asked the helper per cell before: '+asked);
  assert.equal(left,0,'the board and its cover list no longer ask the helper');
  if(process.env.LVZ_READ_COST_REPORT)console.log(`worship_has_duty calls for one board read: ${asked} before, ${left} after`);

  type Board={answer?:{services:{worship:string;duties:{dutyId:string}[]}[]};refused?:string};
  const services=(before[0]['101 board'] as Board).answer!.services,shown=(id:string)=>services.filter(s=>s.duties.some(d=>d.dutyId===id)).length;
  assert.ok(services.length>5&&shown('thanks_prayer')>0&&shown('thanks_prayer')<services.length,'the thanks duty shows on some services and not on others');
  assert.ok((before[0]['112 board'] as Board).refused,'a member without a login is refused');
  assert.notDeepEqual(before[1]['101 board'],before[0]['101 board'],'switching a duty off changes the board, so that rule is exercised');
  assert.notDeepEqual(before[2]['111 board'],before[1]['111 board'],'switching a department off changes the board, so that rule is exercised');

  await assert.rejects(apply(),/worship_board_duty_once/,'a second run is refused, not applied twice');
  await db.exec('rollback');
  await db.exec(await readFile('scripts/rollback/worship-board-duty-once.sql','utf8'));
  assert.equal(await md5(),original,'the undo restores both earlier functions exactly');
 }finally{await db.close();}
});
