/**
 * Gospel plan leader parts inside Our Group (group merge, one app plan B1): the strict command parser, generic
 * errors, Las Vegas weeks, the redirect from the old address and the API route guards.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ACTIONS,addDays,commandFailure,ContractError,mondayOf,parseCommand,vegasDay,weekKey,weekTitle} from '../../lib/gospel-planning/contract.ts';

const id=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const rid='51000000-0000-4000-8000-000000000001';
const cmd=(action:string,payload:Record<string,unknown>)=>parseCommand({action,requestId:rid,payload});

test('only the leader parts remain; moved actions are rejected before the database',()=>{
 assert.deepEqual([...ACTIONS],['plan.save','plan.publish','request.create','request.respond','request.reply','request.withdraw','capability.grant','capability.end']);
 for(const moved of ['availability.save','session.create','session.respond','report.save','update.create','update.edit','location.add'])
  assert.throws(()=>cmd(moved,{}),ContractError);
});

test('commands accept only their own fields; actor, role and scope fields are rejected',()=>{
 const plan={week:'2026-10-26',expected:0,review:'x',plan:'x',nextAction:''};
 for(const extra of [{memberId:id(1)},{actorId:id(1)},{role:'group_leader'}])assert.throws(()=>cmd('plan.save',{...plan,...extra}),ContractError);
 assert.throws(()=>parseCommand({action:'plan.save',requestId:rid,payload:plan,memberId:id(1)}),ContractError);
 assert.throws(()=>parseCommand({action:'plan.save',requestId:'not-a-uuid',payload:plan}),ContractError);
 // A group-scoped action may name a group the member leads; the database checks the appointment.
 assert.equal(cmd('plan.save',{...plan,groupId:id(2)}).payload.groupId,id(2));
 assert.throws(()=>cmd('plan.save',{...plan,groupId:'not-a-uuid'}),ContractError);
 assert.throws(()=>cmd('request.reply',{id:id(3),expected:1,body:'x',groupId:id(2)}),ContractError);
});

test('plan, requests and roles are strict',()=>{
 assert.throws(()=>cmd('plan.save',{week:'2026-10-27',expected:0,review:'x',plan:'',nextAction:''}),/starts on Monday/);
 assert.throws(()=>cmd('plan.save',{week:'2026-10-26',expected:0,review:' ',plan:'',nextAction:''}),/Gospel Review or a Gospel Plan/);
 assert.equal(cmd('plan.save',{week:'2026-10-26',expected:0,review:'',plan:'Plan',nextAction:''}).payload.responsibleId,null);
 assert.throws(()=>cmd('request.respond',{id:id(3),expected:1,decision:'approve',body:'x'}),ContractError);
 assert.throws(()=>cmd('request.create',{week:'2026-10-26',reviewerId:id(3),body:'x'.repeat(1201)}),/1200/);
 assert.deepEqual(cmd('capability.grant',{memberId:id(1),capability:'oversee',groupId:id(2)}).payload,{memberId:id(1),capability:'oversee',groupId:id(2)});
 assert.throws(()=>cmd('capability.grant',{memberId:id(1),capability:'oversee'}),ContractError);
 assert.throws(()=>cmd('capability.grant',{memberId:id(1),capability:'publish',unitId:id(3)}),ContractError);
 assert.equal(cmd('capability.grant',{memberId:id(1),capability:'publish',groupId:id(2)}).payload.groupId,id(2));
 assert.throws(()=>cmd('capability.grant',{memberId:id(1),capability:'schedule'}),ContractError,'Scheduler moved to Preaching');
 assert.throws(()=>cmd('capability.grant',{memberId:id(1),capability:'admin'}),ContractError);
});

test('database errors become generic replies without details',()=>{
 assert.deepEqual(commandFailure({message:'GP_DENIED',code:'42501'}),{status:403,code:'GP_DENIED',error:'This action is not available to you right now. Your access or role may have changed.'});
 assert.equal(commandFailure({message:'permission denied for schema gp_private',code:'42501'}).status,403);
 assert.equal(commandFailure({message:'GP_STALE',code:'40001'}).status,409);
 assert.match(commandFailure({message:'GP_MOVED',code:'22023'}).error,/Preaching/);
 const unknown=commandFailure({message:'relation "gp_private.plans" does not exist',code:'42P01'});
 assert.equal(unknown.status,503);assert.doesNotMatch(unknown.error,/gp_private|relation/);
 assert.equal(commandFailure(null).status,503);
});

test('Las Vegas weeks and dates cross month, year and clock changes',()=>{
 assert.equal(mondayOf('2026-10-24'),'2026-10-19');
 assert.equal(mondayOf('2026-11-01'),'2026-10-26');
 assert.equal(mondayOf('2027-01-01'),'2026-12-28');
 assert.equal(addDays('2026-11-01',1),'2026-11-02');
 assert.equal(addDays('2027-03-14',-7),'2027-03-07');
 assert.equal(weekKey('2026-10-26'),'2026-10-26');
 assert.throws(()=>weekKey('2026-10-25'),ContractError);
 assert.equal(vegasDay(new Date('2026-10-25T06:30:00Z')),'2026-10-24');
 assert.equal(vegasDay(new Date('2026-10-25T07:30:00Z')),'2026-10-25');
 assert.equal(weekTitle('2026-12-14','2026-12-18'),'This week');
 assert.equal(weekTitle('2026-12-21','2026-12-18'),'Next week');
 assert.equal(weekTitle('2026-12-07','2026-12-18'),'Last week');
 assert.match(weekTitle('2026-12-28','2026-12-18'),/^Week of /);
});

test('the old address redirects into Our Group, and Our Group carries the leader parts',async()=>{
 const old=await readFile('app/modules/gospel-planning/page.tsx','utf8');
 assert.match(old,/redirect\('\/modules\/group-goals\?section='/);
 assert.doesNotMatch(old,/use client/);
 const page=await readFile('app/modules/group-goals/page.tsx','utf8');
 assert.match(page,/\/api\/gospel-planning\?week=/);assert.match(page,/GospelPlan/);assert.match(page,/GospelRoles/);
 assert.doesNotMatch(page,/setInterval/,'refreshes when the member returns, not on a timer');
 assert.doesNotMatch(page,/role="tablist"/,'no in-page tab row in the December look');
 for(const file of ['components/group-goals/gospel-plan.tsx','components/group-goals/gospel-roles.tsx'])
  assert.doesNotMatch(await readFile(file,'utf8'),/window\.confirm|<select/,'app confirmation sheet and popover pickers');
});

test('API routes enforce sign-in, same-origin JSON and the strict parser',async()=>{
 const command=await readFile('app/api/gospel-planning/command/route.ts','utf8');
 assert.match(command,/memberClient\(\)/);assert.match(command,/parseCommand\(await body\(request\)\)/);
 assert.doesNotMatch(command,/service|authAdminClient/i);
 const read=await readFile('app/api/gospel-planning/route.ts','utf8');
 assert.match(read,/memberClient\(\)/);assert.match(read,/weekKey/);
});
